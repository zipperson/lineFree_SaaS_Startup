import 'package:flutter/material.dart';
import '../theme.dart';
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

  // IndexedStack keeps each tab's state alive while switching.
  final _tabs = const [
    HomeScreen(),
    MyQueuesScreen(),
    AiAssistantScreen(),
    ProfileScreen(),
  ];

  @override
  Widget build(BuildContext context) {
    final subtle = LFColors.subtle(context);
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: IndexedStack(index: _index, children: _tabs),
      ),
      // A labeled bottom tab bar with a hairline top edge, so the chrome reads
      // as a floating layer over the content. Teal brand for the active tab.
      bottomNavigationBar: DecoratedBox(
        decoration: BoxDecoration(
          color: LFColors.surface(context),
          border: Border(top: BorderSide(color: LFColors.line(context))),
        ),
        child: NavigationBarTheme(
          data: NavigationBarThemeData(
            backgroundColor: LFColors.surface(context),
            indicatorColor: const Color(0xFFE6F6F3),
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
            onDestinationSelected: (i) => setState(() => _index = i),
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
    );
  }
}
