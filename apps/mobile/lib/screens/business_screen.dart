import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../api_client.dart';
import '../auth_service.dart';
import '../models.dart';
import 'booking_screen.dart';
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
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => BookingScreen(resource: resource)),
    );
  }

  Future<void> _join(QueueInfo queue) async {
    // If the business offers services, let the customer pick one first.
    String? serviceId;
    final services = widget.business.services;
    if (services.isNotEmpty) {
      final picked = await showModalBottomSheet<_ServicePick>(
        context: context,
        builder: (ctx) => _ServicePicker(services: services),
      );
      if (picked == null) return; // cancelled
      serviceId = picked.serviceId;
    }
    if (!mounted) return;

    setState(() => _joiningQueueId = queue.id);
    try {
      final res = await context.read<AuthService>().api.post('/queue/join', {
        'queueId': queue.id,
        if (serviceId != null) 'serviceId': serviceId,
      });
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
            const SizedBox(height: 16),
          ],
          const Divider(),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: _openComplaint,
            icon: const Icon(Icons.flag_outlined),
            label: const Text('Report an issue'),
          ),
        ],
      ),
    );
  }

  void _openComplaint() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _ComplaintSheet(business: widget.business),
    );
  }
}

/// A bottom sheet form to submit a complaint against the business.
class _ComplaintSheet extends StatefulWidget {
  final Business business;
  const _ComplaintSheet({required this.business});

  @override
  State<_ComplaintSheet> createState() => _ComplaintSheetState();
}

class _ComplaintSheetState extends State<_ComplaintSheet> {
  final _subject = TextEditingController();
  final _message = TextEditingController();
  bool _sending = false;
  String? _error;

  @override
  void dispose() {
    _subject.dispose();
    _message.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final subject = _subject.text.trim();
    final message = _message.text.trim();
    if (subject.isEmpty || message.isEmpty) {
      setState(() => _error = 'Please add a subject and a message.');
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await context.read<AuthService>().api.post('/complaints', {
        'businessId': widget.business.id,
        'subject': subject,
        'message': message,
      });
      if (!mounted) return;
      Navigator.of(context).pop();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Thanks — your feedback was sent.')),
      );
    } on ApiException catch (e) {
      setState(() {
        _error = e.message;
        _sending = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    // Keep the sheet within the screen and let its content scroll when the
    // keyboard is up, otherwise the Column overflows in a scroll-controlled sheet.
    return SafeArea(
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.of(context).size.height * 0.85,
        ),
        child: SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + bottomInset),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Report an issue',
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 4),
              Text(
                'About ${widget.business.name}',
                style: const TextStyle(color: Colors.grey),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: _subject,
                decoration: const InputDecoration(
                  labelText: 'Subject',
                  border: OutlineInputBorder(),
                ),
                textInputAction: TextInputAction.next,
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _message,
                decoration: const InputDecoration(
                  labelText: 'What went wrong?',
                  border: OutlineInputBorder(),
                ),
                minLines: 3,
                maxLines: 6,
              ),
              if (_error != null) ...[
                const SizedBox(height: 8),
                Text(_error!, style: const TextStyle(color: Colors.red)),
              ],
              const SizedBox(height: 16),
              FilledButton(
                onPressed: _sending ? null : _submit,
                child: _sending
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Text('Send feedback'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Result of the service picker sheet. serviceId null = "any / not specified".
class _ServicePick {
  final String? serviceId;
  const _ServicePick(this.serviceId);
}

/// Bottom sheet letting the customer choose which service they're queueing for.
class _ServicePicker extends StatelessWidget {
  final List<Service> services;
  const _ServicePicker({required this.services});

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.of(context).size.height * 0.7,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Padding(
              padding: EdgeInsets.all(16),
              child: Text(
                'What are you here for?',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
            ),
            Flexible(
              child: ListView(
                shrinkWrap: true,
                children: [
                  ...services.map(
                    (s) => ListTile(
                      leading: const Icon(Icons.medical_services_outlined),
                      title: Text(s.name),
                      onTap: () =>
                          Navigator.of(context).pop(_ServicePick(s.id)),
                    ),
                  ),
                  ListTile(
                    leading: const Icon(Icons.help_outline),
                    title: const Text('Not sure / general'),
                    onTap: () =>
                        Navigator.of(context).pop(const _ServicePick(null)),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 8),
          ],
        ),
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
