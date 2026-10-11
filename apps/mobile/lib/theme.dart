import 'package:flutter/material.dart';

/// LineFree brand palette (matches the mobile mockups and the web dashboard
/// accent family: teal primary, dark navy text, light-gray surfaces).
class LFColors {
  // Brand palette from the LineFree logo: a blue → violet gradient. Violet is
  // the primary action color (matches the web dashboard accent), blue is the
  // secondary/gradient partner.
  //
  // NOTE: the `teal`/`tealDark` names are kept for backward-compat so every
  // existing reference re-themes at once — they now hold the violet brand.
  static const violet = Color(0xFF6D4AFF); // primary (logo violet)
  static const violetDark = Color(0xFF5A33F0);
  static const blue = Color(0xFF2E90FA); // secondary (logo blue)
  static const teal = violet; // alias: existing usages become violet
  static const tealDark = violetDark;

  /// Logo gradient (blue → violet), left-to-right.
  static const brandGradient = LinearGradient(
    begin: Alignment.bottomLeft,
    end: Alignment.topRight,
    colors: [blue, violet],
  );

  static const ink = Color(0xFF101828); // headings / primary text
  static const slate = Color(0xFF667085); // secondary text
  static const bg = Color(0xFFF6F7F9); // scaffold background
  static const card = Colors.white;
  static const border = Color(0xFFE4E7EC);
  static const danger = Color(0xFFD92D20);
  static const success = Color(0xFF12B76A);
  static const amber = Color(0xFFF79009);
  static const blueChip = Color(0xFFEFF4FF);
  // Pale violet tint for avatars, placeholders, and the nav indicator.
  static const violetSoft = Color(0xFFEDE9FE);

  // Dark-theme surface equivalents.
  static const inkDark = Color(0xFF0B0F17); // scaffold background (dark)
  static const cardDark = Color(0xFF141A24); // cards / bars (dark)
  static const borderDark = Color(0xFF273040);
  static const textDark = Color(0xFFE5E7EB); // primary text (dark)
  static const slateDark = Color(0xFF93A0B4); // secondary text (dark)

  // Theme-aware resolvers: pass the BuildContext and get the right color for
  // the active brightness. Used by shared widgets so surfaces flip in dark.
  static bool _dark(BuildContext c) =>
      Theme.of(c).brightness == Brightness.dark;
  static Color surface(BuildContext c) => _dark(c) ? cardDark : card;
  static Color background(BuildContext c) => _dark(c) ? inkDark : bg;
  static Color text(BuildContext c) => _dark(c) ? textDark : ink;
  static Color subtle(BuildContext c) => _dark(c) ? slateDark : slate;
  static Color line(BuildContext c) => _dark(c) ? borderDark : border;
}

/// Builds the app ThemeData. `dyslexiaFont` swaps in a more readable,
/// wider-tracking type treatment; `textScale` is applied at the MaterialApp
/// level (see main.dart) via MediaQuery, not here.
ThemeData buildLineFreeTheme({
  bool dyslexiaFont = false,
  Brightness brightness = Brightness.light,
}) {
  final isDark = brightness == Brightness.dark;
  final scaffoldBg = isDark ? LFColors.inkDark : LFColors.bg;
  final surface = isDark ? LFColors.cardDark : LFColors.card;
  final textColor = isDark ? LFColors.textDark : LFColors.ink;
  final borderColor = isDark ? LFColors.borderDark : LFColors.border;

  final base = ThemeData(
    useMaterial3: true,
    brightness: brightness,
    scaffoldBackgroundColor: scaffoldBg,
    colorScheme: ColorScheme.fromSeed(
      seedColor: LFColors.teal,
      primary: LFColors.teal,
      brightness: brightness,
      surface: surface,
    ),
  );

  // The "dyslexia-friendly" mode: a legible sans with extra letter spacing and
  // slightly taller lines. (OpenDyslexic isn't bundled; we approximate with
  // spacing + weight tweaks that measurably help readability.)
  final textTheme = dyslexiaFont
      ? base.textTheme.apply(
          fontFamilyFallback: const ['Comic Sans MS', 'Verdana', 'Arial'],
          bodyColor: textColor,
          displayColor: textColor,
        )
      : base.textTheme.apply(bodyColor: textColor, displayColor: textColor);

  return base.copyWith(
    textTheme: dyslexiaFont ? _spaced(textTheme) : textTheme,
    appBarTheme: AppBarTheme(
      backgroundColor: scaffoldBg,
      foregroundColor: textColor,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
    ),
    cardTheme: CardThemeData(
      color: surface,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: borderColor),
      ),
      margin: EdgeInsets.zero,
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: LFColors.teal,
        foregroundColor: Colors.white,
        minimumSize: const Size.fromHeight(50),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
        ),
        textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: LFColors.teal,
        minimumSize: const Size.fromHeight(50),
        side: const BorderSide(color: LFColors.teal),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
        ),
        textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(color: borderColor),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(color: borderColor),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: LFColors.teal, width: 1.5),
      ),
    ),
  );
}

TextTheme _spaced(TextTheme t) {
  TextStyle? s(TextStyle? x) =>
      x?.copyWith(letterSpacing: 0.6, height: 1.5);
  return t.copyWith(
    bodyLarge: s(t.bodyLarge),
    bodyMedium: s(t.bodyMedium),
    bodySmall: s(t.bodySmall),
    titleLarge: s(t.titleLarge),
    titleMedium: s(t.titleMedium),
    labelLarge: s(t.labelLarge),
  );
}
