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

export interface ServiceBreakdownRow {
  serviceId: string | null;
  name: string;
  count: number; // DONE tickets attributed to this service's queues
}

export interface StatsSummary {
  days: number;
  servedCount: number; // DONE tickets in range
  noShowCount: number; // NO_SHOW tickets in range
  cancelledCount: number; // CANCELLED tickets in range
  totalResolved: number; // DONE + NO_SHOW + CANCELLED
  completionRate: number; // servedCount / totalResolved (0..1), 0 if none
  avgWaitMinutes: number; // avg (calledAt - createdAt) over served tickets
  serviceBreakdown: ServiceBreakdownRow[];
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

  // --- Aggregate summary over a window (for the Daily Statistics page) -----
  async getSummary(businessId: string, days: number): Promise<StatsSummary> {
    const since = this.daysAgoUtc(days - 1); // inclusive of today

    // Pull resolved tickets in the window with the fields we need. Resolution
    // time is doneAt for DONE/NO_SHOW; CANCELLED tickets use updatedAt.
    const [served, noShow, cancelled] = await Promise.all([
      this.prisma.ticket.findMany({
        where: {
          businessId,
          status: TicketStatus.DONE,
          doneAt: { gte: since },
        },
        select: {
          createdAt: true,
          calledAt: true,
          queue: { select: { serviceId: true, service: { select: { name: true } }, name: true } },
        },
      }),
      this.prisma.ticket.count({
        where: {
          businessId,
          status: TicketStatus.NO_SHOW,
          doneAt: { gte: since },
        },
      }),
      this.prisma.ticket.count({
        where: {
          businessId,
          status: TicketStatus.CANCELLED,
          updatedAt: { gte: since },
        },
      }),
    ]);

    const servedCount = served.length;
    const totalResolved = servedCount + noShow + cancelled;
    const completionRate =
      totalResolved > 0 ? servedCount / totalResolved : 0;

    // Average wait = time from ticket creation to being called, over served
    // tickets that were actually called.
    let waitSum = 0;
    let waitN = 0;
    for (const t of served) {
      if (t.calledAt) {
        const mins = (t.calledAt.getTime() - t.createdAt.getTime()) / 60000;
        if (mins >= 0) {
          waitSum += mins;
          waitN += 1;
        }
      }
    }
    const avgWaitMinutes = waitN > 0 ? Math.round(waitSum / waitN) : 0;

    // Service breakdown: DONE tickets grouped by the queue's service.
    const byService = new Map<string, ServiceBreakdownRow>();
    for (const t of served) {
      const serviceId = t.queue.serviceId ?? null;
      const name = t.queue.service?.name ?? t.queue.name ?? 'Unassigned';
      const key = serviceId ?? `queue:${name}`;
      const existing = byService.get(key);
      if (existing) existing.count += 1;
      else byService.set(key, { serviceId, name, count: 1 });
    }
    const serviceBreakdown = [...byService.values()].sort(
      (a, b) => b.count - a.count,
    );

    return {
      days,
      servedCount,
      noShowCount: noShow,
      cancelledCount: cancelled,
      totalResolved,
      completionRate,
      avgWaitMinutes,
      serviceBreakdown,
    };
  }
}
