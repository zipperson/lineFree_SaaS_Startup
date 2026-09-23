import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../api_client.dart';
import '../auth_service.dart';
import '../models.dart';
import 'ticket_screen.dart';

/// My activity: active queue tickets (M2). Reservations added in M3.
class ActivityScreen extends StatefulWidget {
  const ActivityScreen({super.key});

  @override
  State<ActivityScreen> createState() => _ActivityScreenState();
}

class _ActivityScreenState extends State<ActivityScreen> {
  List<Ticket> _tickets = [];
  bool _loading = true;
  String? _error;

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
        _error = 'Could not load your activity.';
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My activity')),
      body: RefreshIndicator(
        onRefresh: _load,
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
      ]);
    }
    if (_tickets.isEmpty) {
      return ListView(children: const [
        SizedBox(height: 80),
        Center(child: Text('No active tickets. Join a queue to get started.')),
      ]);
    }
    return ListView.separated(
      padding: const EdgeInsets.all(16),
      itemCount: _tickets.length,
      separatorBuilder: (_, _) => const SizedBox(height: 12),
      itemBuilder: (context, i) {
        final t = _tickets[i];
        return Card(
          child: ListTile(
            leading: CircleAvatar(child: Text('${t.number}')),
            title: Text(t.queueName ?? 'Queue'),
            subtitle: Text(
              t.status == 'WAITING'
                  ? 'Position ${t.position}'
                  : t.status,
            ),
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
    );
  }
}
