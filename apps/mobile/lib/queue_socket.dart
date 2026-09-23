import 'package:flutter/foundation.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;
import 'config.dart';

/// One ticket as pushed in the queueState payload.
class LiveTicket {
  final String id;
  final int number;
  final int position;
  final String status;
  final String customerId;

  LiveTicket({
    required this.id,
    required this.number,
    required this.position,
    required this.status,
    required this.customerId,
  });

  factory LiveTicket.fromJson(Map<String, dynamic> j) => LiveTicket(
        id: j['id'] as String,
        number: (j['number'] ?? 0) as int,
        position: (j['position'] ?? 0) as int,
        status: j['status'] as String,
        customerId: (j['customerId'] ?? '') as String,
      );
}

/// Subscribes to a single queue's realtime room and exposes the latest state.
/// Mirrors the dashboard's useQueueSocket hook.
class QueueSocket extends ChangeNotifier {
  final String token;
  io.Socket? _socket;

  int waitingCount = 0;
  List<LiveTicket> tickets = [];
  bool connected = false;

  QueueSocket({required this.token});

  void connect(String queueId) {
    _socket = io.io(
      AppConfig.apiUrl,
      io.OptionBuilder()
          .setTransports(['websocket'])
          .setAuth({'token': token})
          .disableAutoConnect()
          .build(),
    );

    _socket!.onConnect((_) {
      connected = true;
      _socket!.emit('subscribeQueue', {'queueId': queueId});
      notifyListeners();
    });
    _socket!.onDisconnect((_) {
      connected = false;
      notifyListeners();
    });
    _socket!.on('queueState', (data) {
      if (data is Map && data['queueId'] == queueId) {
        waitingCount = (data['waitingCount'] ?? 0) as int;
        tickets = ((data['tickets'] as List?) ?? [])
            .map((t) => LiveTicket.fromJson((t as Map).cast<String, dynamic>()))
            .toList();
        notifyListeners();
      }
    });

    _socket!.connect();
  }

  /// Find the current status/position for a given ticket id, if present.
  LiveTicket? ticketById(String id) {
    for (final t in tickets) {
      if (t.id == id) return t;
    }
    return null;
  }

  @override
  void dispose() {
    _socket?.dispose();
    _socket = null;
    super.dispose();
  }
}
