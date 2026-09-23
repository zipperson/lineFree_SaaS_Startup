import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../api_client.dart';
import '../auth_service.dart';
import '../models.dart';
import 'ticket_screen.dart';

/// Business detail. Queues can be joined (M2); resources can be booked (M3).
class BusinessScreen extends StatefulWidget {
  final Business business;
  const BusinessScreen({super.key, required this.business});

  @override
  State<BusinessScreen> createState() => _BusinessScreenState();
}

class _BusinessScreenState extends State<BusinessScreen> {
  String? _joiningQueueId;

  void _openBooking(ResourceInfo resource) {
    // Booking flow is implemented in M3. Placeholder for now.
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Booking coming soon.')),
    );
  }

  Future<void> _join(QueueInfo queue) async {
    setState(() => _joiningQueueId = queue.id);
    try {
      final res = await context
          .read<AuthService>()
          .api
          .post('/queue/join', {'queueId': queue.id});
      final t = Ticket.fromJson((res as Map).cast<String, dynamic>());
      if (!mounted) return;
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => TicketScreen(
            ticketId: t.id,
            number: t.number,
            initialPosition: t.position,
            queueId: queue.id,
            queueName: queue.name,
          ),
        ),
      );
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    } finally {
      if (mounted) setState(() => _joiningQueueId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final b = widget.business;
    return Scaffold(
      appBar: AppBar(title: Text(b.name)),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (b.description != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Text(b.description!),
            ),
          if (b.address != null)
            Text(b.address!, style: const TextStyle(color: Colors.grey)),
          const SizedBox(height: 16),
          if (b.queues.isNotEmpty) ...[
            const _SectionHeader('Queues'),
            ...b.queues.map(
              (q) => Card(
                child: ListTile(
                  leading: const Icon(Icons.people_outline),
                  title: Text(q.name),
                  subtitle: const Text('Join to get a ticket'),
                  trailing: _joiningQueueId == q.id
                      ? const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.chevron_right),
                  onTap: _joiningQueueId == null ? () => _join(q) : null,
                ),
              ),
            ),
            const SizedBox(height: 16),
          ],
          if (b.resources.isNotEmpty) ...[
            const _SectionHeader('Bookable'),
            ...b.resources.map(
              (r) => Card(
                child: ListTile(
                  leading: const Icon(Icons.event_available_outlined),
                  title: Text(r.name),
                  subtitle: const Text('Reserve a time slot'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => _openBooking(r),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  final String text;
  const _SectionHeader(this.text);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Text(
        text.toUpperCase(),
        style: const TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.bold,
          color: Colors.grey,
          letterSpacing: 1,
        ),
      ),
    );
  }
}
