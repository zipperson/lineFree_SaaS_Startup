import 'package:flutter/material.dart';
import '../theme.dart';
import 'chrome_visibility.dart';
import 'home_screen.dart';
import 'my_queues_screen.dart';
import 'ai_assistant_screen.dart';
import 'profile_screen.dart';

/// The signed-in customer experience: four tabs with a bottom nav bar,
/// matching the mobile mockups (Home / My Queues / AI Assistant / Profile).
class MainShell extends StatefulWidget {
  const MainShell({super.key});

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  int _index = 0;
  final _chrome = ChromeVisibility();

  // IndexedStack keeps each tab's state alive while switching.
  final _tabs = const [
    HomeScreen(),
    MyQueuesScreen(),
    AiAssistantScreen(),
    ProfileScreen(),
  ];

  @override
  void dispose() {
    _chrome.dispose();
    super.dispose();
  }

  @override
  void setState(VoidCallback fn) {
    super.setState(fn);
  }

  @override
  Widget build(BuildContext context) {
    final subtle = LFColors.subtle(context);
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: ChromeScope(
          notifier: _chrome,
          child: IndexedStack(index: _index, children: _tabs),
        ),
      ),
      // A labeled bottom tab bar that slides down on scroll-down and back up on
      // scroll-up, so it gets out of the way while reading. Hairline top edge
      // keeps it reading as a floating layer. Teal brand for the active tab.
      bottomNavigationBar: _AnimatedBottomBar(
        chrome: _chrome,
        child: DecoratedBox(
        decoration: BoxDecoration(
          color: LFColors.surface(context),
          border: Border(top: BorderSide(color: LFColors.line(context))),
        ),
        child: NavigationBarTheme(
          data: NavigationBarThemeData(
            backgroundColor: LFColors.surface(context),
            indicatorColor: LFColors.violetSoft,
            labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
            labelTextStyle: WidgetStateProperty.resolveWith(
              (states) => TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: states.contains(WidgetState.selected)
                    ? LFColors.teal
                    : subtle,
              ),
            ),
          ),
          child: NavigationBar(
            selectedIndex: _index,
            onDestinationSelected: (i) {
              _chrome.reveal(); // switching tabs always shows the bar
              setState(() => _index = i);
            },
            height: 66,
            destinations: [
              NavigationDestination(
                icon: Icon(Icons.home_outlined, color: subtle),
                selectedIcon:
                    const Icon(Icons.home_rounded, color: LFColors.teal),
                label: 'Home',
              ),
              NavigationDestination(
                icon: Icon(Icons.access_time_rounded, color: subtle),
                selectedIcon: const Icon(Icons.access_time_filled_rounded,
                    color: LFColors.teal),
                label: 'My Queues',
              ),
              NavigationDestination(
                icon: Icon(Icons.auto_awesome_outlined, color: subtle),
                selectedIcon:
                    const Icon(Icons.auto_awesome, color: LFColors.teal),
                label: 'AI Assistant',
              ),
              NavigationDestination(
                icon: Icon(Icons.person_outline_rounded, color: subtle),
                selectedIcon:
                    const Icon(Icons.person_rounded, color: LFColors.teal),
                label: 'Profile',
              ),
            ],
          ),
        ),
      ),
      ),
    );
  }
}

/// Reveals/hides the bottom bar as [chrome] toggles. It both slides the bar
/// down AND collapses the space it reserves (via an Align heightFactor), so no
/// empty strip is left behind blocking content when it's hidden. Honors
/// reduce-motion by snapping.
class _AnimatedBottomBar extends StatelessWidget {
  final ChromeVisibility chrome;
  final Widget child;
  const _AnimatedBottomBar({required this.chrome, required this.child});

  @override
  Widget build(BuildContext context) {
    final reduceMotion =
        MediaQuery.maybeOf(context)?.disableAnimations ?? false;
    final duration = Duration(milliseconds: reduceMotion ? 0 : 260);
    return ValueListenableBuilder<bool>(
      valueListenable: chrome,
      child: child,
      builder: (context, visible, child) {
        // TweenAnimationBuilder drives a single 0→1 "reveal" value: the Align
        // heightFactor collapses the reserved height to 0 when hidden, and the
        // slide moves the bar down in sync so it reads as sliding away rather
        // than being clipped.
        return TweenAnimationBuilder<double>(
          tween: Tween(begin: 1, end: visible ? 1.0 : 0.0),
          duration: duration,
          curve: Curves.easeOutCubic,
          child: child,
          builder: (context, t, child) {
            if (t <= 0.001) return const SizedBox.shrink();
            return ClipRect(
              child: Align(
                alignment: Alignment.topCenter,
                heightFactor: t,
                child: Transform.translate(
                  offset: Offset(0, (1 - t) * 66),
                  child: child,
                ),
              ),
            );
          },
        );
      },
    );
  }
}
