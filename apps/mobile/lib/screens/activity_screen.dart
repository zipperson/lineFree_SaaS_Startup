import 'package:flutter/material.dart';

/// My activity: active tickets (M2) and reservations (M3). Placeholder for M1.
class ActivityScreen extends StatelessWidget {
  const ActivityScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My activity')),
      body: const Center(
        child: Text('Your tickets and reservations will appear here.'),
      ),
    );
  }
}
