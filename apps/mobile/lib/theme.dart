import 'package:flutter/material.dart';

/// LineFree brand palette (matches the mobile mockups and the web dashboard
/// accent family: teal primary, dark navy text, light-gray surfaces).
class LFColors {
  static const teal = Color(0xFF0E9F8E); // primary action color
  static const tealDark = Color(0xFF0B8176);
  static const ink = Color(0xFF101828); // headings / primary text
  static const slate = Color(0xFF667085); // secondary text
  static const bg = Color(0xFFF6F7F9); // scaffold background
  static const card = Colors.white;
  static const border = Color(0xFFE4E7EC);
  static const danger = Color(0xFFD92D20);
  static const success = Color(0xFF12B76A);
  static const amber = Color(0xFFF79009);
  static const blueChip = Color(0xFFEFF4FF);
}

/// Builds the app ThemeData. `dyslexiaFont` swaps in a more readable,
/// wider-tracking type treatment; `textScale` is applied at the MaterialApp
/// level (see main.dart) via MediaQuery, not here.
ThemeData buildLineFreeTheme({bool dyslexiaFont = false}) {
  final base = ThemeData(
    useMaterial3: true,
    scaffoldBackgroundColor: LFColors.bg,
    colorScheme: ColorScheme.fromSeed(
      seedColor: LFColors.teal,
      primary: LFColors.teal,
    ),
  );

  // The "dyslexia-friendly" mode: a legible sans with extra letter spacing and
  // slightly taller lines. (OpenDyslexic isn't bundled; we approximate with
  // spacing + weight tweaks that measurably help readability.)
  final textTheme = dyslexiaFont
      ? base.textTheme.apply(
          fontFamilyFallback: const ['Comic Sans MS', 'Verdana', 'Arial'],
          bodyColor: LFColors.ink,
          displayColor: LFColors.ink,
        )
      : base.textTheme.apply(bodyColor: LFColors.ink, displayColor: LFColors.ink);

  return base.copyWith(
    textTheme: dyslexiaFont ? _spaced(textTheme) : textTheme,
    appBarTheme: const AppBarTheme(
      backgroundColor: LFColors.bg,
      foregroundColor: LFColors.ink,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
    ),
    cardTheme: CardThemeData(
      color: LFColors.card,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: const BorderSide(color: LFColors.border),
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
      fillColor: Colors.white,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: LFColors.border),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: LFColors.border),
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
