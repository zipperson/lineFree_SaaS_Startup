import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../api_client.dart';
import '../auth_service.dart';
import '../models.dart';
import 'ticket_screen.dart';

/// My activity: active queue tickets + reservations, in two tabs.
class ActivityScreen extends StatelessWidget {
  const ActivityScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('My activity'),
          bottom: const TabBar(
            tabs: [
              Tab(text: 'Tickets'),
              Tab(text: 'Reservations'),
            ],
          ),
        ),
        body: const TabBarView(
          children: [_TicketsTab(), _ReservationsTab()],
        ),
      ),
    );
  }
}

class _TicketsTab extends StatefulWidget {
  const _TicketsTab();
  @override
  State<_TicketsTab> createState() => _TicketsTabState();
}

class _TicketsTabState extends State<_TicketsTab>
    with AutomaticKeepAliveClientMixin {
  List<Ticket> _tickets = [];
  bool _loading = true;
  String? _error;

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final api = context.read<AuthService>().api;
      final data = await api.get('/my/tickets') as List;
      setState(() {
        _tickets = data
            .map((t) => Ticket.fromJson((t as Map).cast<String, dynamic>()))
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
        _error = 'Could not load tickets.';
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    if (_loading) return const Center(child: CircularProgressIndicator());
    return RefreshIndicator(
      onRefresh: _load,
      child: _error != null
          ? ListView(children: [const SizedBox(height: 80), Center(child: Text(_error!))])
          : _tickets.isEmpty
              ? ListView(children: const [
                  SizedBox(height: 80),
                  Center(child: Text('No active tickets.')),
                ])
              : ListView.separated(
                  padding: const EdgeInsets.all(16),
                  itemCount: _tickets.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 12),
                  itemBuilder: (context, i) {
                    final t = _tickets[i];
                    return Card(
                      child: ListTile(
                        leading: CircleAvatar(child: Text('${t.number}')),
                        title: Text(t.queueName ?? 'Queue'),
                        subtitle: Text(t.status == 'WAITING'
                            ? 'Position ${t.position}'
                            : t.status),
                        trailing: const Icon(Icons.chevron_right),
                        onTap: t.queueId == null
                            ? null
                            : () async {
                                await Navigator.of(context).push(
                                  MaterialPageRoute(
                                    builder: (_) => TicketScreen(
                                      ticketId: t.id,
                                      number: t.number,
                                      initialPosition: t.position,
                                      queueId: t.queueId!,
                                      queueName: t.queueName ?? 'Queue',
                                    ),
                                  ),
                                );
                                if (mounted) _load();
                              },
                      ),
                    );
                  },
                ),
    );
  }
}

class _ReservationsTab extends StatefulWidget {
  const _ReservationsTab();
  @override
  State<_ReservationsTab> createState() => _ReservationsTabState();
}

class _ReservationsTabState extends State<_ReservationsTab>
    with AutomaticKeepAliveClientMixin {
  List<Reservation> _reservations = [];
  bool _loading = true;
  String? _error;
  String? _cancellingId;

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final api = context.read<AuthService>().api;
      final data = await api.get('/my/reservations') as List;
      setState(() {
        _reservations = data
            .map((r) => Reservation.fromJson((r as Map).cast<String, dynamic>()))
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
        _error = 'Could not load reservations.';
        _loading = false;
      });
    }
  }

  Future<void> _cancel(Reservation r) async {
    setState(() => _cancellingId = r.id);
    try {
      await context
          .read<AuthService>()
          .api
          .post('/reservations/${r.id}/cancel');
      await _load();
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    } finally {
      if (mounted) setState(() => _cancellingId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    if (_loading) return const Center(child: CircularProgressIndicator());
    final fmt = DateFormat('EEE MMM d, h:mm a');
    return RefreshIndicator(
      onRefresh: _load,
      child: _error != null
          ? ListView(children: [const SizedBox(height: 80), Center(child: Text(_error!))])
          : _reservations.isEmpty
              ? ListView(children: const [
                  SizedBox(height: 80),
                  Center(child: Text('No reservations yet.')),
                ])
              : ListView.separated(
                  padding: const EdgeInsets.all(16),
                  itemCount: _reservations.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 12),
                  itemBuilder: (context, i) {
                    final r = _reservations[i];
                    // PENDING requests await staff approval; BOOKED are
                    // confirmed. Both can still be cancelled by the customer.
                    final pending = r.status == 'PENDING';
                    final cancellable =
                        r.status == 'BOOKED' || r.status == 'PENDING';
                    final statusLine =
                        pending ? '\nAwaiting approval' : '';
                    return Card(
                      child: ListTile(
                        leading: Icon(
                          pending
                              ? Icons.hourglass_top_outlined
                              : Icons.event_available_outlined,
                        ),
                        title: Text(r.resourceName ?? 'Reservation'),
                        subtitle: Text(
                          '${r.businessName ?? ''}\n${fmt.format(r.startTime.toUtc())} (UTC)$statusLine',
                        ),
                        isThreeLine: true,
                        trailing: cancellable
                            ? (_cancellingId == r.id
                                ? const SizedBox(
                                    width: 20,
                                    height: 20,
                                    child: CircularProgressIndicator(
                                        strokeWidth: 2),
                                  )
                                : TextButton(
                                    onPressed: _cancellingId == null
                                        ? () => _cancel(r)
                                        : null,
                                    child: const Text('Cancel'),
                                  ))
                            : Text(r.status),
                      ),
                    );
                  },
                ),
    );
  }
}
