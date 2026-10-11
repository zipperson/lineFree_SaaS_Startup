import 'package:flutter/widgets.dart';
import 'package:flutter/rendering.dart' show ScrollDirection;

/// Shared visibility state for the app chrome (bottom nav + floating pills).
/// A scrolling screen reports its scroll direction here; the shell hides the
/// bottom nav on scroll-down and reveals it on scroll-up — the standard
/// "chrome gets out of the way as you read, comes back when you reach for it".
class ChromeVisibility extends ValueNotifier<bool> {
  ChromeVisibility() : super(true);

  /// Call from a scroll listener. Hides on downward scroll, shows on upward.
  void onDirection(ScrollDirection direction) {
    if (direction == ScrollDirection.reverse && value) {
      value = false; // scrolling down → hide
    } else if (direction == ScrollDirection.forward && !value) {
      value = true; // scrolling up → show
    }
  }

  /// Always reveal (e.g. when a list is at the top / idle).
  void reveal() {
    if (!value) value = true;
  }
}

/// Provides the [ChromeVisibility] to descendants (the tab screens).
class ChromeScope extends InheritedNotifier<ChromeVisibility> {
  const ChromeScope({
    super.key,
    required ChromeVisibility super.notifier,
    required super.child,
  });

  static ChromeVisibility? maybeOf(BuildContext context) {
    return context
        .dependOnInheritedWidgetOfExactType<ChromeScope>()
        ?.notifier;
  }
}
