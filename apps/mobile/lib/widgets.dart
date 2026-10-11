import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'api_client.dart';
import 'favorites_service.dart';
import 'theme.dart';

/// A heart toggle that favorites/unfavorites a business. Reflects and updates
/// the shared FavoritesService.
class FavoriteButton extends StatelessWidget {
  final String businessId;
  final double size;
  const FavoriteButton({super.key, required this.businessId, this.size = 22});

  @override
  Widget build(BuildContext context) {
    final favorites = context.watch<FavoritesService>();
    final isFav = favorites.isFavorite(businessId);
    return IconButton(
      visualDensity: VisualDensity.compact,
      padding: EdgeInsets.zero,
      constraints: const BoxConstraints(),
      tooltip: isFav ? 'Remove from favorites' : 'Add to favorites',
      iconSize: size,
      icon: Icon(
        isFav ? Icons.favorite_rounded : Icons.favorite_border_rounded,
        color: isFav ? LFColors.danger : LFColors.slate,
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

/// Rounded card used throughout the app.
class LFCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  final Color? borderColor;
  const LFCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.onTap,
    this.borderColor,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: LFColors.surface(context),
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Container(
          padding: padding,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: borderColor ?? LFColors.line(context)),
          ),
          child: child,
        ),
      ),
    );
  }
}

/// Small star + numeric rating.
class RatingBadge extends StatelessWidget {
  final double rating;
  const RatingBadge({super.key, required this.rating});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Rating ${rating.toStringAsFixed(1)} out of 5',
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.star_rounded, color: LFColors.amber, size: 18),
          const SizedBox(width: 2),
          Text(
            rating.toStringAsFixed(1),
            style: TextStyle(
              fontWeight: FontWeight.w700,
              color: LFColors.text(context),
            ),
          ),
        ],
      ),
    );
  }
}

/// Colored status/info pill (e.g. "~15 min wait", "Available now").
class InfoPill extends StatelessWidget {
  final String text;
  final Color bg;
  final Color fg;
  const InfoPill({
    super.key,
    required this.text,
    this.bg = LFColors.blueChip,
    this.fg = const Color(0xFF3538CD),
  });

  factory InfoPill.wait(String text) =>
      InfoPill(text: text, bg: LFColors.blueChip, fg: const Color(0xFF3538CD));

  factory InfoPill.available([String text = 'Available now']) => InfoPill(
        text: text,
        bg: const Color(0xFFECFDF3),
        fg: const Color(0xFF027A48),
      );

  factory InfoPill.closed([String text = 'Closed']) => InfoPill(
        text: text,
        bg: const Color(0xFFFEF3F2),
        fg: const Color(0xFFB42318),
      );

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(999),
      ),
      // On narrow cards the pill shouldn't force the row to resize; it keeps
      // its height and truncates the label with an ellipsis instead.
      child: Text(
        text,
        maxLines: 1,
        softWrap: false,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(color: fg, fontSize: 12, fontWeight: FontWeight.w600),
      ),
    );
  }
}

/// Wraps a tappable child so it springs down on press and settles back on
/// release — the "respond on pointer-down, 1:1, interruptible" feel. Honors
/// the OS reduce-motion setting (then it's a plain tap with no scale).
class PressableScale extends StatefulWidget {
  final Widget child;
  final VoidCallback? onTap;
  final double pressedScale;
  final BorderRadius? borderRadius;
  const PressableScale({
    super.key,
    required this.child,
    this.onTap,
    this.pressedScale = 0.97,
    this.borderRadius,
  });

  @override
  State<PressableScale> createState() => _PressableScaleState();
}

class _PressableScaleState extends State<PressableScale> {
  bool _down = false;

  void _set(bool v) {
    if (_down != v) setState(() => _down = v);
  }

