import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'api_client.dart';
import 'auth_service.dart';
import 'settings_service.dart';
import 'action_guard.dart';
import 'favorites_service.dart';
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
        ChangeNotifierProvider<FavoritesService>.value(
          value: FavoritesService(api),
        ),
        Provider<ActionGuard>.value(value: ActionGuard()),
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
class _Root extends StatefulWidget {
  const _Root();

  @override
  State<_Root> createState() => _RootState();
}

class _RootState extends State<_Root> {
  bool _favoritesLoadedFor = false;

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthService>();
    if (auth.loading) {
      return const Scaffold(
        body: Center(child: CircularProgressIndicator()),
      );
    }
    if (auth.isLoggedIn) {
      // Load favorites once per signed-in session.
      if (!_favoritesLoadedFor) {
        _favoritesLoadedFor = true;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) context.read<FavoritesService>().load();
        });
      }
      return const MainShell();
    }
    // Reset so favorites reload on the next sign-in.
    if (_favoritesLoadedFor) {
      _favoritesLoadedFor = false;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) context.read<FavoritesService>().clear();
      });
    }
    return const WelcomeScreen();
  }
}
