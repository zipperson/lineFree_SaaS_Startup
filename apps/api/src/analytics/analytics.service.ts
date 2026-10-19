import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ReservationStatus,
  TicketStatus,
} from '../generated/prisma/enums.js';
import { PH_OFFSET_MINUTES, toManilaWallClock } from '../common/time.js';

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

  // "Today" and day/hour bucketing are in Philippine local time (UTC+8), so a
  // business owner sees stats aligned to their own calendar day, not UTC.

  // Start of the current PH-local day, returned as the real UTC instant.
  private startOfTodayPh(): Date {
    const { minuteOfDay } = toManilaWallClock(new Date());
    // now - minutesSinceLocalMidnight = this morning's local 00:00.
    return new Date(Date.now() - minuteOfDay * 60_000);
  }

  private daysAgoPh(days: number): Date {
    const start = this.startOfTodayPh();
    return new Date(start.getTime() - days * 24 * 60 * 60 * 1000);
  }

  // PH-local calendar date (YYYY-MM-DD) for an instant.
  private phDateKey(instant: Date): string {
    const shifted = new Date(instant.getTime() + PH_OFFSET_MINUTES * 60_000);
    return shifted.toISOString().slice(0, 10);
  }

  // --- Live operational counts ---------------------------------------------
  async getLiveCounts(businessId: string): Promise<LiveCounts> {
    const todayStart = this.startOfTodayPh();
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
    const since = this.daysAgoPh(days - 1); // inclusive of today
    const tickets = await this.prisma.ticket.findMany({
      where: {
        businessId,
        status: TicketStatus.DONE,
        doneAt: { gte: since },
      },
      select: { doneAt: true },
    });

    // Seed every day in the range with 0 so the series is continuous.
    // Keys are PH-local calendar dates.
    const buckets = new Map<string, number>();
    for (let i = 0; i < days; i++) {
      const d = new Date(since.getTime() + i * 24 * 60 * 60 * 1000);
      buckets.set(this.phDateKey(d), 0);
    }
    for (const t of tickets) {
      if (!t.doneAt) continue;
      const key = this.phDateKey(t.doneAt);
      if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + 1);
    }

    return [...buckets.entries()]
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  // --- Peak hours (ticket creation by hour of day) -------------------------
  async getPeakHours(businessId: string, days: number): Promise<HourCount[]> {
    const since = this.daysAgoPh(days - 1);
    const tickets = await this.prisma.ticket.findMany({
      where: { businessId, createdAt: { gte: since } },
      select: { createdAt: true },
    });

    const buckets: number[] = Array.from({ length: 24 }, () => 0);
    for (const t of tickets) {
      const phHour = Math.floor(
        toManilaWallClock(t.createdAt).minuteOfDay / 60,
      );
      buckets[phHour] += 1;
    }
    return buckets.map((count, hour) => ({ hour, count }));
  }

  // --- Aggregate summary over a window (for the Daily Statistics page) -----
  async getSummary(businessId: string, days: number): Promise<StatsSummary> {
    const since = this.daysAgoPh(days - 1); // inclusive of today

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

  // --- CSV export of ticket history over a window --------------------------
  // Returns a CSV string of the business's tickets in the range, for owners to
  // download into a spreadsheet. Times rendered in PH-local wall clock.
  async exportTicketsCsv(businessId: string, days: number): Promise<string> {
    const since = this.daysAgoPh(days - 1);
    const tickets = await this.prisma.ticket.findMany({
      where: { businessId, createdAt: { gte: since } },
      orderBy: { createdAt: 'asc' },
      include: {
        customer: { select: { name: true, phone: true } },
        queue: { select: { name: true } },
        service: { select: { name: true } },
      },
    });

    const header = [
      'Ticket No.',
      'Customer',
      'Phone',
      'Queue',
      'Service',
      'Status',
      'Created',
      'Called',
      'Completed',
      'Wait (min)',
    ];

    const fmt = (d: Date | null): string => {
      if (!d) return '';
      // PH-local wall clock, ISO-like for spreadsheet friendliness.
      const shifted = new Date(d.getTime() + PH_OFFSET_MINUTES * 60_000);
      return shifted.toISOString().slice(0, 16).replace('T', ' ');
    };

    const rows = tickets.map((t) => {
      const waitMin =
        t.calledAt != null
          ? Math.max(
              0,
              Math.round(
                (t.calledAt.getTime() - t.createdAt.getTime()) / 60000,
              ),
            )
          : '';
      return [
        `Q-${t.number}`,
        t.customer?.name ?? '',
        t.customer?.phone ?? '',
        t.queue?.name ?? '',
        t.service?.name ?? '',
        t.status,
        fmt(t.createdAt),
        fmt(t.calledAt),
        fmt(t.doneAt),
        String(waitMin),
      ];
    });

    return [header, ...rows]
      .map((cols) => cols.map((c) => csvCell(c)).join(','))
      .join('\r\n');
  }
}

// Quote a CSV cell when it contains a comma, quote, or newline; double internal
// quotes per RFC 4180.
function csvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}
