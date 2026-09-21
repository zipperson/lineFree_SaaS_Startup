import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ReservationStatus,
  TicketStatus,
} from '../generated/prisma/enums.js';

export interface LiveCounts {
  waitingNow: number;
  servingNow: number; // CALLED + SERVING
  servedToday: number; // DONE today
  reservationsToday: number; // BOOKED reservations starting today
}

export interface DayCount {
  date: string; // YYYY-MM-DD
  count: number;
}

export interface HourCount {
  hour: number; // 0..23
  count: number;
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  private startOfTodayUtc(): Date {
    const now = new Date();
    return new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
  }

  private daysAgoUtc(days: number): Date {
    const start = this.startOfTodayUtc();
    return new Date(start.getTime() - days * 24 * 60 * 60 * 1000);
  }

  // --- Live operational counts ---------------------------------------------
  async getLiveCounts(businessId: string): Promise<LiveCounts> {
    const todayStart = this.startOfTodayUtc();
    const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);

    const [waitingNow, servingNow, servedToday, reservationsToday] =
      await Promise.all([
        this.prisma.ticket.count({
          where: { businessId, status: TicketStatus.WAITING },
        }),
        this.prisma.ticket.count({
          where: {
            businessId,
            status: { in: [TicketStatus.CALLED, TicketStatus.SERVING] },
          },
        }),
        this.prisma.ticket.count({
          where: {
            businessId,
            status: TicketStatus.DONE,
            doneAt: { gte: todayStart, lt: todayEnd },
          },
        }),
        this.prisma.reservation.count({
          where: {
            businessId,
            status: ReservationStatus.BOOKED,
            startTime: { gte: todayStart, lt: todayEnd },
          },
        }),
      ]);

    return { waitingNow, servingNow, servedToday, reservationsToday };
  }

  // --- Customers served per day (DONE tickets) -----------------------------
  async getServedPerDay(
    businessId: string,
    days: number,
  ): Promise<DayCount[]> {
    const since = this.daysAgoUtc(days - 1); // inclusive of today
    const tickets = await this.prisma.ticket.findMany({
      where: {
        businessId,
        status: TicketStatus.DONE,
        doneAt: { gte: since },
      },
      select: { doneAt: true },
    });

    // Seed every day in the range with 0 so the series is continuous.
    const buckets = new Map<string, number>();
    for (let i = 0; i < days; i++) {
      const d = new Date(since.getTime() + i * 24 * 60 * 60 * 1000);
      buckets.set(d.toISOString().slice(0, 10), 0);
    }
    for (const t of tickets) {
      if (!t.doneAt) continue;
      const key = t.doneAt.toISOString().slice(0, 10);
      if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + 1);
    }

    return [...buckets.entries()]
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  // --- Peak hours (ticket creation by hour of day) -------------------------
  async getPeakHours(businessId: string, days: number): Promise<HourCount[]> {
    const since = this.daysAgoUtc(days - 1);
    const tickets = await this.prisma.ticket.findMany({
      where: { businessId, createdAt: { gte: since } },
      select: { createdAt: true },
    });

    const buckets: number[] = Array.from({ length: 24 }, () => 0);
    for (const t of tickets) {
      buckets[t.createdAt.getUTCHours()] += 1;
    }
    return buckets.map((count, hour) => ({ hour, count }));
  }
}
