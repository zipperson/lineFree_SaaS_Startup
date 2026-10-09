import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'api_client.dart';
import 'auth_service.dart';
import 'action_guard.dart';
import 'models.dart';
import 'screens/booking_screen.dart';
import 'screens/ticket_screen.dart';

/// Shared join-queue and reservation flows so both the business detail screen
/// and the discovery (home) cards can trigger them as popups without first
/// routing to the business page.

/// Result of the service picker dialog. serviceId null = "any / not specified".
class ServicePick {
  final String? serviceId;
  const ServicePick(this.serviceId);
}

/// Join a business's (first) queue. Shows a centered "What are you here for?"
/// service picker when the business has services, applies the advisory rate
/// guard, calls the API, and navigates to the ticket screen on success.
Future<void> joinQueueFlow(BuildContext context, Business business) async {
  if (business.queues.isEmpty) return;
  final queue = business.queues.first;

  String? serviceId;
  if (business.services.isNotEmpty) {
    final picked = await showDialog<ServicePick>(
      context: context,
      builder: (_) => ServicePicker(services: business.services),
    );
    if (picked == null) return; // cancelled
    serviceId = picked.serviceId;
  }
  if (!context.mounted) return;

  final guard = context.read<ActionGuard>();
  if (guard.wouldWarn) {
    final go = await showRateWarning(context, guard.recentCount);
    if (!go || !context.mounted) return;
  }
  guard.record();

  try {
    final res = await context.read<AuthService>().api.post('/queue/join', {
      'queueId': queue.id,
      if (serviceId != null) 'serviceId': serviceId,
    });
    final t = Ticket.fromJson((res as Map).cast<String, dynamic>());
    if (!context.mounted) return;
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
    if (context.mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.message)));
    }
  }
}

/// Open the booking flow for a business. Shows a centered resource picker when
/// there is more than one bookable resource, then pushes the booking screen.
Future<void> openBookingFlow(
  BuildContext context,
  Business business, [
  ResourceInfo? resource,
]) async {
  final resources = business.resources;
  if (resources.isEmpty) return;

  ResourceInfo? res = resource;
  if (res == null) {
    if (resources.length == 1) {
      res = resources.first;
    } else {
      res = await showDialog<ResourceInfo>(
        context: context,
        builder: (_) => ResourcePicker(resources: resources),
      );
      if (res == null) return; // cancelled
    }
  }
  if (!context.mounted) return;
  Navigator.of(context).push(
    MaterialPageRoute(builder: (_) => BookingScreen(resource: res!)),
  );
}

/// Centered dialog: choose which service you're queueing for.
class ServicePicker extends StatelessWidget {
  final List<Service> services;
  const ServicePicker({super.key, required this.services});

  @override
  Widget build(BuildContext context) {
    return Dialog(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      insetPadding: const EdgeInsets.symmetric(horizontal: 28, vertical: 24),
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.of(context).size.height * 0.7,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Padding(
              padding: EdgeInsets.fromLTRB(20, 20, 20, 8),
              child: Text(
                'What are you here for?',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                textAlign: TextAlign.center,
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
                          Navigator.of(context).pop(ServicePick(s.id)),
                    ),
                  ),
                  ListTile(
                    leading: const Icon(Icons.help_outline),
                    title: const Text('Not sure / general'),
                    onTap: () =>
                        Navigator.of(context).pop(const ServicePick(null)),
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

/// Centered dialog: choose which bookable resource to reserve.
class ResourcePicker extends StatelessWidget {
  final List<ResourceInfo> resources;
  const ResourcePicker({super.key, required this.resources});

  @override
  Widget build(BuildContext context) {
    return Dialog(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      insetPadding: const EdgeInsets.symmetric(horizontal: 28, vertical: 24),
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.of(context).size.height * 0.7,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Padding(
              padding: EdgeInsets.fromLTRB(20, 20, 20, 8),
              child: Text(
                'What would you like to reserve?',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                textAlign: TextAlign.center,
              ),
            ),
            Flexible(
              child: ListView(
                shrinkWrap: true,
                children: resources
                    .map(
                      (r) => ListTile(
                        leading: const Icon(Icons.event_seat_outlined),
                        title: Text(r.name),
                        onTap: () => Navigator.of(context).pop(r),
                      ),
                    )
                    .toList(),
              ),
            ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
  }
}
