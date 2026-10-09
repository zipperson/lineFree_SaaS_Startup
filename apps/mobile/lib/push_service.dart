import 'dart:io' show Platform;

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

import 'api_client.dart';

/// Push notifications (FCM) — Android/iOS only.
///
/// Firebase is intentionally guarded to mobile platforms so the desktop
/// targets stay buildable for UI work. On Android the configuration is read
/// from android/app/google-services.json, so no generated firebase_options
/// file is required. The backend accepts tokens at POST /me/fcm-token and
/// sends pushes via Firebase Admin (see docs/SETUP_AI_FCM.md).

/// Background/terminated-state message handler. Must be a top-level function.
@pragma('vm:entry-point')
Future<void> _firebaseBackgroundHandler(RemoteMessage message) async {
  // Firebase must be initialised in the background isolate too.
  await Firebase.initializeApp();
  debugPrint('[Push] background message: ${message.messageId}');
}

class PushService {
  static bool get _supported {
    if (kIsWeb) return false;
    try {
      return Platform.isAndroid || Platform.isIOS;
    } catch (_) {
      return false;
    }
  }

  static bool _initialised = false;

  /// Initialise Firebase + register the background handler. Called once from
  /// main(). No-ops on unsupported platforms (desktop/web).
  static Future<void> initApp() async {
    if (!_supported) return;
    try {
      await Firebase.initializeApp();
      FirebaseMessaging.onBackgroundMessage(_firebaseBackgroundHandler);
      _initialised = true;
      debugPrint('[Push] Firebase initialised');
    } catch (e) {
      debugPrint('[Push] Firebase init failed: $e');
    }
  }

  /// Request permission, fetch the device token and register it with the
  /// backend. Also wires up token refresh + foreground message logging.
  /// Safe to call multiple times (e.g. on login and on session restore).
  static Future<void> registerForCustomer(ApiClient api) async {
    if (!_supported || !_initialised) return;
    try {
      final messaging = FirebaseMessaging.instance;

      await messaging.requestPermission();

      final token = await messaging.getToken();
      if (token != null) {
        await _sendToken(api, token);
      }

      // Push a fresh token to the backend whenever FCM rotates it.
      messaging.onTokenRefresh.listen((t) {
        _sendToken(api, t);
      });

      // Foreground messages: FCM does not show a system notification while the
      // app is in the foreground, so just log for now. (A local-notification
      // plugin could surface these in-app later.)
      FirebaseMessaging.onMessage.listen((RemoteMessage message) {
        final n = message.notification;
        debugPrint('[Push] foreground: ${n?.title} - ${n?.body}');
      });
    } catch (e) {
      debugPrint('[Push] registerForCustomer failed: $e');
    }
  }

  static Future<void> _sendToken(ApiClient api, String token) async {
    try {
      await api.post('/me/fcm-token', {'token': token});
      debugPrint('[Push] token registered with backend');
    } catch (e) {
      // A failed token registration should never break login/session restore.
      debugPrint('[Push] token registration failed: $e');
    }
  }
}
