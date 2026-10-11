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
import 'chrome_visibility.dart';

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

  final _scroll = ScrollController();
  bool _showBackToTop = false;
  // Discovery list layout: image-forward cards vs. compact rows.
  bool _listView = false;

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
    _scroll.addListener(_onScroll);
    _load();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _chrome = ChromeScope.maybeOf(context);
  }

  @override
  void dispose() {
    _scroll.removeListener(_onScroll);
    _scroll.dispose();
    super.dispose();
  }

  void _onScroll() {
    // Drive the shared chrome (bottom nav) from scroll direction.
    final dir = _scroll.position.userScrollDirection;
    _chrome?.onDirection(dir);
    if (_scroll.offset <= 0) _chrome?.reveal();

    final show = _scroll.offset > 400;
    if (show != _showBackToTop) setState(() => _showBackToTop = show);
  }

  ChromeVisibility? _chrome;

  void _scrollToTop() {
    _scroll.animateTo(
      0,
      duration: const Duration(milliseconds: 450),
      curve: Curves.easeOutCubic,
    );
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
          : _category == 'Open Now'
              ? b.isOpen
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
    return Stack(
      children: [
        RefreshIndicator(
          onRefresh: _load,
          child: CustomScrollView(
            controller: _scroll,
            slivers: [
              SliverToBoxAdapter(child: _header(name)),
              ..._buildBodySlivers(favorites.ids),
              // Clear the bottom nav bar + the device's gesture/nav inset.
              SliverToBoxAdapter(
                child: SizedBox(
                  height: 24 + MediaQuery.of(context).viewPadding.bottom,
                ),
              ),
            ],
          ),
        ),
        // Floating "Back to Top" pill: appears once scrolled a bit, and rides
        // with the chrome — hidden while scrolling down, shown on scroll up.
        Positioned(
          bottom: 16 + MediaQuery.of(context).viewPadding.bottom,
          left: 0,
          right: 0,
          child: _chrome == null
              ? _BackToTopPill(visible: _showBackToTop, onTap: _scrollToTop)
              : ValueListenableBuilder<bool>(
                  valueListenable: _chrome!,
                  builder: (context, chromeVisible, _) => _BackToTopPill(
                    visible: _showBackToTop && chromeVisible,
                    onTap: _scrollToTop,
                  ),
                ),
        ),
      ],
    );
  }

  // --- Location header + search + filter pills ------------------------------
  Widget _header(String name) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.location_on_rounded,
                  color: LFColors.teal, size: 18),
              const SizedBox(width: 4),
              Text(
                'DISCOVER NEARBY',
                style: TextStyle(
                  color: LFColors.subtle(context),
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.6,
                ),
              ),
            ],
          ),
          const SizedBox(height: 2),
          Row(
            children: [
              Expanded(
                child: Text(
                  'Hello, $name 👋',
                  style: TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.w800,
                    letterSpacing: -0.4,
                    color: LFColors.text(context),
                  ),
                ),
              ),
              _ViewToggle(
                listView: _listView,
                onChanged: (v) => setState(() => _listView = v),
              ),
            ],
          ),
          const SizedBox(height: 14),
          TextField(
            onChanged: (v) => setState(() => _query = v),
            decoration: InputDecoration(
              prefixIcon: Icon(Icons.search, color: LFColors.subtle(context)),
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
                icon: i == 0 ? Icons.tune_rounded : null,
                onTap: () => setState(() => _category = _categories[i]),
              ),
            ),
          ),
          const SizedBox(height: 18),
        ],
      ),
    );
  }

  List<Widget> _buildBodySlivers(Set<String> favoriteIds) {
    if (_loading) {
      return const [
        SliverToBoxAdapter(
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
            child: Center(child: Text(msg, textAlign: TextAlign.center)),
          ),
        ),
      ];
    }

    // "Open Now" rail: open businesses, horizontally scrollable. Only shown on
    // the unfiltered "All" view (and when there are enough to be worth a rail).
    final openNow = items.where((b) => b.isOpen).toList();
    final showRail =
        _category == 'All' && _query.trim().isEmpty && openNow.length >= 3;

    final slivers = <Widget>[];
    if (showRail) {
      slivers.add(
        SliverToBoxAdapter(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
                child: _RailHeader(
                  title: 'Open Now',
                  onTap: () => setState(() => _category = 'Open Now'),
                ),
              ),
              SizedBox(
                height: 232,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 20),
                  itemCount: openNow.length,
                  separatorBuilder: (_, __) => const SizedBox(width: 12),
                  itemBuilder: (_, i) => SizedBox(
                    width: 260,
                    child: Entrance(
                      index: i,
                      child: BusinessCard(business: openNow[i], compact: true),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 22),
            ],
          ),
        ),
      );
    }

    slivers.add(
      SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
          child: SectionTitle(
            _category == 'Favorites'
                ? 'Your Favorites'
                : _category == 'Open Now'
                    ? 'Open Now'
                    : 'Nearby Businesses',
          ),
        ),
      ),
    );

    slivers.add(
      SliverPadding(
        padding: const EdgeInsets.symmetric(horizontal: 20),
        sliver: SliverList.separated(
          itemCount: items.length,
          separatorBuilder: (_, __) =>
              SizedBox(height: _listView ? 10 : 14),
          itemBuilder: (_, i) => Entrance(
            index: i,
            child: _listView
                ? _CompactRow(business: items[i])
                : BusinessCard(business: items[i]),
          ),
        ),
      ),
    );

    return slivers;
  }
}

