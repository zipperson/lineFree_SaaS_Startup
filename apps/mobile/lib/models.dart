// Data models mirroring the LineFree API contract (docs/api/auth-contract.md).

class CustomerAccount {
  final String id;
  final String? name;
  final String phone;

  CustomerAccount({required this.id, this.name, required this.phone});

  factory CustomerAccount.fromJson(Map<String, dynamic> j) => CustomerAccount(
        id: j['id'] as String,
        name: j['name'] as String?,
        phone: (j['phone'] ?? '') as String,
      );
}

class Business {
  final String id;
  final String name;
  final String? description;
  final String? address;
  final String category;
  final double rating;
  final String? imageUrl;
  final List<Service> services;
  final List<QueueInfo> queues;
  final List<ResourceInfo> resources;
  // Current operating status computed server-side (PH-local):
  // 'open' | 'after_hours' | 'closed'. Null when the API didn't provide it.
  final String? status;
  final List<BusinessHours> hours;

  Business({
    required this.id,
    required this.name,
    this.description,
    this.address,
    this.category = 'Other',
    this.rating = 0,
    this.imageUrl,
    this.services = const [],
    this.queues = const [],
    this.resources = const [],
    this.status,
    this.hours = const [],
  });

  bool get hasQueue => queues.isNotEmpty;
  bool get hasReservations => resources.isNotEmpty;

  /// True only when the business is open right now. 'after_hours' and 'closed'
  /// both read as not open. When status is unknown we optimistically allow it.
  bool get isOpen => status == null || status == 'open';

  factory Business.fromJson(Map<String, dynamic> j) => Business(
        id: j['id'] as String,
        name: j['name'] as String,
        description: j['description'] as String?,
        address: j['address'] as String?,
        category: (j['category'] ?? 'Other') as String,
        rating: ((j['rating'] ?? 0) as num).toDouble(),
        imageUrl: j['imageUrl'] as String?,
        status: j['status'] as String?,
        services: ((j['services'] as List?) ?? [])
            .map((s) => Service.fromJson(s as Map<String, dynamic>))
            .toList(),
        queues: ((j['queues'] as List?) ?? [])
            .map((q) => QueueInfo.fromJson(q as Map<String, dynamic>))
            .toList(),
        resources: ((j['resources'] as List?) ?? [])
            .map((r) => ResourceInfo.fromJson(r as Map<String, dynamic>))
            .toList(),
        hours: ((j['hours'] as List?) ?? [])
            .map((h) => BusinessHours.fromJson(h as Map<String, dynamic>))
            .toList(),
      );
}

/// A single day's operating window. Times are minutes-from-midnight in
/// Philippine local time (as stored/served by the API).
class BusinessHours {
  final int dayOfWeek; // 0 = Sunday .. 6 = Saturday
  final int openMinute;
  final int closeMinute;

  BusinessHours({
    required this.dayOfWeek,
    required this.openMinute,
    required this.closeMinute,
  });

  factory BusinessHours.fromJson(Map<String, dynamic> j) => BusinessHours(
        dayOfWeek: (j['dayOfWeek'] as num).toInt(),
        openMinute: (j['openMinute'] as num).toInt(),
        closeMinute: (j['closeMinute'] as num).toInt(),
      );
}

class Service {
  final String id;
  final String name;

  Service({required this.id, required this.name});

  factory Service.fromJson(Map<String, dynamic> j) =>
      Service(id: j['id'] as String, name: j['name'] as String);
}

class QueueInfo {
  final String id;
  final String name;

  QueueInfo({required this.id, required this.name});

  factory QueueInfo.fromJson(Map<String, dynamic> j) =>
      QueueInfo(id: j['id'] as String, name: j['name'] as String);
}

class Ticket {
  final String id;
  final int number;
  final int position;
  final String status;
  final String? queueId;
  final String? queueName;
  final String? businessName;

  Ticket({
    required this.id,
    required this.number,
    required this.position,
    required this.status,
    this.queueId,
    this.queueName,
    this.businessName,
  });

  factory Ticket.fromJson(Map<String, dynamic> j) => Ticket(
        id: j['id'] as String,
        number: (j['number'] ?? 0) as int,
        position: (j['position'] ?? 0) as int,
        status: j['status'] as String,
        queueId: (j['queueId'] ?? j['queue']?['id']) as String?,
        queueName: (j['queue']?['name']) as String?,
        businessName: (j['business']?['name']) as String?,
      );
}

class ResourceInfo {
  final String id;
  final String name;
  final String? businessName;

  ResourceInfo({required this.id, required this.name, this.businessName});

  factory ResourceInfo.fromJson(Map<String, dynamic> j) => ResourceInfo(
        id: j['id'] as String,
        name: j['name'] as String,
        businessName: (j['business']?['name']) as String?,
      );
}

class Slot {
  final String startTimeIso; // exact ISO to send back when booking
  final DateTime startTime;
  final DateTime endTime;
  final bool available;

  Slot({
    required this.startTimeIso,
    required this.startTime,
    required this.endTime,
    required this.available,
  });

  factory Slot.fromJson(Map<String, dynamic> j) => Slot(
        startTimeIso: j['startTime'] as String,
        startTime: DateTime.parse(j['startTime'] as String),
        endTime: DateTime.parse(j['endTime'] as String),
        available: j['available'] as bool,
      );
}

class Reservation {
  final String id;
  final DateTime startTime;
  final DateTime endTime;
  final String status;
  final String? resourceName;
  final String? businessName;

  Reservation({
    required this.id,
    required this.startTime,
    required this.endTime,
    required this.status,
    this.resourceName,
    this.businessName,
  });

  factory Reservation.fromJson(Map<String, dynamic> j) => Reservation(
        id: j['id'] as String,
        startTime: DateTime.parse(j['startTime'] as String),
        endTime: DateTime.parse(j['endTime'] as String),
        status: j['status'] as String,
        resourceName: (j['resource']?['name']) as String?,
        businessName: (j['business']?['name']) as String?,
      );
}
