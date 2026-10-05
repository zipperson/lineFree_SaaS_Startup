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
    return Scaffold(
      body: SafeArea(bottom: false, child: IndexedStack(index: _index, children: _tabs)),
      bottomNavigationBar: NavigationBarTheme(
        data: NavigationBarThemeData(
          backgroundColor: Colors.white,
          indicatorColor: const Color(0xFFE6F6F3),
          labelTextStyle: WidgetStateProperty.resolveWith(
            (states) => TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: states.contains(WidgetState.selected)
                  ? LFColors.teal
                  : LFColors.slate,
            ),
          ),
        ),
        child: NavigationBar(
          selectedIndex: _index,
          onDestinationSelected: (i) => setState(() => _index = i),
          height: 66,
          destinations: const [
            NavigationDestination(
              icon: Icon(Icons.home_outlined, color: LFColors.slate),
              selectedIcon: Icon(Icons.home_rounded, color: LFColors.teal),
              label: 'Home',
            ),
            NavigationDestination(
              icon: Icon(Icons.access_time_rounded, color: LFColors.slate),
              selectedIcon: Icon(Icons.access_time_filled_rounded, color: LFColors.teal),
              label: 'My Queues',
            ),
            NavigationDestination(
              icon: Icon(Icons.auto_awesome_outlined, color: LFColors.slate),
              selectedIcon: Icon(Icons.auto_awesome, color: LFColors.teal),
              label: 'AI Assistant',
            ),
            NavigationDestination(
              icon: Icon(Icons.person_outline_rounded, color: LFColors.slate),
              selectedIcon: Icon(Icons.person_rounded, color: LFColors.teal),
              label: 'Profile',
            ),
          ],
        ),
      ),
    );
  }
}
