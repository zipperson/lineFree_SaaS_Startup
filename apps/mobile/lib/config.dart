/// App configuration. The API base URL is baked in at BUILD time via a Dart
/// define — there is no runtime switch, so "demo app" and "prod app" are two
/// separate builds.
///
/// Build/run commands:
///   # local dev (Android emulator -> host machine):
///   flutter run --dart-define=API_URL=http://10.0.2.2:3001
///
///   # DEMO build (points at the demo Railway API):
///   flutter build apk --release \
///     --dart-define=API_URL=https://<demo-api-domain>.up.railway.app
///
///   # PROD build (points at the prod Railway API):
///   flutter build apk --release \
///     --dart-define=API_URL=https://<prod-api-domain>.up.railway.app
///   # (use `appbundle` instead of `apk` for the Play Store)
///
/// The default below is the DEMO API, so a plain `flutter run`/build is safe
/// for development and demos. A PROD build MUST pass --dart-define=API_URL;
/// never rely on the default for prod.
class AppConfig {
  static const String apiUrl = String.fromEnvironment(
    'API_URL',
    // Demo Railway API. NOT prod — prod builds must override via --dart-define.
    defaultValue: 'https://linefreesaasstartup-production-9fad.up.railway.app',
  );
}
