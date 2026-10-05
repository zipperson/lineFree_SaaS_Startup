import 'dart:async';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../api_client.dart';
import '../auth_service.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets.dart';

/// My Queues tab: active queue tickets (position + progress + leave) and
/// upcoming reservations (cancel). Polls so changes reflect without a refresh.
class MyQueuesScreen extends StatefulWidget {
  const MyQueuesScreen({super.key});

  @override
  State<MyQueuesScreen> createState() => _MyQueuesScreenState();
}

class _MyQueuesScreenState extends State<MyQueuesScreen> {
  List<Ticket> _tickets = [];
  List<Reservation> _reservations = [];
  bool _loading = true;
  String? _error;
  Timer? _poll;

  @override
  void initState() {
    super.initState();
    _load();
    _poll = Timer.periodic(const Duration(seconds: 6), (_) => _load(quiet: true));
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  Future<void> _load({bool quiet = false}) async {
    if (!quiet) setState(() => _loading = true);
    try {
      final api = context.read<AuthService>().api;
      final t = await api.get('/my/tickets') as List;
      final r = await api.get('/my/reservations') as List;
      if (!mounted) return;
      setState(() {
        _tickets = t
            .map((x) => Ticket.fromJson((x as Map).cast<String, dynamic>()))
            .toList();
        _reservations = r
            .map((x) => Reservation.fromJson((x as Map).cast<String, dynamic>()))
            .where((res) => res.status == 'PENDING' || res.status == 'BOOKED')
            .toList();
        _loading = false;
        _error = null;
      });
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _error = e.message;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = 'Could not load your activity.';
          _loading = false;
        });
      }
    }
  }

  Future<void> _leaveQueue(Ticket t) async {
    try {
      await context.read<AuthService>().api.post('/tickets/${t.id}/cancel');
      _load(quiet: true);
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  Future<void> _cancelReservation(Reservation r) async {
    try {
      await context.read<AuthService>().api.post('/reservations/${r.id}/cancel');
      _load(quiet: true);
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('My Queues',
            style: TextStyle(fontWeight: FontWeight.w800, fontSize: 24)),
      ),
      body: RefreshIndicator(
        onRefresh: () => _load(),
        child: _buildBody(),
      ),
    );
  }

  Widget _buildBody() {
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_error != null) {
      return ListView(children: [
        const SizedBox(height: 80),
        Center(child: Text(_error!)),
        const SizedBox(height: 12),
        Center(
          child: FilledButton(onPressed: () => _load(), child: const Text('Retry')),
        ),
      ]);
    }
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
      children: [
        _sectionLabel('ACTIVE QUEUES (${_tickets.length})'),
        const SizedBox(height: 10),
        if (_tickets.isEmpty)
          _emptyHint("You're not in any queues right now.")
        else
          ..._tickets.map(_queueCard),
        const SizedBox(height: 24),
        _sectionLabel('UPCOMING RESERVATIONS (${_reservations.length})'),
        const SizedBox(height: 10),
        if (_reservations.isEmpty)
          _emptyHint('No upcoming reservations.')
        else
          ..._reservations.map(_reservationCard),
      ],
    );
  }

  Widget _sectionLabel(String text) => Text(
        text,
        style: const TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w700,
          color: LFColors.slate,
          letterSpacing: 0.5,
        ),
      );

  Widget _emptyHint(String text) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 12),
        child: Text(text, style: const TextStyle(color: LFColors.slate)),
      );

  Widget _queueCard(Ticket t) {
    // Progress heuristic: fewer people ahead => closer to the front.
    final pos = t.position;
    final progress = pos <= 1 ? 0.92 : (1 / (pos + 1)).clamp(0.1, 0.9);
    final estWait = pos <= 0 ? 0 : pos * 4; // ~4 min per person (mock)
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: LFCard(
        borderColor: pos <= 1 ? LFColors.teal : LFColors.border,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    t.queueName ?? 'Queue',
                    style: const TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w800,
                      color: LFColors.ink,
                    ),
                  ),
                ),
                Text(
                  t.status == 'CALLED' || t.status == 'SERVING'
                      ? "It's your turn"
                      : '#${t.position} in line',
                  style: const TextStyle(
                    color: LFColors.teal,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Est. wait: $estWait min${estWait == 1 ? '' : 's'}',
                    style: const TextStyle(color: LFColors.slate),
                  ),
                ),
                Text(
                  '${(progress * 100).round()}%',
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    color: LFColors.teal,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            ClipRRect(
              borderRadius: BorderRadius.circular(999),
              child: LinearProgressIndicator(
                value: progress.toDouble(),
                minHeight: 8,
                backgroundColor: const Color(0xFFE4E7EC),
                color: LFColors.teal,
              ),
            ),
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                onPressed: () => _leaveQueue(t),
                style: TextButton.styleFrom(foregroundColor: LFColors.danger),
                icon: const Icon(Icons.cancel_outlined, size: 18),
                label: const Text('Leave Queue'),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _reservationCard(Reservation r) {
    final date = DateFormat('EEE, MMM d').format(r.startTime.toUtc());
    final time = DateFormat('h:mm a').format(r.startTime.toUtc());
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: LFCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    r.businessName ?? r.resourceName ?? 'Reservation',
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w800,
                      color: LFColors.ink,
                    ),
                  ),
                ),
                if (r.status == 'PENDING')
                  InfoPill(
                    text: 'Pending',
                    bg: const Color(0xFFFEF0C7),
                    fg: const Color(0xFFB54708),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                const Icon(Icons.calendar_today_outlined,
                    size: 16, color: LFColors.teal),
                const SizedBox(width: 6),
                Text(date, style: const TextStyle(color: LFColors.slate)),
                const SizedBox(width: 16),
                const Icon(Icons.access_time, size: 16, color: LFColors.teal),
                const SizedBox(width: 6),
                Text('$time (UTC)',
                    style: const TextStyle(color: LFColors.slate)),
              ],
            ),
            const SizedBox(height: 12),
            OutlinedButton(
              onPressed: () => _cancelReservation(r),
              style: OutlinedButton.styleFrom(
                foregroundColor: LFColors.danger,
                side: const BorderSide(color: Color(0xFFFECDCA)),
                minimumSize: const Size.fromHeight(44),
              ),
              child: const Text('Cancel'),
            ),
          ],
        ),
      ),
    );
  }
}