/// Segmented control to switch the discovery list between image-forward cards
/// and compact rows.
class _ViewToggle extends StatelessWidget {
  final bool listView;
  final ValueChanged<bool> onChanged;
  const _ViewToggle({required this.listView, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: LFColors.surface(context),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: LFColors.line(context)),
      ),
      padding: const EdgeInsets.all(2),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          _seg(context, Icons.grid_view_rounded, !listView, () => onChanged(false)),
          _seg(context, Icons.view_agenda_outlined, listView, () => onChanged(true)),
        ],
      ),
    );
  }

  Widget _seg(
    BuildContext context,
    IconData icon,
    bool active,
    VoidCallback onTap,
  ) {
    return GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 150),
        padding: const EdgeInsets.all(7),
        decoration: BoxDecoration(
          color: active ? LFColors.teal : Colors.transparent,
          borderRadius: BorderRadius.circular(999),
        ),
        child: Icon(
          icon,
          size: 18,
          color: active ? Colors.white : LFColors.subtle(context),
        ),
      ),
    );
  }
}

/// Compact discovery row: small left thumbnail + name, meta, status — the
/// denser "list view" alternative to the image-forward card.
class _CompactRow extends StatelessWidget {
  final Business business;
  const _CompactRow({required this.business});

  void _open(BuildContext context) {
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => BusinessScreen(business: business)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final b = business;
    final chip = _statusChip(b);
    final radius = BorderRadius.circular(12);
    final placeholder = Container(
      color: LFColors.violetSoft,
      alignment: Alignment.center,
      child: Icon(categoryIcon(b.category), color: LFColors.teal, size: 26),
    );
    return PressableScale(
      onTap: () => _open(context),
      child: Container(
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          color: LFColors.surface(context),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: LFColors.line(context)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Small thumbnail (shares the Hero so the detail transition works
            // from either view).
            ClipRRect(
              borderRadius: radius,
              child: SizedBox(
                width: 64,
                height: 64,
                child: Hero(
                  tag: 'biz-image-${b.id}',
                  child: b.imageUrl == null
                      ? placeholder
                      : Image.network(
                          b.imageUrl!,
                          fit: BoxFit.cover,
                          errorBuilder: (_, __, ___) => placeholder,
                          loadingBuilder: (c, child, p) =>
                              p == null ? child : placeholder,
                        ),
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          b.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w800,
                            color: LFColors.text(context),
                          ),
                        ),
                      ),
                      FavoriteButton(businessId: b.id, size: 20),
                    ],
                  ),
                  const SizedBox(height: 2),
                  _MetaLine(business: b),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      OverlayChip(
                        text: chip.text,
                        bg: chip.bg,
                        icon: chip.icon,
                      ),
                      if ((b.address ?? '').trim().isNotEmpty) ...[
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            b.address!,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 12,
                              color: LFColors.subtle(context),
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Section header for a horizontal rail: bold title + a chevron affordance.
/// Tapping it (when [onTap] is set) opens the full list — "See all".
class _RailHeader extends StatelessWidget {
  final String title;
  final VoidCallback? onTap;
  const _RailHeader({required this.title, this.onTap});
  @override
  Widget build(BuildContext context) {
    return PressableScale(
      onTap: onTap,
      pressedScale: 0.98,
      child: Row(
        children: [
          SectionTitle(title),
          const SizedBox(width: 6),
          Icon(Icons.chevron_right_rounded,
              color: LFColors.subtle(context), size: 22),
          if (onTap != null) ...[
            const Spacer(),
            Text(
              'See all',
              style: TextStyle(
                color: LFColors.teal,
                fontWeight: FontWeight.w700,
                fontSize: 13,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// The floating "Back to Top" pill. Springs/fades in and out with [visible].
class _BackToTopPill extends StatelessWidget {
  final bool visible;
  final VoidCallback onTap;
  const _BackToTopPill({required this.visible, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      ignoring: !visible,
      child: AnimatedSlide(
        offset: visible ? Offset.zero : const Offset(0, 1.5),
        duration: const Duration(milliseconds: 280),
        curve: Curves.easeOutCubic,
        child: AnimatedOpacity(
          opacity: visible ? 1 : 0,
          duration: const Duration(milliseconds: 220),
          child: Center(
            child: PressableScale(
              onTap: onTap,
              child: Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                decoration: BoxDecoration(
                  color: LFColors.surface(context),
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(color: LFColors.line(context)),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.12),
                      blurRadius: 14,
                      offset: const Offset(0, 4),
                    ),
                  ],
                ),
                child: const Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.keyboard_arrow_up_rounded,
                        color: LFColors.teal, size: 18),
                    SizedBox(width: 4),
                    Text(
                      'Back to Top',
                      style: TextStyle(
                        color: LFColors.teal,
                        fontWeight: FontWeight.w700,
                        fontSize: 13,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Returns the status/offer chip for a card image overlay (Open / after-hours
/// / closed / wait estimate), with a legible-on-photo background.
({String text, Color bg, IconData? icon}) _statusChip(Business b) {
  if (b.status == 'closed') {
    return (text: 'Closed', bg: const Color(0xE6D92D20), icon: Icons.lock_clock);
  }
  if (b.status == 'after_hours') {
    return (text: 'Closed now', bg: const Color(0xE6B54708), icon: Icons.schedule);
  }
  if (b.rating >= 4.85) {
    return (text: 'Available now', bg: const Color(0xE6027A48), icon: Icons.bolt);
  }
  final mins = b.hasQueue ? (10 + ((b.name.length % 4) * 5)) : 15;
  return (text: '~$mins min wait', bg: const Color(0xCC101828), icon: Icons.schedule);
}

/// Grab-style image-forward business card: full-width photo header with the
/// favorite heart + status chip overlaid, then name, a metadata line
/// (rating · category · wait), address, and the Join/Reserve actions.
class BusinessCard extends StatelessWidget {
  final Business business;
  /// Compact variant for horizontal rails (fixed width, no action buttons).
  final bool compact;
  const BusinessCard({super.key, required this.business, this.compact = false});

  void _open(BuildContext context) {
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => BusinessScreen(business: business)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final b = business;
    final radius = BorderRadius.circular(16);
    return PressableScale(
      onTap: () => _open(context),
      child: Container(
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(
          color: LFColors.surface(context),
          borderRadius: radius,
          border: Border.all(color: LFColors.line(context)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _CardImage(business: b),
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    b.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w800,
                      color: LFColors.text(context),
                    ),
                  ),
                  const SizedBox(height: 5),
                  _MetaLine(business: b),
                  if ((b.address ?? '').trim().isNotEmpty) ...[
                    const SizedBox(height: 5),
                    Row(
                      children: [
                        Icon(Icons.location_on_outlined,
                            size: 14, color: LFColors.subtle(context)),
                        const SizedBox(width: 3),
                        Expanded(
                          child: Text(
                            b.address!,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 12,
                              color: LFColors.subtle(context),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                  if (!compact) ...[
                    const SizedBox(height: 14),
                    _Actions(business: b),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The image header with heart + status overlays. Shared by full + compact.
class _CardImage extends StatelessWidget {
  final Business business;
  const _CardImage({required this.business});

  @override
  Widget build(BuildContext context) {
    final b = business;
    final chip = _statusChip(b);
    final placeholder = Container(
      color: LFColors.violetSoft,
      alignment: Alignment.center,
      child: Icon(categoryIcon(b.category), color: LFColors.teal, size: 40),
    );
    return AspectRatio(
      aspectRatio: 16 / 9,
      child: Stack(
        fit: StackFit.expand,
        children: [
          Hero(
            tag: 'biz-image-${b.id}',
            child: b.imageUrl == null
                ? placeholder
                : Image.network(
                    b.imageUrl!,
                    fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) => placeholder,
                    loadingBuilder: (c, child, p) =>
                        p == null ? child : placeholder,
                  ),
          ),
          // Status/offer chip, bottom-left.
          Positioned(
            left: 10,
            bottom: 10,
            child: OverlayChip(text: chip.text, bg: chip.bg, icon: chip.icon),
          ),
          // Favorite heart on a translucent circle, top-right.
          Positioned(
            top: 8,
            right: 8,
            child: Container(
              decoration: const BoxDecoration(
                color: Color(0xE6FFFFFF),
                shape: BoxShape.circle,
              ),
              padding: const EdgeInsets.all(5),
              child: FavoriteButton(businessId: b.id, size: 20),
            ),
          ),
        ],
      ),
    );
  }
}

/// Rating · category · wait metadata line (Grab's one-line summary).
class _MetaLine extends StatelessWidget {
  final Business business;
  const _MetaLine({required this.business});

  @override
  Widget build(BuildContext context) {
    final b = business;
    final dotStyle = TextStyle(color: LFColors.subtle(context), fontSize: 13);
    return Row(
      children: [
        const Icon(Icons.star_rounded, color: LFColors.amber, size: 17),
        const SizedBox(width: 2),
        Text(
          b.rating.toStringAsFixed(1),
          style: TextStyle(
            fontWeight: FontWeight.w700,
            fontSize: 13,
            color: LFColors.text(context),
          ),
        ),
        Text('  ·  ', style: dotStyle),
        Flexible(
          child: Text(
            b.category,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: dotStyle,
          ),
        ),
      ],
    );
  }
}

/// Join / Reserve action row (full card only).
class _Actions extends StatelessWidget {
  final Business business;
  const _Actions({required this.business});

  @override
  Widget build(BuildContext context) {
    final b = business;
    return Row(
      children: [
        if (b.hasQueue)
          Expanded(
            child: FilledButton(
              onPressed: b.isOpen ? () => joinQueueFlow(context, b) : null,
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
              onPressed: b.isOpen ? () => openBookingFlow(context, b) : null,
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(44),
              ),
              child: Text(b.isOpen ? 'Reserve' : 'Closed'),
            ),
          ),
      ],
    );
  }
}
