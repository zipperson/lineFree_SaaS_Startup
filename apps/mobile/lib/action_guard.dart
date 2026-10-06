import 'package:flutter/material.dart';

/// Lightweight client-side rate guard.
///
/// Tracks the timestamps of recent "actions" (joining queues, making
/// reservations) in a rolling window. When a customer fires too many in a
/// short time we surface a friendly warning so they can slow down — this
/// discourages spamming queues/bookings without hard-blocking a legitimate
/// burst. It is advisory; the server remains the source of truth.
class ActionGuard {
  ActionGuard({
    this.windowSeconds = 60,
    this.warnThreshold = 5,
  });

  /// Rolling window length.
  final int windowSeconds;

  /// How many actions within the window before we warn.
  final int warnThreshold;

  final List<DateTime> _events = [];

  void _prune() {
    final cutoff = DateTime.now().subtract(Duration(seconds: windowSeconds));
    _events.removeWhere((t) => t.isBefore(cutoff));
  }

  /// Number of actions recorded in the current window.
  int get recentCount {
    _prune();
    return _events.length;
  }

  /// Record an action. Returns true if, after recording, the customer is over
  /// the warn threshold.
  bool record() {
    _prune();
    _events.add(DateTime.now());
    return _events.length > warnThreshold;
  }

  /// Would the next action push them over the threshold? (For a pre-check.)
  bool get wouldWarn {
    _prune();
    return _events.length >= warnThreshold;
  }
}

/// Shows a standardized "slow down" warning dialog. Returns true if the user
/// chooses to proceed anyway, false if they cancel.
Future<bool> showRateWarning(BuildContext context, int count) async {
  final proceed = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      title: const Row(
        children: [
          Icon(Icons.warning_amber_rounded, color: Color(0xFFF79009)),
          SizedBox(width: 8),
          Expanded(child: Text("You're going fast")),
        ],
      ),
      content: Text(
        "You've made $count actions in the last minute. Joining lots of "
        'queues or booking many slots at once may be flagged. Do you want to '
        'continue?',
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(ctx).pop(false),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(ctx).pop(true),
          child: const Text('Continue'),
        ),
      ],
    ),
  );
  return proceed ?? false;
}
