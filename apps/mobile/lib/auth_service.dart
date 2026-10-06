import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'api_client.dart';
import 'models.dart';
import 'push_service.dart';

class AuthService extends ChangeNotifier {
  static const _tokenKey = 'lf_token';

  final ApiClient api;
  CustomerAccount? _customer;
  bool _loading = true;

  AuthService(this.api);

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
    if (token != null && prefs != null) {
      api.setToken(token);
      try {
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

  Future<void> requestOtp(String phone) async {
    await api.post('/auth/customer/request-otp', {'phone': phone});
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
    api.setToken(token);
    // Persisting the session is best-effort: if the platform's storage is
    // unavailable (e.g. a desktop plugin not registered) we still complete the
    // sign-in for this run instead of failing the whole login.
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_tokenKey, token);
    } catch (e) {
      debugPrint('[Auth] verifyOtp: could not persist token: $e');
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
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_tokenKey);
    } catch (e) {
      debugPrint('[Auth] logout: could not clear storage: $e');
    }
    api.setToken(null);
    _customer = null;
    notifyListeners();
  }

  Future<void> _clear(SharedPreferences prefs) async {
    await prefs.remove(_tokenKey);
    api.setToken(null);
    _customer = null;
  }
}
