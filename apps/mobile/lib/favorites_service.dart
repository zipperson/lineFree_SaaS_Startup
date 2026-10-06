import 'package:flutter/foundation.dart';
import 'api_client.dart';

/// Tracks which businesses the signed-in customer has favorited. Backed by the
/// API (/me/favorites). Kept in memory as a Set of businessIds so the UI can
/// cheaply render filled/empty hearts; mutations are optimistic.
class FavoritesService extends ChangeNotifier {
  final ApiClient api;
  FavoritesService(this.api);

  final Set<String> _ids = {};
  bool _loaded = false;

  bool get loaded => _loaded;
  Set<String> get ids => Set.unmodifiable(_ids);
  bool isFavorite(String businessId) => _ids.contains(businessId);

  /// Load the favorite IDs for the current session. Safe to call repeatedly.
  Future<void> load() async {
    try {
      final res = await api.get('/me/favorites/ids');
      _ids
        ..clear()
        ..addAll((res as List).map((e) => e as String));
      _loaded = true;
      notifyListeners();
    } catch (_) {
      // Non-customers get 403; ignore so the app still works.
    }
  }

  void clear() {
    _ids.clear();
    _loaded = false;
    notifyListeners();
  }

  /// Toggle favorite state. Optimistic: flips locally, calls the API, and
  /// reverts on failure. Returns the new state.
  Future<bool> toggle(String businessId) async {
    final wasFav = _ids.contains(businessId);
    // Optimistic update.
    if (wasFav) {
      _ids.remove(businessId);
    } else {
      _ids.add(businessId);
    }
    notifyListeners();
    try {
      if (wasFav) {
        await api.delete('/me/favorites/$businessId');
      } else {
        await api.post('/me/favorites/$businessId');
      }
      return !wasFav;
    } catch (_) {
      // Revert on failure.
      if (wasFav) {
        _ids.add(businessId);
      } else {
        _ids.remove(businessId);
      }
      notifyListeners();
      rethrow;
    }
  }
}
