import 'dart:convert';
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

  Future<dynamic> get(String path) async {
    final res = await http.get(_uri(path), headers: _headers());
    return _handle(res);
  }

  Future<dynamic> post(String path, [Map<String, dynamic>? body]) async {
    final res = await http.post(
      _uri(path),
      headers: _headers(),
      body: body == null ? null : jsonEncode(body),
    );
    return _handle(res);
  }
}
