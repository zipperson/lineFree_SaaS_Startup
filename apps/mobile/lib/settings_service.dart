import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// App-wide accessibility & display preferences, persisted locally.
/// Applied in main.dart (theme + text scaling).
class SettingsService extends ChangeNotifier {
  static const _dyslexiaKey = 'lf_dyslexia_font';
  static const _textScaleKey = 'lf_text_scale';
  static const _highContrastKey = 'lf_high_contrast';
  static const _themeModeKey = 'lf_theme_mode';

  bool _dyslexiaFont = false;
  double _textScale = 1.0;
  bool _highContrast = false;
  ThemeMode _themeMode = ThemeMode.light;

  bool get dyslexiaFont => _dyslexiaFont;
  double get textScale => _textScale;
  bool get highContrast => _highContrast;
  ThemeMode get themeMode => _themeMode;
  bool get isDark => _themeMode == ThemeMode.dark;

  Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    _dyslexiaFont = prefs.getBool(_dyslexiaKey) ?? false;
    _textScale = prefs.getDouble(_textScaleKey) ?? 1.0;
    _highContrast = prefs.getBool(_highContrastKey) ?? false;
    _themeMode = _parseMode(prefs.getString(_themeModeKey));
    notifyListeners();
  }

  static ThemeMode _parseMode(String? s) {
    switch (s) {
      case 'dark':
        return ThemeMode.dark;
      case 'system':
        return ThemeMode.system;
      default:
        return ThemeMode.light;
    }
  }

  Future<void> setThemeMode(ThemeMode mode) async {
    _themeMode = mode;
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_themeModeKey, mode.name);
  }

  Future<void> setDarkMode(bool value) =>
      setThemeMode(value ? ThemeMode.dark : ThemeMode.light);

  Future<void> setDyslexiaFont(bool value) async {
    _dyslexiaFont = value;
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_dyslexiaKey, value);
  }

  Future<void> setTextScale(double value) async {
    _textScale = value.clamp(0.8, 1.6);
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setDouble(_textScaleKey, _textScale);
  }

  Future<void> setHighContrast(bool value) async {
    _highContrast = value;
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_highContrastKey, value);
  }
}
