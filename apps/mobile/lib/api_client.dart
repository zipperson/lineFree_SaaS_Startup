import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'config.dart';

class ApiException implements Exception {
  final int status;
  final String message;
  ApiException(this.status, this.message);
  @override
  String toString() => message;
}

/// Thin HTTP client for the LineFree API. Holds the bearer + refresh tokens in
/// memory; persistence is handled by AuthService via SharedPreferences.
class ApiClient {
  String? _token;
  String? _refreshToken;

  void setToken(String? token) => _token = token;
  String? get token => _token;

  void setRefreshToken(String? token) => _refreshToken = token;
  String? get refreshToken => _refreshToken;

  /// Called after a successful token refresh so AuthService can persist the
  /// new pair. (access, refresh)
  void Function(String access, String refresh)? onTokensRefreshed;

  // De-dupe concurrent refreshes.
  Future<bool>? _refreshing;

  /// Try to exchange the stored refresh token for a new pair. Returns true on
  /// success. Safe to call concurrently.
  Future<bool> _tryRefresh() {
    final existing = _refreshing;
    if (existing != null) return existing;
    final rt = _refreshToken;
    if (rt == null) return Future.value(false);

    final fut = () async {
      try {
        final res = await http
            .post(
              _uri('/auth/refresh'),
              headers: {'Content-Type': 'application/json'},
              body: jsonEncode({'refreshToken': rt}),
            )
            .timeout(_timeout);
        if (res.statusCode < 200 || res.statusCode >= 300) return false;
        final body = jsonDecode(res.body) as Map<String, dynamic>;
        final access = body['accessToken'] as String?;
        final refresh = body['refreshToken'] as String?;
        if (access == null || refresh == null) return false;
        _token = access;
        _refreshToken = refresh;
        onTokensRefreshed?.call(access, refresh);
        return true;
      } catch (_) {
        return false;
      } finally {
        _refreshing = null;
      }
    }();
    _refreshing = fut;
    return fut;
  }

  // Join the base URL and path without ever producing a double slash — a
  // trailing slash on API_URL (easy to pass by accident via --dart-define)
  // would otherwise yield `host//auth/...` and a "Cannot POST" 404.
  Uri _uri(String path) {
    final base = AppConfig.apiUrl.replaceAll(RegExp(r'/+$'), '');
    final p = path.startsWith('/') ? path : '/$path';
    return Uri.parse('$base$p');
  }

  Map<String, String> _headers() => {
        'Content-Type': 'application/json',
        if (_token != null) 'Authorization': 'Bearer $_token',
      };

  Future<dynamic> _handle(http.Response res) async {
    if (res.statusCode >= 200 && res.statusCode < 300) {
      if (res.body.isEmpty) return null;
      return jsonDecode(res.body);
    }
    String message = 'Request failed (${res.statusCode})';
    try {
      final body = jsonDecode(res.body);
      final m = body['message'];
      if (m is List) {
        message = m.join(', ');
      } else if (m is String) {
        message = m;
      }
    } catch (_) {}
    throw ApiException(res.statusCode, message);
  }

  static const Duration _timeout = Duration(seconds: 20);

  /// Turn low-level networking failures into a clear, user-facing message
  /// instead of letting them surface as an opaque generic error. This also
  /// logs the underlying cause to the debug console, which is important on
  /// desktop where connectivity problems are easy to misdiagnose.
  Never _rethrowNetwork(Object e, String path) {
    debugPrint('[ApiClient] ${AppConfig.apiUrl}$path failed: $e');
    if (e is ApiException) throw e;
    if (e is SocketException) {
      throw ApiException(
        0,
        'Cannot reach the server. Check your internet connection and that '
        'the API URL is correct (${AppConfig.apiUrl}).',
      );
    }
    if (e is HandshakeException) {
      throw ApiException(0, 'Secure connection to the server failed (TLS).');
    }
    if (e is TimeoutException) {
      throw ApiException(0, 'The server took too long to respond. Try again.');
    }
    throw ApiException(0, 'Network error: $e');
  }

  // Perform a request, and if it 401s (expired access token) try a single
  // transparent refresh + retry. The refresh endpoint itself is never retried.
  Future<dynamic> _send(
    String path,
    Future<http.Response> Function() run,
  ) async {
    try {
      var res = await run();
      if (res.statusCode == 401 &&
          path != '/auth/refresh' &&
          _refreshToken != null) {
        final ok = await _tryRefresh();
        if (ok) {
          res = await run();
        }
      }
      return await _handle(res);
    } catch (e) {
      _rethrowNetwork(e, path);
    }
  }

  Future<dynamic> get(String path) {
    return _send(
      path,
      () => http.get(_uri(path), headers: _headers()).timeout(_timeout),
    );
  }

  Future<dynamic> post(String path, [Map<String, dynamic>? body]) {
    return _send(
      path,
      () => http
          .post(
            _uri(path),
            headers: _headers(),
            body: body == null ? null : jsonEncode(body),
          )
          .timeout(_timeout),
    );
  }

  Future<dynamic> delete(String path) {
    return _send(
      path,
      () => http.delete(_uri(path), headers: _headers()).timeout(_timeout),
    );
  }
}
