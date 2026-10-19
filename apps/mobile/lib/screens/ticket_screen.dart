import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import '../api_client.dart';
import '../auth_service.dart';
import '../queue_socket.dart';

/// Live ticket view. Shows the customer's number + position, updating in real
/// time over the WebSocket. Lets the customer cancel while waiting.
class TicketScreen extends StatefulWidget {
  final String ticketId;
  final int number;
  final int initialPosition;
  final String queueId;
  final String queueName;

  const TicketScreen({
    super.key,
    required this.ticketId,
    required this.number,
    required this.initialPosition,
    required this.queueId,
    required this.queueName,
  });

  @override
  State<TicketScreen> createState() => _TicketScreenState();
}

class _TicketScreenState extends State<TicketScreen> {
  late final QueueSocket _socket;
  bool _cancelling = false;
  // Tracks whether we've already alerted for the WAITING->CALLED edge, so the
  // "it's your turn" buzz fires exactly once even as the socket re-emits.
  bool _alerted = false;

  @override
  void initState() {
    super.initState();
    final auth = context.read<AuthService>();
    _socket = QueueSocket(token: auth.api.token ?? '');
    _socket.connect(widget.queueId);
  }

  @override
  void dispose() {
    _socket.dispose();
    super.dispose();
  }

  Future<void> _cancel() async {
    setState(() => _cancelling = true);
    try {
      await context
          .read<AuthService>()
          .api
          .post('/tickets/${widget.ticketId}/cancel');
      if (mounted) Navigator.of(context).pop();
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    } finally {
      if (mounted) setState(() => _cancelling = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(widget.queueName)),
      body: AnimatedBuilder(
        animation: _socket,
        builder: (context, _) {
          final live = _socket.ticketById(widget.ticketId);
          // If the ticket is no longer active (served/done/cancelled), it drops
          // out of the live set. Infer a "your turn / served" state.
          final status = live?.status ?? 'WAITING';
          final position = live?.position ?? widget.initialPosition;
          final isCalled = status == 'CALLED';
          final isServing = status == 'SERVING';
          final leftQueue = live == null;

          // Buzz once on the moment the customer is called, so they notice even
          // if a push didn't arrive (the socket is the reliable backbone here).
          if ((isCalled || isServing) && !_alerted) {
            _alerted = true;
            HapticFeedback.heavyImpact();
          }

          return Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(
                    _socket.connected ? '● live' : '○ connecting…',
                    style: TextStyle(
                      color: _socket.connected ? Colors.green : Colors.orange,
                      fontSize: 12,
                    ),
                  ),
                  const SizedBox(height: 24),
                  const Text('Your ticket',
                      style: TextStyle(color: Colors.grey)),
                  Text(
                    '#${widget.number}',
                    style: const TextStyle(
                        fontSize: 64, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 24),
                  if (isCalled || isServing)
                    _bigStatus(
                      isServing ? 'You are being served' : "It's your turn!",
                      Colors.green,
                    )
                  else if (leftQueue)
                    _bigStatus('All done', Colors.grey)
                  else
                    Column(
                      children: [
                        Text(
                          '$position',
                          style: const TextStyle(
                              fontSize: 48, fontWeight: FontWeight.bold),
                        ),
                        Text(
                          position == 1
                              ? 'You are next'
                              : 'people ahead: ${position - 1}',
                          style: const TextStyle(color: Colors.grey),
                        ),
                      ],
                    ),
                  const SizedBox(height: 40),
                  if (!leftQueue && !isServing)
                    OutlinedButton(
                      onPressed: _cancelling ? null : _cancel,
                      child: Text(_cancelling ? 'Cancelling…' : 'Cancel ticket'),
                    ),
                  if (leftQueue)
                    FilledButton(
                      onPressed: () => Navigator.of(context).pop(),
                      child: const Text('Done'),
                    ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _bigStatus(String text, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        text,
        style: TextStyle(
            fontSize: 22, fontWeight: FontWeight.bold, color: color),
      ),
    );
  }
}
