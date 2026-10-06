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

/// Thin HTTP client for the LineFree API. Holds the bearer token in memory;
/// persistence is handled by AuthService via SharedPreferences.
class ApiClient {
  String? _token;

  void setToken(String? token) => _token = token;
  String? get token => _token;

  Uri _uri(String path) => Uri.parse('${AppConfig.apiUrl}$path');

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

  Future<dynamic> get(String path) async {
    try {
      final res = await http.get(_uri(path), headers: _headers()).timeout(
            _timeout,
          );
      return await _handle(res);
    } catch (e) {
      _rethrowNetwork(e, path);
    }
  }

  Future<dynamic> post(String path, [Map<String, dynamic>? body]) async {
    try {
      final res = await http
          .post(
            _uri(path),
            headers: _headers(),
            body: body == null ? null : jsonEncode(body),
          )
          .timeout(_timeout);
      return await _handle(res);
    } catch (e) {
      _rethrowNetwork(e, path);
    }
  }

  Future<dynamic> delete(String path) async {
    try {
      final res =
          await http.delete(_uri(path), headers: _headers()).timeout(_timeout);
      return await _handle(res);
    } catch (e) {
      _rethrowNetwork(e, path);
    }
  }
}
