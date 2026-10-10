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

/// Category selector chip row value.
class CategoryChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;
  const CategoryChip({
    super.key,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      selected: selected,
      label: label,
      child: GestureDetector(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 9),
          decoration: BoxDecoration(
            color: selected ? LFColors.teal : LFColors.surface(context),
            borderRadius: BorderRadius.circular(999),
            border: Border.all(
              color: selected ? LFColors.teal : LFColors.line(context),
            ),
          ),
          child: Text(
            label,
            style: TextStyle(
              color: selected ? Colors.white : LFColors.subtle(context),
              fontWeight: FontWeight.w600,
              fontSize: 14,
            ),
          ),
        ),
      ),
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
