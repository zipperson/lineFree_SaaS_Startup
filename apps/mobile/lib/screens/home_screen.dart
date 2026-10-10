import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../api_client.dart';
import '../auth_service.dart';
import '../business_actions.dart';
import '../favorites_service.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets.dart';
import 'business_screen.dart';

/// Home tab: greeting, search, category chips, and nearby business cards.
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  List<Business> _all = [];
  bool _loading = true;
  String? _error;
  String _query = '';
  String _category = 'All';

  static const _categories = [
    'All',
    'Favorites',
    'Restaurants',
    'Salons',
    'Clinics',
    'Sports',
    'Commute',
  ];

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
      final data = await api.get('/businesses') as List;
      setState(() {
        _all = data
            .map((b) => Business.fromJson((b as Map).cast<String, dynamic>()))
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
        _error = 'Could not load businesses.';
        _loading = false;
      });
    }
  }

  List<Business> _filteredWith(Set<String> favoriteIds) {
    final q = _query.trim().toLowerCase();
    return _all.where((b) {
      final catOk = _category == 'All'
          ? true
          : _category == 'Favorites'
              ? favoriteIds.contains(b.id)
              : b.category == _category;
      final qOk = q.isEmpty ||
          b.name.toLowerCase().contains(q) ||
          b.category.toLowerCase().contains(q) ||
          (b.address ?? '').toLowerCase().contains(q);
      return catOk && qOk;
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthService>();
    final favorites = context.watch<FavoritesService>();
    final name = auth.customer?.name?.split(' ').first ?? 'there';
    return RefreshIndicator(
      onRefresh: _load,
      child: CustomScrollView(
        slivers: [
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Welcome back',
                      style: TextStyle(color: LFColors.slate)),
                  Text(
                    'Hello, $name 👋',
                    style: const TextStyle(
                      fontSize: 24,
                      fontWeight: FontWeight.w800,
                      color: LFColors.ink,
                    ),
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    onChanged: (v) => setState(() => _query = v),
                    decoration: const InputDecoration(
                      prefixIcon: Icon(Icons.search, color: LFColors.slate),
                      hintText: 'Search services, salons, clinics...',
                    ),
                  ),
                  const SizedBox(height: 14),
                  SizedBox(
                    height: 40,
                    child: ListView.separated(
                      scrollDirection: Axis.horizontal,
                      itemCount: _categories.length,
                      separatorBuilder: (_, __) => const SizedBox(width: 8),
                      itemBuilder: (_, i) => CategoryChip(
                        label: _categories[i],
                        selected: _category == _categories[i],
                        onTap: () =>
                            setState(() => _category = _categories[i]),
                      ),
                    ),
                  ),
                  const SizedBox(height: 20),
                  SectionTitle(
                    _category == 'Favorites'
                        ? 'Your Favorites'
                        : 'Nearby Businesses',
                  ),
                  const SizedBox(height: 12),
                ],
              ),
            ),
          ),
          ..._buildListSlivers(favorites.ids),
          // Clear the bottom nav bar + the device's gesture/nav inset so the
          // last card isn't hidden behind it.
          SliverToBoxAdapter(
            child: SizedBox(
              height: 24 + MediaQuery.of(context).viewPadding.bottom,
            ),
          ),
        ],
      ),
    );
  }

  List<Widget> _buildListSlivers(Set<String> favoriteIds) {
    if (_loading) {
      return [
        const SliverToBoxAdapter(
          child: Padding(
            padding: EdgeInsets.only(top: 60),
            child: Center(child: CircularProgressIndicator()),
          ),
        ),
      ];
    }
    if (_error != null) {
      return [
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.only(top: 60),
            child: Column(
              children: [
                Text(_error!),
                const SizedBox(height: 12),
                FilledButton(onPressed: _load, child: const Text('Retry')),
              ],
            ),
          ),
        ),
      ];
    }
    final items = _filteredWith(favoriteIds);
    if (items.isEmpty) {
      final msg = _category == 'Favorites'
          ? 'No favorites yet. Tap the heart on a business to save it here.'
          : 'No businesses match your search.';
      return [
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.only(top: 60),
            child: Center(
              child: Text(msg, textAlign: TextAlign.center),
            ),
          ),
        ),
      ];
    }
    return [
      SliverPadding(
        padding: const EdgeInsets.symmetric(horizontal: 20),
        sliver: SliverList.separated(
          itemCount: items.length,
          separatorBuilder: (_, __) => const SizedBox(height: 14),
          itemBuilder: (_, i) => BusinessCard(business: items[i]),
        ),
      ),
    ];
  }
}

