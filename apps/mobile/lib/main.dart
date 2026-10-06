import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'api_client.dart';
import 'auth_service.dart';
import 'settings_service.dart';
import 'push_service.dart';
import 'theme.dart';
import 'screens/welcome_screen.dart';
import 'screens/main_shell.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await PushService.initApp(); // safe no-op until Firebase is configured
  final api = ApiClient();
  final auth = AuthService(api)..restore();
  final settings = SettingsService()..load();
  runApp(
    MultiProvider(
      providers: [
        Provider<ApiClient>.value(value: api),
        ChangeNotifierProvider<AuthService>.value(value: auth),
        ChangeNotifierProvider<SettingsService>.value(value: settings),
      ],
      child: const LineFreeApp(),
    ),
  );
}

class LineFreeApp extends StatelessWidget {
  const LineFreeApp({super.key});

  @override
  Widget build(BuildContext context) {
    final settings = context.watch<SettingsService>();
    return MaterialApp(
      title: 'LineFree',
      debugShowCheckedModeBanner: false,
      theme: buildLineFreeTheme(
        dyslexiaFont: settings.dyslexiaFont,
        brightness: Brightness.light,
      ),
      darkTheme: buildLineFreeTheme(
        dyslexiaFont: settings.dyslexiaFont,
        brightness: Brightness.dark,
      ),
      themeMode: settings.themeMode,
      builder: (context, child) {
        // Apply the user's accessibility text scale app-wide.
        final mq = MediaQuery.of(context);
        return MediaQuery(
          data: mq.copyWith(
            textScaler: TextScaler.linear(settings.textScale),
          ),
          child: child!,
        );
      },
      home: const _Root(),
    );
  }
}

/// Swaps between the welcome/auth flow and the signed-in shell.
class _Root extends StatelessWidget {
  const _Root();

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthService>();
    if (auth.loading) {
      return const Scaffold(
        body: Center(child: CircularProgressIndicator()),
      );
    }
    return auth.isLoggedIn ? const MainShell() : const WelcomeScreen();
  }
}
