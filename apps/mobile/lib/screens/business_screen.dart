import 'package:flutter/material.dart';
import '../models.dart';

/// Business detail. M1 shows the queues and bookable resources; the actual
/// join-queue (M2) and book-slot (M3) actions are added in later tasks.
class BusinessScreen extends StatelessWidget {
  final Business business;
  const BusinessScreen({super.key, required this.business});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(business.name)),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (business.description != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Text(business.description!),
            ),
          if (business.address != null)
            Text(
              business.address!,
              style: const TextStyle(color: Colors.grey),
            ),
          const SizedBox(height: 16),
          if (business.queues.isNotEmpty) ...[
            const _SectionHeader('Queues'),
            ...business.queues.map(
              (q) => Card(
                child: ListTile(
                  leading: const Icon(Icons.people_outline),
                  title: Text(q.name),
                  subtitle: const Text('Join to get a ticket'),
                ),
              ),
            ),
            const SizedBox(height: 16),
          ],
          if (business.resources.isNotEmpty) ...[
            const _SectionHeader('Bookable'),
            ...business.resources.map(
              (r) => Card(
                child: ListTile(
                  leading: const Icon(Icons.event_available_outlined),
                  title: Text(r.name),
                  subtitle: const Text('Reserve a time slot'),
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
