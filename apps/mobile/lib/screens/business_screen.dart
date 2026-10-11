import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../api_client.dart';
import '../auth_service.dart';
import '../business_actions.dart';
import '../favorites_service.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets.dart';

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

  Future<void> _openBooking([ResourceInfo? resource]) =>
      openBookingFlow(context, widget.business, resource);

  Future<void> _joinFirstQueue() async {
    setState(() => _joining = true);
    try {
      await joinQueueFlow(context, widget.business);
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
                  if (b.status != null) ...[
                    const SizedBox(height: 10),
                    _StatusChip(status: b.status!),
                  ],
                  const SizedBox(height: 20),

                  if (b.hasQueue)
                    FilledButton(
                      onPressed:
                          (!b.isOpen || _joining) ? null : _joinFirstQueue,
                      child: _joining
                          ? const SizedBox(
                              width: 20,
                              height: 20,
                              child: CircularProgressIndicator(
                                  strokeWidth: 2, color: Colors.white),
                            )
                          : Text(b.isOpen ? 'Join Queue Now' : 'Closed'),
                    ),
                  if (b.hasQueue && b.hasReservations)
                    const SizedBox(height: 12),
                  if (b.hasReservations)
                    OutlinedButton(
                      onPressed: b.isOpen ? () => _openBooking() : null,
                      child: Text(b.isOpen ? 'Make Reservation' : 'Closed'),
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

                  if (b.hours.isNotEmpty) ...[
                    const SizedBox(height: 24),
                    const _Heading('Operating Hours'),
                    const SizedBox(height: 8),
                    _OperatingHours(business: b),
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
    // Shared tag with the discovery card so the image flies into the detail
    // hero on open (spatial continuity).
    return Hero(
      tag: 'biz-image-${b.id}',
      child: b.imageUrl == null
          ? fallback
          : Image.network(
              b.imageUrl!,
              fit: BoxFit.cover,
              errorBuilder: (_, __, ___) => fallback,
              loadingBuilder: (c, child, p) => p == null ? child : fallback,
            ),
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

/// Open/closed status chip shown under the business name.
class _StatusChip extends StatelessWidget {
  final String status; // 'open' | 'after_hours' | 'closed'
  const _StatusChip({required this.status});

  @override
  Widget build(BuildContext context) {
    late final Color bg;
    late final Color fg;
    late final String label;
    switch (status) {
      case 'open':
        bg = const Color(0xFFECFDF3);
        fg = const Color(0xFF027A48);
        label = 'Open now';
        break;
      case 'after_hours':
        bg = const Color(0xFFFEF0C7);
        fg = const Color(0xFFB54708);
        label = 'Closed · outside hours';
        break;
      default:
        bg = const Color(0xFFFEF3F2);
        fg = const Color(0xFFB42318);
        label = 'Closed';
    }
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 8,
            height: 8,
            decoration: BoxDecoration(color: fg, shape: BoxShape.circle),
          ),
          const SizedBox(width: 6),
          Text(
            label,
            style: TextStyle(color: fg, fontWeight: FontWeight.w700, fontSize: 12),
          ),
        ],
      ),
    );
  }
}

/// Weekly operating-hours table (Sun..Sat), highlighting today's row. Times
/// are Philippine-local minutes-from-midnight as served by the API.
class _OperatingHours extends StatelessWidget {
  final Business business;
  const _OperatingHours({required this.business});

  static const _dayNames = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];

  // Current PH-local weekday (UTC+8), so "today" matches the server.
  int get _todayPh {
    final nowPh = DateTime.now().toUtc().add(const Duration(hours: 8));
    return nowPh.weekday % 7; // DateTime: Mon=1..Sun=7 -> 0=Sun..6=Sat
  }

  String _fmt(int minuteOfDay) {
    final h24 = minuteOfDay ~/ 60;
    final m = minuteOfDay % 60;
    final ampm = h24 >= 12 ? 'PM' : 'AM';
    final h12 = h24 % 12 == 0 ? 12 : h24 % 12;
    return '$h12:${m.toString().padLeft(2, '0')} $ampm';
  }

  @override
  Widget build(BuildContext context) {
    final byDay = {for (final h in business.hours) h.dayOfWeek: h};
    final today = _todayPh;
    return LFCard(
      child: Column(
        children: List.generate(7, (dow) {
          final h = byDay[dow];
          final isToday = dow == today;
          final text =
              h == null ? 'Closed' : '${_fmt(h.openMinute)} – ${_fmt(h.closeMinute)}';
          return Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    _dayNames[dow],
                    style: TextStyle(
                      color: isToday ? LFColors.ink : LFColors.slate,
                      fontWeight:
                          isToday ? FontWeight.w800 : FontWeight.w500,
                    ),
                  ),
                ),
                Text(
                  text,
                  style: TextStyle(
                    color: h == null
                        ? LFColors.danger
                        : (isToday ? LFColors.ink : LFColors.slate),
                    fontWeight:
                        isToday ? FontWeight.w800 : FontWeight.w500,
                  ),
                ),
              ],
            ),
          );
        }),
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


