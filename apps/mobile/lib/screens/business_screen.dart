import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../api_client.dart';
import '../auth_service.dart';
import '../action_guard.dart';
import '../favorites_service.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets.dart';
import 'booking_screen.dart';
import 'ticket_screen.dart';

/// Business detail screen (hero image, join/reserve CTAs, about, services,
/// reviews, report-an-issue). Preserves the queue-join + booking + complaint
/// flows from the original screen.
class BusinessScreen extends StatefulWidget {
  final Business business;
  const BusinessScreen({super.key, required this.business});

  @override
  State<BusinessScreen> createState() => _BusinessScreenState();
}

class _BusinessScreenState extends State<BusinessScreen> {
  bool _joining = false;

  Future<void> _openBooking([ResourceInfo? resource]) async {
    final resources = widget.business.resources;
    if (resources.isEmpty) return;

    // If a specific resource was passed, use it. Otherwise, when there are
    // several bookable resources, let the customer choose which one.
    ResourceInfo? res = resource;
    if (res == null) {
      if (resources.length == 1) {
        res = resources.first;
      } else {
        res = await showDialog<ResourceInfo>(
          context: context,
          builder: (_) => _ResourcePicker(resources: resources),
        );
        if (res == null) return; // cancelled
      }
    }
    if (!mounted) return;
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => BookingScreen(resource: res!)),
    );
  }

  Future<void> _joinFirstQueue() async {
    final b = widget.business;
    if (b.queues.isEmpty) return;
    final queue = b.queues.first;

    String? serviceId;
    if (b.services.isNotEmpty) {
      final picked = await showDialog<_ServicePick>(
        context: context,
        builder: (_) => _ServicePicker(services: b.services),
      );
      if (picked == null) return;
      serviceId = picked.serviceId;
    }
    if (!mounted) return;

    // Advisory rate guard: warn if the customer is firing lots of actions.
    final guard = context.read<ActionGuard>();
    if (guard.wouldWarn) {
      final go = await showRateWarning(context, guard.recentCount);
      if (!go || !mounted) return;
    }
    guard.record();

    setState(() => _joining = true);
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
      if (mounted) setState(() => _joining = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final b = widget.business;
    return Scaffold(
      body: CustomScrollView(
        slivers: [
          SliverAppBar(
            pinned: true,
            expandedHeight: 220,
            backgroundColor: LFColors.teal,
            foregroundColor: Colors.white,
            actions: [
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: _FavoriteAction(businessId: b.id),
              ),
            ],
            flexibleSpace: FlexibleSpaceBar(
              background: _hero(b),
            ),
          ),
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          b.category.toUpperCase(),
                          style: const TextStyle(
                            color: LFColors.teal,
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 0.5,
                          ),
                        ),
                      ),
                      RatingBadge(rating: b.rating),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    b.name,
                    style: const TextStyle(
                      fontSize: 24,
                      fontWeight: FontWeight.w800,
                      color: LFColors.ink,
                    ),
                  ),
                  if (b.address != null) ...[
                    const SizedBox(height: 4),
                    Text(b.address!,
                        style: const TextStyle(color: LFColors.slate)),
                  ],
                  const SizedBox(height: 20),

                  if (b.hasQueue)
                    FilledButton(
                      onPressed: _joining ? null : _joinFirstQueue,
                      child: _joining
                          ? const SizedBox(
                              width: 20,
                              height: 20,
                              child: CircularProgressIndicator(
                                  strokeWidth: 2, color: Colors.white),
                            )
                          : const Text('Join Queue Now'),
                    ),
                  if (b.hasQueue && b.hasReservations)
                    const SizedBox(height: 12),
                  if (b.hasReservations)
                    OutlinedButton(
                      onPressed: () => _openBooking(),
                      child: const Text('Make Reservation'),
                    ),

                  if (b.description != null) ...[
                    const SizedBox(height: 24),
                    const _Heading('About'),
                    const SizedBox(height: 8),
                    Text(
                      b.description!,
                      style: const TextStyle(
                        color: LFColors.slate,
                        height: 1.5,
                      ),
                    ),
                  ],

                  if (b.services.isNotEmpty) ...[
                    const SizedBox(height: 24),
                    const _Heading('Services Available'),
                    const SizedBox(height: 8),
                    ...b.services.map(
                      (s) => Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: LFCard(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 16, vertical: 14),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  s.name,
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w600,
                                    color: LFColors.ink,
                                  ),
                                ),
                              ),
                              const Icon(Icons.check_circle,
                                  color: LFColors.success, size: 20),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ],

                  const SizedBox(height: 24),
                  const _Heading('Customer Reviews'),
                  const SizedBox(height: 8),
                  _mockReview(b),

                  const SizedBox(height: 24),
                  OutlinedButton.icon(
                    onPressed: _openComplaint,
                    style: OutlinedButton.styleFrom(
                      foregroundColor: LFColors.slate,
                      side: const BorderSide(color: LFColors.border),
                    ),
                    icon: const Icon(Icons.flag_outlined),
                    label: const Text('Report an issue'),
                  ),
                  const SizedBox(height: 8),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _hero(Business b) {
    final fallback = Container(
      color: const Color(0xFFE6F6F3),
      child: Icon(categoryIcon(b.category), size: 72, color: LFColors.teal),
    );
    if (b.imageUrl == null) return fallback;
    return Image.network(
      b.imageUrl!,
      fit: BoxFit.cover,
      errorBuilder: (_, __, ___) => fallback,
      loadingBuilder: (c, child, p) => p == null ? child : fallback,
    );
  }

  Widget _mockReview(Business b) {
    return LFCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Expanded(
                child: Text('Alex M.',
                    style: TextStyle(fontWeight: FontWeight.w700)),
              ),
              RatingBadge(rating: 5.0),
            ],
          ),
          const SizedBox(height: 6),
          const Text(
            '“Amazing experience! The live wait-time estimate was spot on — '
            'I walked in right as my turn arrived.”',
            style: TextStyle(color: LFColors.slate, height: 1.4),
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

/// Heart action for the business app bar (white, so it reads on the teal/hero).
class _FavoriteAction extends StatelessWidget {
  final String businessId;
  const _FavoriteAction({required this.businessId});

  @override
  Widget build(BuildContext context) {
    final favorites = context.watch<FavoritesService>();
    final isFav = favorites.isFavorite(businessId);
    return IconButton(
      tooltip: isFav ? 'Remove from favorites' : 'Add to favorites',
      icon: Icon(
        isFav ? Icons.favorite_rounded : Icons.favorite_border_rounded,
        color: isFav ? LFColors.danger : Colors.white,
      ),
      onPressed: () async {
        try {
          await context.read<FavoritesService>().toggle(businessId);
        } on ApiException catch (e) {
          if (context.mounted) {
            ScaffoldMessenger.of(context)
                .showSnackBar(SnackBar(content: Text(e.message)));
          }
        }
      },
    );
  }
}

class _Heading extends StatelessWidget {
  final String text;
  const _Heading(this.text);
  @override
  Widget build(BuildContext context) {
    return Text(
      text,
      style: const TextStyle(
        fontSize: 18,
        fontWeight: FontWeight.w800,
        color: LFColors.ink,
      ),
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
              Text('Report an issue',
                  style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: 4),
              Text('About ${widget.business.name}',
                  style: const TextStyle(color: LFColors.slate)),
              const SizedBox(height: 16),
              TextField(
                controller: _subject,
                decoration: const InputDecoration(labelText: 'Subject'),
                textInputAction: TextInputAction.next,
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _message,
                decoration:
                    const InputDecoration(labelText: 'What went wrong?'),
                minLines: 3,
                maxLines: 6,
              ),
              if (_error != null) ...[
                const SizedBox(height: 8),
                Text(_error!, style: const TextStyle(color: LFColors.danger)),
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

/// Centered dialog letting the customer choose which bookable resource to
/// reserve (e.g. "Court 1" vs "Court 2") when a business has more than one.
class _ResourcePicker extends StatelessWidget {
  final List<ResourceInfo> resources;
  const _ResourcePicker({required this.resources});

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

/// Centered dialog letting the customer choose which service they're queueing
/// for. Shown via showDialog so it appears in the middle of the screen.
class _ServicePicker extends StatelessWidget {
  final List<Service> services;
  const _ServicePicker({required this.services});

  @override
  Widget build(BuildContext context) {
    return Dialog(
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
      ),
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
