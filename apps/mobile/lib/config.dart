/// App configuration. The API base URL can be overridden at build/run time:
///   flutter run --dart-define=API_URL=http://10.0.2.2:3001
///
/// Defaults to the deployed Railway API so the demo build works out of the box.
/// Note: on an Android emulator, localhost of the host machine is 10.0.2.2.
class AppConfig {
  static const String apiUrl = String.fromEnvironment(
    'API_URL',
    defaultValue: 'https://linefreesaasstartup-production.up.railway.app',
  );
}
