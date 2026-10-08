import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'api_client.dart';
import 'models.dart';
import 'push_service.dart';

class AuthService extends ChangeNotifier {
  static const _tokenKey = 'lf_token';
  static const _refreshKey = 'lf_refresh';

  final ApiClient api;
  CustomerAccount? _customer;
  bool _loading = true;

  AuthService(this.api) {
    // Persist tokens whenever the client rotates them on a 401 refresh.
    api.onTokensRefreshed = (access, refresh) {
      _persistTokens(access, refresh);
    };
  }

  Future<void> _persistTokens(String access, String refresh) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_tokenKey, access);
      await prefs.setString(_refreshKey, refresh);
    } catch (e) {
      debugPrint('[Auth] could not persist tokens: $e');
    }
  }

  CustomerAccount? get customer => _customer;
  bool get loading => _loading;
  bool get isLoggedIn => _customer != null;

  /// Restore a persisted session on app start.
  Future<void> restore() async {
    SharedPreferences? prefs;
    try {
      prefs = await SharedPreferences.getInstance();
    } catch (e) {
      // Storage unavailable (e.g. desktop plugin not registered): start fresh.
      debugPrint('[Auth] restore: storage unavailable: $e');
    }
    final token = prefs?.getString(_tokenKey);
    final refresh = prefs?.getString(_refreshKey);
    if (token != null && prefs != null) {
      api.setToken(token);
      api.setRefreshToken(refresh);
      try {
        // /auth/me will transparently refresh the access token if it expired
        // (the client retries on 401 using the stored refresh token).
        final me = await api.get('/auth/me');
        if (me is Map && me['type'] == 'customer') {
          _customer = CustomerAccount(
            id: me['sub'] as String,
            phone: (me['phone'] ?? '') as String,
          );
          // Re-register the push token for the restored session.
          PushService.registerForCustomer(api);
        } else {
          await _clear(prefs);
        }
      } catch (_) {
        await _clear(prefs);
      }
    }
    _loading = false;
    notifyListeners();
  }

  /// Request an OTP. Returns the dev code when the server is running in dev
  /// (delivery is mocked, so this lets the demo proceed without SMS); null in
  /// production where the code is only delivered out-of-band.
  Future<String?> requestOtp(String phone) async {
    final res = await api.post('/auth/customer/request-otp', {'phone': phone});
    if (res is Map && res['devCode'] is String) {
      return res['devCode'] as String;
    }
    return null;
  }

  Future<void> verifyOtp(String phone, String code, {String? name}) async {
    debugPrint('[Auth] verifyOtp: posting…');
    final res = await api.post('/auth/customer/verify-otp', {
      'phone': phone,
      'code': code,
      if (name != null && name.isNotEmpty) 'name': name,
    });
    debugPrint('[Auth] verifyOtp: response ok, parsing…');
    final token = res['accessToken'] as String;
    final refresh = res['refreshToken'] as String?;
    api.setToken(token);
    api.setRefreshToken(refresh);
    // Persisting the session is best-effort: if the platform's storage is
    // unavailable (e.g. a desktop plugin not registered) we still complete the
    // sign-in for this run instead of failing the whole login.
    if (refresh != null) {
      await _persistTokens(token, refresh);
    }
    _customer = CustomerAccount.fromJson(
      (res['account'] as Map).cast<String, dynamic>(),
    );
    debugPrint('[Auth] verifyOtp: signed in as ${_customer?.phone}');
    // Register this device for push once we're authenticated.
    PushService.registerForCustomer(api);
    notifyListeners();
  }

  Future<void> logout() async {
    // Best-effort server-side revocation of the refresh token.
    final rt = api.refreshToken;
    if (rt != null) {
      try {
        await api.post('/auth/logout', {'refreshToken': rt});
      } catch (_) {
        /* ignore network errors on logout */
      }
    }
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_tokenKey);
      await prefs.remove(_refreshKey);
    } catch (e) {
      debugPrint('[Auth] logout: could not clear storage: $e');
    }
    api.setToken(null);
    api.setRefreshToken(null);
    _customer = null;
    notifyListeners();
  }

  Future<void> _clear(SharedPreferences prefs) async {
    await prefs.remove(_tokenKey);
    await prefs.remove(_refreshKey);
    api.setToken(null);
    api.setRefreshToken(null);
    _customer = null;
  }
}