/// A business card with image, category, rating, wait pill, and actions.
class BusinessCard extends StatelessWidget {
  final Business business;
  const BusinessCard({super.key, required this.business});

  void _open(BuildContext context) {
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => BusinessScreen(business: business)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final b = business;
    return LFCard(
      onTap: () => _open(context),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // IntrinsicHeight lets the thumbnail stretch to match the height of
          // the text column beside it (top aligns with the category row, bottom
          // aligns with the address row).
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _Thumb(business: b),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                    Row(
                      children: [
                        // Category + wait pill grouped on the left; the pill
                        // truncates rather than pushing the right-side items.
                        Expanded(
                          child: Row(
                            children: [
                              Text(
                                b.category.toUpperCase(),
                                style: const TextStyle(
                                  color: LFColors.teal,
                                  fontSize: 11,
                                  fontWeight: FontWeight.w700,
                                  letterSpacing: 0.5,
                                ),
                              ),
                              const SizedBox(width: 8),
                              Flexible(child: _waitPill(b)),
                            ],
                          ),
                        ),
                        // Rating + heart pinned to the right.
                        RatingBadge(rating: b.rating),
                        const SizedBox(width: 4),
                        FavoriteButton(businessId: b.id),
                      ],
                    ),
                    const SizedBox(height: 2),
                    Text(
                      b.name,
                      style: const TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w800,
                        color: LFColors.ink,
                      ),
                    ),
                    if ((b.address ?? '').trim().isNotEmpty) ...[
                      const SizedBox(height: 3),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Icon(
                            Icons.location_on_outlined,
                            size: 14,
                            color: LFColors.slate,
                          ),
                          const SizedBox(width: 3),
                          Expanded(
                            child: Text(
                              b.address!,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 12,
                                color: LFColors.slate,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              if (b.hasQueue)
                Expanded(
                  child: FilledButton(
                    // Join directly from the card via the queue popup, instead
                    // of first routing to the business page. Disabled while the
                    // business is closed (the server rejects it anyway).
                    onPressed:
                        b.isOpen ? () => joinQueueFlow(context, b) : null,
                    style: FilledButton.styleFrom(
                      minimumSize: const Size.fromHeight(44),
                    ),
                    child: Text(b.isOpen ? 'Join Queue' : 'Closed'),
                  ),
                ),
              if (b.hasQueue && b.hasReservations) const SizedBox(width: 10),
              if (b.hasReservations)
                Expanded(
                  child: OutlinedButton(
                    onPressed:
                        b.isOpen ? () => openBookingFlow(context, b) : null,
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size.fromHeight(44),
                    ),
                    child: Text(b.isOpen ? 'Reserve' : 'Closed'),
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _waitPill(Business b) {
    // When the business is closed (or after hours), surface that instead of a
    // wait estimate — you can't join a line that isn't open.
    if (!b.isOpen) return InfoPill.closed();
    // Mock wait indicator derived from rating so cards feel alive.
    if (b.rating >= 4.85) return InfoPill.available();
    final mins = b.hasQueue ? (10 + ((b.name.length % 4) * 5)) : 15;
    return InfoPill.wait('~$mins min wait');
  }
}

class _Thumb extends StatelessWidget {
  final Business business;
  const _Thumb({required this.business});

  // Fixed width; the height stretches to match the text column (the parent Row
  // uses CrossAxisAlignment.stretch inside an IntrinsicHeight), so the top of
  // the image lines up with the category and the bottom with the address.
  static const double _width = 64;
  static const double _minHeight = 64;

  @override
  Widget build(BuildContext context) {
    final radius = BorderRadius.circular(12);
    final placeholder = Container(
      color: const Color(0xFFE6F6F3),
      child: Icon(categoryIcon(business.category), color: LFColors.teal),
    );

    // Positioned.fill lets the image/placeholder fill the height the parent
    // Row allots (which stretches to the text column) WITHOUT the image
    // reporting an unbounded intrinsic height — that previously collapsed the
    // whole card. The outer SizedBox fixes only the width + a minimum height.
    final Widget inner = Stack(
      children: [
        Positioned.fill(
          child: business.imageUrl == null
              ? placeholder
              : Image.network(
                  business.imageUrl!,
                  fit: BoxFit.cover,
                  errorBuilder: (_, __, ___) => placeholder,
                  loadingBuilder: (c, child, p) =>
                      p == null ? child : placeholder,
                ),
        ),
      ],
    );

    return SizedBox(
      width: _width,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: _minHeight),
        child: ClipRRect(borderRadius: radius, child: inner),
      ),
    );
  }
}
