import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ReservationStatus } from '../generated/prisma/enums.js';
import { NotificationService } from '../notification/notification.service.js';
import { ActivityService } from '../activity/activity.service.js';
import { BusinessService } from '../business/business.service.js';
import { PH_OFFSET_MINUTES, toManilaWallClock } from '../common/time.js';

export interface AvailableSlot {
  startTime: string; // ISO
  endTime: string; // ISO
  available: boolean;
}

@Injectable()
export class ReservationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
    private readonly activity: ActivityService,
    private readonly business: BusinessService,
  ) {}

  /**
   * Build a UTC Date from a YYYY-MM-DD date and a minute-of-day offset.
   * We treat wall-clock times as UTC to keep slot math timezone-stable for
   * the MVP (documented decision).
   */
  // Build the real UTC instant for a Philippine-local wall-clock time on the
  // given date. Hours are stored in PH local time (UTC+8), so a slot at
  // minuteOfDay on `date` happens at (date 00:00 PH + minuteOfDay) which is
  // PH_OFFSET_MINUTES earlier in UTC.
  private slotDate(date: string, minuteOfDay: number): Date {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(
      Date.UTC(y, m - 1, d, 0, 0, 0, 0) +
        (minuteOfDay - PH_OFFSET_MINUTES) * 60_000,
    );
  }

  // Day-of-week (0=Sun..6=Sat) of the given PH-local calendar date. The date
  // string already denotes a Philippine calendar day, so read it directly.
  private dayOfWeekManila(date: string): number {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  }

  // --- List resources for a business (staff or public browse) --------------
  async listResourcesForBusiness(businessId: string) {
    return this.prisma.resource.findMany({
      where: { businessId, active: true },
      orderBy: { name: 'asc' },
      include: {
        openingHours: { orderBy: { dayOfWeek: 'asc' } },
        business: { select: { id: true, name: true } },
      },
    });
  }

  async getResource(resourceId: string) {
    const resource = await this.prisma.resource.findUnique({
      where: { id: resourceId },
      include: {
        openingHours: { orderBy: { dayOfWeek: 'asc' } },
        business: { select: { id: true, name: true } },
      },
    });
    if (!resource) {
      throw new NotFoundException('Resource not found');
    }
    return resource;
  }

  // --- Compute available slots for a resource on a date --------------------
  async getAvailableSlots(
    resourceId: string,
    date: string,
  ): Promise<AvailableSlot[]> {
    const resource = await this.prisma.resource.findUnique({
      where: { id: resourceId },
      include: { openingHours: true },
    });
    if (!resource || !resource.active) {
      throw new NotFoundException('Resource not found');
    }

    const dow = this.dayOfWeekManila(date);
    const hours = resource.openingHours.find((h) => h.dayOfWeek === dow);
    if (!hours) {
      return []; // closed that day
    }

    // Day boundaries in UTC for querying existing reservations.
    const dayStart = this.slotDate(date, 0);
    const dayEnd = this.slotDate(date, 24 * 60);

    // A PENDING request holds the slot too, so both PENDING and BOOKED block it.
    const existing = await this.prisma.reservation.findMany({
      where: {
        resourceId,
        status: {
          in: [ReservationStatus.PENDING, ReservationStatus.BOOKED],
        },
        startTime: { gte: dayStart, lt: dayEnd },
      },
      select: { startTime: true },
    });
    const bookedStarts = new Set(
      existing.map((r) => r.startTime.toISOString()),
    );

    const slots: AvailableSlot[] = [];
    for (
      let m = hours.openMinute;
      m + resource.slotMinutes <= hours.closeMinute;
      m += resource.slotMinutes
    ) {
      const start = this.slotDate(date, m);
      const end = this.slotDate(date, m + resource.slotMinutes);
      slots.push({
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        available: !bookedStarts.has(start.toISOString()),
      });
    }
    return slots;
  }

  // --- Create a reservation -------------------------------------------------
  async createReservation(
    resourceId: string,
    startTimeIso: string,
    customerId: string,
    notes?: string,
  ) {
    const resource = await this.prisma.resource.findUnique({
      where: { id: resourceId },
      include: { openingHours: true },
    });
    if (!resource || !resource.active) {
      throw new NotFoundException('Resource not found');
    }

    // Customers can only book while the business is open (not manually closed
    // and within today's operating hours). Staff booking paths skip this.
    await this.business.assertOpen(resource.businessId);

    const start = new Date(startTimeIso);
    if (Number.isNaN(start.getTime())) {
      throw new BadRequestException('Invalid startTime');
    }

    // Validate the slot falls within opening hours and is slot-aligned.
    // Opening hours are stored in Philippine local time (UTC+8).
    const { dayOfWeek: dow, minuteOfDay } = toManilaWallClock(start);
    const hours = resource.openingHours.find((h) => h.dayOfWeek === dow);
    if (!hours) {
      throw new BadRequestException('Resource is closed on that day');
    }
    const alignedFromOpen =
      (minuteOfDay - hours.openMinute) % resource.slotMinutes === 0;
    if (
      minuteOfDay < hours.openMinute ||
      minuteOfDay + resource.slotMinutes > hours.closeMinute ||
      !alignedFromOpen
    ) {
      throw new BadRequestException('Requested time is not a valid open slot');
    }

    const end = new Date(start.getTime() + resource.slotMinutes * 60_000);

    // The @@unique([resourceId, startTime]) constraint guards against
    // double-booking races. We catch the unique violation and translate it.
    // New customer bookings start as PENDING and await staff approval.
    // The confirmation push is sent when staff accepts, not on create.
    try {
      const created = await this.prisma.reservation.create({
        data: {
          resourceId,
          businessId: resource.businessId,
          branchId: resource.branchId,
          customerId,
          startTime: start,
          endTime: end,
          status: ReservationStatus.PENDING,
          notes: notes?.trim() || null,
        },
      });
      return created;
    } catch (e: unknown) {
      if (this.isUniqueViolation(e)) {
        // A slot is only free to rebook when the prior row was cancelled or
        // denied. PENDING and BOOKED both hold the slot.
        const existing = await this.prisma.reservation.findUnique({
          where: {
            resourceId_startTime: { resourceId, startTime: start },
          },
        });
        if (
          existing &&
          existing.status !== ReservationStatus.PENDING &&
          existing.status !== ReservationStatus.BOOKED
        ) {
          const rebooked = await this.prisma.reservation.update({
            where: { id: existing.id },
            data: {
              customerId,
              endTime: end,
              status: ReservationStatus.PENDING,
              notes: notes?.trim() || null,
            },
          });
          return rebooked;
        }
        throw new BadRequestException('That slot is already booked');
      }
      throw e;
    }
  }

  async getMyReservations(customerId: string) {
    // Show active (PENDING/BOOKED) and completed; hide cancelled and denied.
    return this.prisma.reservation.findMany({
      where: {
        customerId,
        status: {
          notIn: [ReservationStatus.CANCELLED, ReservationStatus.DENIED],
        },
      },
      orderBy: { startTime: 'asc' },
      include: {
        resource: { select: { id: true, name: true } },
        business: { select: { id: true, name: true } },
      },
    });
  }

  async cancelReservation(reservationId: string, customerId: string) {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
    });
    if (!reservation) {
      throw new NotFoundException('Reservation not found');
    }
    if (reservation.customerId !== customerId) {
      throw new ForbiddenException('This is not your reservation');
    }
    // A customer may cancel while still pending approval or after it's booked.
    if (
      reservation.status !== ReservationStatus.PENDING &&
      reservation.status !== ReservationStatus.BOOKED
    ) {
      throw new BadRequestException('Reservation is not active');
    }
    return this.prisma.reservation.update({
      where: { id: reservationId },
      data: { status: ReservationStatus.CANCELLED },
    });
  }

  // --- Staff: list a business's reservations (pending + booked) ------------
  async listReservationsForBusiness(businessId: string) {
    return this.prisma.reservation.findMany({
      where: {
        businessId,
        status: { in: [ReservationStatus.PENDING, ReservationStatus.BOOKED] },
      },
      orderBy: { startTime: 'asc' },
      include: {
        resource: { select: { id: true, name: true } },
        customer: { select: { id: true, name: true, phone: true } },
      },
      // endTime is included by default (no `select`), so the timetable can
      // render each reservation as a block.
    });
  }

  // --- Staff: full reservation history (any status) ------------------------
  // Powers the manager "all reservations incl. completed" view.
  async listReservationHistoryForBusiness(
    businessId: string,
    limit = 200,
  ) {
    return this.prisma.reservation.findMany({
      where: { businessId },
      orderBy: { startTime: 'desc' },
      take: Math.min(limit, 500),
      include: {
        resource: { select: { id: true, name: true } },
        customer: { select: { id: true, name: true, phone: true } },
      },
    });
  }

  // --- Staff: a single reservation's detail (for the detail view) ----------
  async getReservationDetail(reservationId: string, businessId: string) {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      include: {
        resource: { select: { id: true, name: true } },
        customer: { select: { id: true, name: true, phone: true } },
      },
    });
    if (!reservation || reservation.businessId !== businessId) {
      throw new NotFoundException('Reservation not found');
    }
    return reservation;
  }

  // --- Staff: accept a pending reservation ---------------------------------
  async acceptReservation(reservationId: string, businessId: string) {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      include: { resource: { select: { name: true } } },
    });
    if (!reservation) {
      throw new NotFoundException('Reservation not found');
    }
    if (reservation.businessId !== businessId) {
      throw new ForbiddenException('This reservation is not for your business');
    }
    if (reservation.status !== ReservationStatus.PENDING) {
      throw new BadRequestException('Reservation is not pending');
    }
    const accepted = await this.prisma.reservation.update({
      where: { id: reservationId },
      data: { status: ReservationStatus.BOOKED },
    });
    if (reservation.customerId) {
      void this.notifications.notifyReservationConfirmed(
        reservation.customerId,
        reservation.resource.name,
        accepted.startTime.toISOString(),
      );
    }
    void this.activity.record(
      businessId,
      'RESERVATION_ACCEPTED',
      `Reservation for ${reservation.resource.name} accepted`,
      'Staff',
    );
    return accepted;
  }

  // --- Staff: deny a pending reservation -----------------------------------
  async denyReservation(reservationId: string, businessId: string) {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      include: { resource: { select: { name: true } } },
    });
    if (!reservation) {
      throw new NotFoundException('Reservation not found');
    }
    if (reservation.businessId !== businessId) {
      throw new ForbiddenException('This reservation is not for your business');
    }
    if (reservation.status !== ReservationStatus.PENDING) {
      throw new BadRequestException('Reservation is not pending');
    }
    const denied = await this.prisma.reservation.update({
      where: { id: reservationId },
      data: { status: ReservationStatus.DENIED },
    });
    if (reservation.customerId) {
      void this.notifications.notifyReservationDenied(
        reservation.customerId,
        reservation.resource.name,
        denied.startTime.toISOString(),
      );
    }
    void this.activity.record(
      businessId,
      'RESERVATION_DENIED',
      `Reservation for ${reservation.resource.name} denied`,
      'Staff',
    );
    return denied;
  }

  // --- Staff: cancel a confirmed/pending reservation (frees the slot) ------
  async cancelReservationAsStaff(reservationId: string, businessId: string) {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      include: { resource: { select: { name: true } } },
    });
    if (!reservation) {
      throw new NotFoundException('Reservation not found');
    }
    if (reservation.businessId !== businessId) {
      throw new ForbiddenException('This reservation is not for your business');
    }
    if (
      reservation.status !== ReservationStatus.PENDING &&
      reservation.status !== ReservationStatus.BOOKED
    ) {
      throw new BadRequestException('Reservation is not active');
    }
    const cancelled = await this.prisma.reservation.update({
      where: { id: reservationId },
      data: { status: ReservationStatus.CANCELLED },
    });
    // Let the customer know their confirmed booking was cancelled by the business.
    if (
      reservation.customerId &&
      reservation.status === ReservationStatus.BOOKED
    ) {
      void this.notifications.notifyReservationDenied(
        reservation.customerId,
        reservation.resource.name,
        cancelled.startTime.toISOString(),
      );
    }
    void this.activity.record(
      businessId,
      'RESERVATION_CANCELLED',
      `Reservation for ${reservation.resource.name} cancelled`,
      'Staff',
    );
    return cancelled;
  }

  // --- Staff: mark a confirmed reservation as completed --------------------
  async completeReservation(reservationId: string, businessId: string) {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      include: { resource: { select: { name: true } } },
    });
    if (!reservation) {
      throw new NotFoundException('Reservation not found');
    }
    if (reservation.businessId !== businessId) {
      throw new ForbiddenException('This reservation is not for your business');
    }
    if (reservation.status !== ReservationStatus.BOOKED) {
      throw new BadRequestException(
        'Only a confirmed reservation can be completed',
      );
    }
    const completed = await this.prisma.reservation.update({
      where: { id: reservationId },
      data: { status: ReservationStatus.COMPLETED },
    });
    void this.activity.record(
      businessId,
      'RESERVATION_COMPLETED',
      `Reservation for ${reservation.resource.name} completed`,
      'Staff',
    );
    return completed;
  }

  // --- Staff: create several reservations at once (multi-hour booking) -----
  // Books each start time for the same customer; used when staff selects
  // multiple consecutive slots. Any slot that is already taken throws, which
  // prevents partial double-booking from being hidden.
  async createStaffReservationsBatch(
    resourceId: string,
    startTimeIsos: string[],
    businessId: string,
    customerName: string,
    force = false,
  ) {
    if (!Array.isArray(startTimeIsos) || startTimeIsos.length === 0) {
      throw new BadRequestException('No slots selected');
    }
    // Unless the staff explicitly overrides, a booking can't be created while
    // the business is closed. Checked once up front so a multi-slot booking
    // fails fast rather than part-way.
    if (!force) {
      await this.business.assertOpen(businessId);
    }
    // De-dupe and order the slots so activity reads naturally.
    const unique = [...new Set(startTimeIsos)].sort();
    const created = [];
    for (const iso of unique) {
      created.push(
        await this.createReservationAsStaff(
          resourceId,
          iso,
          businessId,
          customerName,
        ),
      );
    }
    return created;
  }

  // --- Staff: create a reservation directly (walk-in / phone booking) ------
  // Staff-created reservations skip the approval flow and are BOOKED at once.
  async createReservationAsStaff(
    resourceId: string,
    startTimeIso: string,
    businessId: string,
    customerName: string,
  ) {
    const resource = await this.prisma.resource.findUnique({
      where: { id: resourceId },
      include: { openingHours: true },
    });
    if (!resource || !resource.active) {
      throw new NotFoundException('Resource not found');
    }
    if (resource.businessId !== businessId) {
      throw new ForbiddenException('Resource is not for your business');
    }

    const start = new Date(startTimeIso);
    if (Number.isNaN(start.getTime())) {
      throw new BadRequestException('Invalid startTime');
    }

    const { dayOfWeek: dow, minuteOfDay } = toManilaWallClock(start);
    const hours = resource.openingHours.find((h) => h.dayOfWeek === dow);
    if (!hours) {
      throw new BadRequestException('Resource is closed on that day');
    }
    const alignedFromOpen =
      (minuteOfDay - hours.openMinute) % resource.slotMinutes === 0;
    if (
      minuteOfDay < hours.openMinute ||
      minuteOfDay + resource.slotMinutes > hours.closeMinute ||
      !alignedFromOpen
    ) {
      throw new BadRequestException('Requested time is not a valid open slot');
    }

    const end = new Date(start.getTime() + resource.slotMinutes * 60_000);

    try {
      const created = await this.prisma.reservation.create({
        data: {
          resourceId,
          businessId: resource.businessId,
          branchId: resource.branchId,
          customerId: null,
          guestName: customerName,
          startTime: start,
          endTime: end,
          status: ReservationStatus.BOOKED,
        },
      });
      void this.activity.record(
        businessId,
        'RESERVATION_CREATED',
        `Reservation for ${resource.name} added for ${customerName}`,
        'Staff',
      );
      return created;
    } catch (e: unknown) {
      if (this.isUniqueViolation(e)) {
        const existing = await this.prisma.reservation.findUnique({
          where: {
            resourceId_startTime: { resourceId, startTime: start },
          },
        });
        if (
          existing &&
          existing.status !== ReservationStatus.PENDING &&
          existing.status !== ReservationStatus.BOOKED
        ) {
          return this.prisma.reservation.update({
            where: { id: existing.id },
            data: {
              customerId: null,
              guestName: customerName,
              endTime: end,
              status: ReservationStatus.BOOKED,
            },
          });
        }
        throw new BadRequestException('That slot is already booked');
      }
      throw e;
    }
  }

  private isUniqueViolation(e: unknown): boolean {
    return (
      typeof e === 'object' &&
      e !== null &&
      'code' in e &&
      (e as { code?: string }).code === 'P2002'
    );
  }
}
