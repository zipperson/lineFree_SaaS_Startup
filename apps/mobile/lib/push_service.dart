import 'package:flutter/foundation.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'api_client.dart';

/// Handles Firebase Cloud Messaging on the device:
///  • initializes Firebase,
///  • asks for notification permission,
///  • fetches the FCM token and registers it with our API (POST /me/fcm-token),
///  • refreshes the token if it rotates.
///
/// This is intentionally fault-tolerant: if Firebase has not been configured
/// yet (no firebase_options.dart / native config), every call becomes a safe
/// no-op and logs a warning, so the rest of the app keeps working.
class PushService {
  static bool _initialized = false;

  /// Call once at app startup (before runApp or right after).
  static Future<void> initApp() async {
    if (_initialized) return;
    try {
      await Firebase.initializeApp();
      _initialized = true;
    } catch (e) {
      // No native Firebase config present — push simply stays disabled.
      debugPrint('PushService: Firebase not configured, push disabled ($e)');
    }
  }

  /// Call after the customer logs in (we have a bearer token on [api]).
  /// Registers this device's FCM token with the backend.
  static Future<void> registerForCustomer(ApiClient api) async {
    if (!_initialized) return;
    try {
      final messaging = FirebaseMessaging.instance;
      await messaging.requestPermission();

      final token = await messaging.getToken();
      if (token != null) {
        await _send(api, token);
      }

      // Keep the backend in sync if the token rotates.
      messaging.onTokenRefresh.listen((t) => _send(api, t));
    } catch (e) {
      debugPrint('PushService.registerForCustomer failed: $e');
    }
  }

  static Future<void> _send(ApiClient api, String token) async {
    try {
      await api.post('/me/fcm-token', {'token': token});
    } catch (e) {
      debugPrint('PushService: failed to register token: $e');
    }
  }
}