  @override
  Widget build(BuildContext context) {
    final reduceMotion = MediaQuery.maybeOf(context)?.disableAnimations ?? false;
    final target = _down && !reduceMotion ? widget.pressedScale : 1.0;
    return GestureDetector(
      onTap: widget.onTap,
      onTapDown: widget.onTap == null ? null : (_) => _set(true),
      onTapUp: widget.onTap == null ? null : (_) => _set(false),
      onTapCancel: widget.onTap == null ? null : () => _set(false),
      behavior: HitTestBehavior.opaque,
      child: AnimatedScale(
        scale: target,
        duration: const Duration(milliseconds: 110),
        curve: Curves.easeOut,
        child: widget.child,
      ),
    );
  }
}

/// Category / filter selector chip. Grab-style rounded pill with an optional
/// leading icon; selected state fills with the brand teal.
class CategoryChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;
  final IconData? icon;
  const CategoryChip({
    super.key,
    required this.label,
    required this.selected,
    required this.onTap,
    this.icon,
  });

  @override
  Widget build(BuildContext context) {
    final fg = selected ? Colors.white : LFColors.subtle(context);
    return Semantics(
      button: true,
      selected: selected,
      label: label,
      child: PressableScale(
        onTap: onTap,
        pressedScale: 0.94,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 9),
          decoration: BoxDecoration(
            color: selected ? LFColors.teal : LFColors.surface(context),
            borderRadius: BorderRadius.circular(999),
            border: Border.all(
              color: selected ? LFColors.teal : LFColors.line(context),
            ),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (icon != null) ...[
                Icon(icon, size: 16, color: fg),
                const SizedBox(width: 6),
              ],
              Text(
                label,
                style: TextStyle(
                  color: fg,
                  fontWeight: FontWeight.w600,
                  fontSize: 14,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// A small pill overlaid on a card image (status or offer), e.g. "Open now",
/// "~15 min", "Closed". Has a solid translucent-dark or colored background so
/// it stays legible over any photo.
class OverlayChip extends StatelessWidget {
  final String text;
  final Color bg;
  final Color fg;
  final IconData? icon;
  const OverlayChip({
    super.key,
    required this.text,
    required this.bg,
    this.fg = Colors.white,
    this.icon,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.symmetric(
        horizontal: icon != null ? 8 : 10,
        vertical: 5,
      ),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 13, color: fg),
            const SizedBox(width: 4),
          ],
          Text(
            text,
            style: TextStyle(
              color: fg,
              fontSize: 12,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}

/// A one-shot fade + slide-up entrance, staggered by [index]. No-ops under
/// reduce-motion so it stays accessible. Shared across tabs for a consistent
/// "content arrives" feel.
class Entrance extends StatelessWidget {
  final int index;
  final Widget child;
  const Entrance({super.key, required this.index, required this.child});

  @override
  Widget build(BuildContext context) {
    final reduceMotion =
        MediaQuery.maybeOf(context)?.disableAnimations ?? false;
    if (reduceMotion) return child;
    // Cap the stagger so late items don't wait too long.
    final delayMs = index.clamp(0, 8) * 45;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: Duration(milliseconds: 360 + delayMs),
      curve: Curves.easeOutCubic,
      builder: (context, t, child) => Opacity(
        opacity: t.clamp(0.0, 1.0),
        child: Transform.translate(
          offset: Offset(0, (1 - t) * 14),
          child: child,
        ),
      ),
      child: child,
    );
  }
}

/// Section title ("Nearby Businesses").
class SectionTitle extends StatelessWidget {
  final String text;
  const SectionTitle(this.text, {super.key});
  @override
  Widget build(BuildContext context) {
    return Text(
      text,
      style: TextStyle(
        fontSize: 18,
        fontWeight: FontWeight.w800,
        color: LFColors.text(context),
      ),
    );
  }
}

/// A category -> icon mapping for list thumbnails when no image is present.
IconData categoryIcon(String category) {
  switch (category.toLowerCase()) {
    case 'restaurants':
      return Icons.restaurant_rounded;
    case 'salons':
      return Icons.content_cut_rounded;
    case 'clinics':
      return Icons.local_hospital_rounded;
    case 'sports':
      return Icons.sports_tennis_rounded;
    case 'commute':
      return Icons.directions_bus_rounded;
    default:
      return Icons.storefront_rounded;
  }
}
