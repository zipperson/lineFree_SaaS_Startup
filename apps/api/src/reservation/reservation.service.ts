import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ReservationStatus } from '../generated/prisma/enums.js';
import { NotificationService } from '../notification/notification.service.js';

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
  ) {}

  /**
   * Build a UTC Date from a YYYY-MM-DD date and a minute-of-day offset.
   * We treat wall-clock times as UTC to keep slot math timezone-stable for
   * the MVP (documented decision).
   */
  private slotDate(date: string, minuteOfDay: number): Date {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0) + minuteOfDay * 60_000);
  }

  private dayOfWeekUtc(date: string): number {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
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

    const dow = this.dayOfWeekUtc(date);
    const hours = resource.openingHours.find((h) => h.dayOfWeek === dow);
    if (!hours) {
      return []; // closed that day
    }

    // Day boundaries in UTC for querying existing reservations.
    const dayStart = this.slotDate(date, 0);
    const dayEnd = this.slotDate(date, 24 * 60);

    const existing = await this.prisma.reservation.findMany({
      where: {
        resourceId,
        status: ReservationStatus.BOOKED,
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
  ) {
    const resource = await this.prisma.resource.findUnique({
      where: { id: resourceId },
      include: { openingHours: true },
    });
    if (!resource || !resource.active) {
      throw new NotFoundException('Resource not found');
    }

    const start = new Date(startTimeIso);
    if (Number.isNaN(start.getTime())) {
      throw new BadRequestException('Invalid startTime');
    }

    // Validate the slot falls within opening hours and is slot-aligned.
    const dow = start.getUTCDay();
    const hours = resource.openingHours.find((h) => h.dayOfWeek === dow);
    if (!hours) {
      throw new BadRequestException('Resource is closed on that day');
    }
    const minuteOfDay = start.getUTCHours() * 60 + start.getUTCMinutes();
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
    try {
      const created = await this.prisma.reservation.create({
        data: {
          resourceId,
          businessId: resource.businessId,
          customerId,
          startTime: start,
          endTime: end,
          status: ReservationStatus.BOOKED,
        },
      });
      void this.notifications.notifyReservationConfirmed(
        customerId,
        resource.name,
        created.startTime.toISOString(),
      );
      return created;
    } catch (e: unknown) {
      if (this.isUniqueViolation(e)) {
        // If the existing row is cancelled, allow rebooking by updating it.
        const existing = await this.prisma.reservation.findUnique({
          where: {
            resourceId_startTime: { resourceId, startTime: start },
          },
        });
        if (existing && existing.status !== ReservationStatus.BOOKED) {
          const rebooked = await this.prisma.reservation.update({
            where: { id: existing.id },
            data: {
              customerId,
              endTime: end,
              status: ReservationStatus.BOOKED,
            },
          });
          void this.notifications.notifyReservationConfirmed(
            customerId,
            resource.name,
            rebooked.startTime.toISOString(),
          );
          return rebooked;
        }
        throw new BadRequestException('That slot is already booked');
      }
      throw e;
    }
  }

  async getMyReservations(customerId: string) {
    return this.prisma.reservation.findMany({
      where: { customerId, status: { not: ReservationStatus.CANCELLED } },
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
    if (reservation.status !== ReservationStatus.BOOKED) {
      throw new BadRequestException('Reservation is not active');
    }
    return this.prisma.reservation.update({
      where: { id: reservationId },
      data: { status: ReservationStatus.CANCELLED },
    });
  }

  // --- Staff: list a business's reservations (today/upcoming) --------------
  async listReservationsForBusiness(businessId: string) {
    return this.prisma.reservation.findMany({
      where: { businessId, status: ReservationStatus.BOOKED },
      orderBy: { startTime: 'asc' },
      include: {
        resource: { select: { id: true, name: true } },
        customer: { select: { id: true, name: true, phone: true } },
      },
    });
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
