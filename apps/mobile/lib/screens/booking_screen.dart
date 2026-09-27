import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../api_client.dart';
import '../auth_service.dart';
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
  String? _bookingIso;
  String? _error;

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

  // Prompt for optional notes, then book the slot.
  Future<void> _confirmBooking(Slot slot) async {
    final notesController = TextEditingController();
    final fmt = DateFormat('EEE, MMM d · h:mm a');
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Confirm reservation'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                '${widget.resource.name}\n${fmt.format(slot.startTime.toUtc())} (UTC)',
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
      await _book(slot, notesController.text.trim());
    }
    notesController.dispose();
  }

  Future<void> _book(Slot slot, String notes) async {
    setState(() => _bookingIso = slot.startTimeIso);
    try {
      await context.read<AuthService>().api.post('/reservations', {
        'resourceId': widget.resource.id,
        'startTime': slot.startTimeIso,
        if (notes.isNotEmpty) 'notes': notes,
      });
      if (!mounted) return;
      // New bookings await staff approval before they're confirmed.
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Request sent. You\'ll be notified once the business confirms.',
          ),
        ),
      );
      await _loadSlots(); // refresh: requested slot is now held
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    } finally {
      if (mounted) setState(() => _bookingIso = null);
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
    if (_error != null) return Center(child: Text(_error!));
    if (available.isEmpty) {
      return const Center(child: Text('No open slots for this day.'));
    }
    final fmt = DateFormat('h:mm a');
    return ListView.separated(
      padding: const EdgeInsets.all(16),
      itemCount: available.length,
      separatorBuilder: (_, _) => const SizedBox(height: 8),
      itemBuilder: (context, i) {
        final s = available[i];
        final label =
            '${fmt.format(s.startTime.toUtc())} – ${fmt.format(s.endTime.toUtc())}';
        final booking = _bookingIso == s.startTimeIso;
        return Card(
          child: ListTile(
            title: Text(label),
            trailing: booking
                ? const SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.add_circle_outline),
            onTap: _bookingIso == null ? () => _confirmBooking(s) : null,
          ),
        );
      },
    );
  }
}
