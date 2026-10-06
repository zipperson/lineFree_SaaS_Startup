import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../api_client.dart';
import '../auth_service.dart';
import '../action_guard.dart';
import '../models.dart';

/// Pick a date, view available slots for a resource, and book one.
/// Times are treated as UTC wall-clock (matches the API contract).
class BookingScreen extends StatefulWidget {
  final ResourceInfo resource;
  const BookingScreen({super.key, required this.resource});

  @override
  State<BookingScreen> createState() => _BookingScreenState();
}

class _BookingScreenState extends State<BookingScreen> {
  late DateTime _date; // date at UTC midnight
  List<Slot> _slots = [];
  bool _loading = false;
  bool _booking = false;
  String? _error;
  // Selected consecutive slot start-ISOs (multi-hour booking).
  final Set<String> _selected = {};

  @override
  void initState() {
    super.initState();
    final now = DateTime.now().toUtc();
    _date = DateTime.utc(now.year, now.month, now.day);
    _loadSlots();
  }

  String get _dateParam => DateFormat('yyyy-MM-dd').format(_date);

  Future<void> _loadSlots() async {
    setState(() {
      _loading = true;
      _error = null;
      _selected.clear();
    });
    try {
      final api = context.read<AuthService>().api;
      final data = await api
          .get('/resources/${widget.resource.id}/slots?date=$_dateParam')
          as List;
      setState(() {
        _slots = data
            .map((s) => Slot.fromJson((s as Map).cast<String, dynamic>()))
            .toList();
        _loading = false;
      });
    } on ApiException catch (e) {
      setState(() {
        _error = e.message;
        _loading = false;
      });
    } catch (_) {
      setState(() {
        _error = 'Could not load slots.';
        _loading = false;
      });
    }
  }

  // Toggle a slot, keeping the selection a single contiguous run so the
  // booking is a continuous block of hours.
  void _toggleSlot(List<Slot> available, Slot slot) {
    setState(() {
      _error = null;
      if (_selected.contains(slot.startTimeIso)) {
        _selected.remove(slot.startTimeIso);
        return;
      }
      final next = {..._selected, slot.startTimeIso};
      final order = available.map((s) => s.startTimeIso).toList();
      final idxs = next.map(order.indexOf).toList()..sort();
      final contiguous = idxs
          .asMap()
          .entries
          .every((e) => e.key == 0 || e.value == idxs[e.key - 1] + 1);
      if (!contiguous) {
        _error = 'Please pick consecutive time slots.';
        return;
      }
      _selected
        ..clear()
        ..addAll(next);
    });
  }

  // Confirm, collect optional notes, then book every selected slot.
  Future<void> _confirmBooking() async {
    if (_selected.isEmpty) return;

    // Advisory rate guard.
    final guard = context.read<ActionGuard>();
    if (guard.wouldWarn) {
      final go = await showRateWarning(context, guard.recentCount);
      if (!go || !mounted) return;
    }

    final notesController = TextEditingController();
    final starts = _selected.toList()..sort();
    final fmt = DateFormat('EEE, MMM d · h:mm a');
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(
          starts.length == 1
              ? 'Confirm reservation'
              : 'Confirm ${starts.length} slots',
        ),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                '${widget.resource.name}\n${fmt.format(DateTime.parse(starts.first).toUtc())} (UTC)'
                '${starts.length > 1 ? ' + ${starts.length - 1} more hour(s)' : ''}',
              ),
              const SizedBox(height: 12),
              TextField(
                controller: notesController,
                decoration: const InputDecoration(
                  labelText: 'Notes (optional)',
                  hintText: 'Any special requests?',
                  border: OutlineInputBorder(),
                ),
                minLines: 2,
                maxLines: 4,
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Send request'),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      await _book(starts, notesController.text.trim());
    }
    notesController.dispose();
  }

  // Book each selected slot (the customer endpoint is one slot per call).
  Future<void> _book(List<String> starts, String notes) async {
    setState(() => _booking = true);
    final guard = context.read<ActionGuard>();
    final api = context.read<AuthService>().api;
    try {
      for (final iso in starts) {
        await api.post('/reservations', {
          'resourceId': widget.resource.id,
          'startTime': iso,
          if (notes.isNotEmpty) 'notes': notes,
        });
        guard.record();
      }
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            starts.length == 1
                ? "Request sent. You'll be notified once the business confirms."
                : "${starts.length} slot requests sent. You'll be notified once confirmed.",
          ),
        ),
      );
      await _loadSlots(); // refresh: requested slots are now held
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    } finally {
      if (mounted) setState(() => _booking = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final available = _slots.where((s) => s.available).toList();
    return Scaffold(
      appBar: AppBar(title: Text(widget.resource.name)),
      body: Column(
        children: [
          _dateChips(),
          const Divider(height: 1),
          Expanded(child: _slotList(available)),
        ],
      ),
      bottomNavigationBar: _selected.isEmpty
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: FilledButton(
                  onPressed: _booking ? null : _confirmBooking,
                  child: _booking
                      ? const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(
                              strokeWidth: 2, color: Colors.white),
                        )
                      : Text(
                          _selected.length == 1
                              ? 'Book 1 slot'
                              : 'Book ${_selected.length} slots',
                        ),
                ),
              ),
            ),
    );
  }

  Widget _dateChips() {
    final now = DateTime.now().toUtc();
    final today = DateTime.utc(now.year, now.month, now.day);
    return SizedBox(
      height: 64,
      child: ListView.builder(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
        itemCount: 8,
        itemBuilder: (context, i) {
          final d = today.add(Duration(days: i));
          final selected = d == _date;
          return Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4),
            child: ChoiceChip(
              label: Text(DateFormat('EEE d').format(d)),
              selected: selected,
              onSelected: (_) {
                setState(() => _date = d);
                _loadSlots();
              },
            ),
          );
        },
      ),
    );
  }

  Widget _slotList(List<Slot> available) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null && available.isEmpty) {
      return Center(child: Text(_error!));
    }
    if (available.isEmpty) {
      return const Center(child: Text('No open slots for this day.'));
    }
    final fmt = DateFormat('h:mm a');
    return Column(
      children: [
        const Padding(
          padding: EdgeInsets.fromLTRB(16, 12, 16, 0),
          child: Align(
            alignment: Alignment.centerLeft,
            child: Text(
              'Tap one or more consecutive slots to book a longer block.',
              style: TextStyle(fontSize: 12, color: Colors.grey),
            ),
          ),
        ),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
            child: Align(
              alignment: Alignment.centerLeft,
              child: Text(
                _error!,
                style: const TextStyle(fontSize: 12, color: Color(0xFFD92D20)),
              ),
            ),
          ),
        Expanded(
          child: ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: available.length,
            separatorBuilder: (_, _) => const SizedBox(height: 8),
            itemBuilder: (context, i) {
              final s = available[i];
              final label =
                  '${fmt.format(s.startTime.toUtc())} – ${fmt.format(s.endTime.toUtc())}';
              final selected = _selected.contains(s.startTimeIso);
              return Card(
                color: selected
                    ? Theme.of(context).colorScheme.primary.withValues(alpha: 0.12)
                    : null,
                child: ListTile(
                  title: Text(label),
                  trailing: Icon(
                    selected
                        ? Icons.check_circle
                        : Icons.radio_button_unchecked,
                    color: selected
                        ? Theme.of(context).colorScheme.primary
                        : Colors.grey,
                  ),
                  onTap: _booking ? null : () => _toggleSlot(available, s),
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}
