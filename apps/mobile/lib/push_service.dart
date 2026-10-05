import 'api_client.dart';

/// Push notifications (FCM) are Android/iOS only.
///
/// By default the Firebase packages are disabled in pubspec.yaml so the
/// Windows/desktop target builds for UI testing. This class is therefore a
/// safe no-op. To enable real push for an Android/iOS build:
///   1. Uncomment firebase_core + firebase_messaging in pubspec.yaml
///   2. Replace the body of initApp()/registerForCustomer() with the FCM calls
///      shown in docs/SETUP_AI_FCM.md (or restore push_service_fcm.dart).
/// The backend already accepts tokens at POST /me/fcm-token and sends pushes.
class PushService {
  static Future<void> initApp() async {
    // no-op (desktop / Firebase disabled)
  }

  static Future<void> registerForCustomer(ApiClient api) async {
    // no-op (desktop / Firebase disabled)
    // When FCM is enabled, this fetches the device token and POSTs it to
    // /me/fcm-token so the server can push to this device.
    api.toString(); // keep the param referenced; avoids an unused-param lint
  }
}
