import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { TicketStatus } from '../generated/prisma/enums.js';
import { toManilaWallClock } from '../common/time.js';

// ---------------------------------------------------------------------------
// Lightweight, dependency-free demand forecasting trained on each business's
// own ticket history. The model is a day-of-week x hour seasonal average with
// exponential RECENCY WEIGHTING (recent weeks count more than old ones), which
// is the same seasonal-smoothing family as Holt-Winters — appropriate for
// short, spiky SME time series and fully explainable. Everything runs in
// Philippine local time to match the rest of analytics.
// ---------------------------------------------------------------------------

export interface HourForecast {
  hour: number; // 0..23 (PH local)
  expected: number; // predicted tickets in that hour, today
  level: 'quiet' | 'normal' | 'busy'; // relative to this business's own mean
}

export interface DemandForecast {
  dayOfWeek: number; // 0=Sun..6=Sat (the day being predicted; default today)
  basedOnDays: number; // size of the history window used to train
  sampleTickets: number; // how many tickets informed the model
  confidence: 'low' | 'medium' | 'high'; // from sample size + coverage
  hours: HourForecast[]; // 24 entries
  peakHour: number | null; // hour with the highest expected demand
  expectedTotal: number; // sum of expected across the day
  predictedWaitMinutes: number | null; // EWMA of recent realized waits
}

// Half-life (in weeks) for recency weighting: a data point N weeks old counts
// 0.5^(N / HALF_LIFE). ~3 weeks means last week dominates but a month of
// history still contributes.
const RECENCY_HALF_LIFE_WEEKS = 3;
// EWMA smoothing for the wait predictor (higher = reacts faster to recent).
const WAIT_EWMA_ALPHA = 0.3;

@Injectable()
export class ForecastService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Forecast expected ticket demand per hour for a given PH-local day-of-week
   * (defaults to today), learned from the last `trainingDays` of tickets.
   */
  async getDemandForecast(
    businessId: string,
    trainingDays = 56, // ~8 weeks of history
    targetDow?: number,
  ): Promise<DemandForecast> {
    const since = new Date(Date.now() - trainingDays * 24 * 60 * 60 * 1000);
    const dow =
      targetDow ?? toManilaWallClock(new Date()).dayOfWeek;

    // Train on ticket CREATION times (when demand arrives), all statuses —
    // a ticket represents demand regardless of how it resolved.
    const tickets = await this.prisma.ticket.findMany({
      where: { businessId, createdAt: { gte: since } },
      select: { createdAt: true },
    });

    // Accumulate recency-weighted counts into a [dow][hour] grid, and track
    // how many distinct (week,dow) samples we saw per cell so we can average
    // to a per-occurrence expectation rather than a raw sum.
    const now = Date.now();
    const weightSum: number[][] = grid7x24();
    const weightedCount: number[][] = grid7x24();
    // Distinct calendar days observed per dow (weighted), i.e. how many
    // Mondays' worth of data we have — used to turn totals into per-day means.
    const dayWeight: number[] = new Array(7).fill(0);
    const seenDay = new Set<string>();

    for (const t of tickets) {
      const { dayOfWeek, minuteOfDay } = toManilaWallClock(t.createdAt);
      const hour = Math.floor(minuteOfDay / 60);
      const weeksAgo =
        (now - t.createdAt.getTime()) / (7 * 24 * 60 * 60 * 1000);
      const w = Math.pow(0.5, weeksAgo / RECENCY_HALF_LIFE_WEEKS);
      weightedCount[dayOfWeek][hour] += w;
      weightSum[dayOfWeek][hour] += 1;

      // Count each distinct PH calendar day once, toward its dow's weight.
      const shifted = new Date(t.createdAt.getTime() + 8 * 60 * 60_000);
      const dayKey = shifted.toISOString().slice(0, 10);
      if (!seenDay.has(dayKey)) {
        seenDay.add(dayKey);
        dayWeight[dayOfWeek] += w;
      }
    }

    // Expected per-hour demand for the target dow = weighted total in that
    // cell / weighted number of that-dow days observed. If we've seen, say,
    // ~4 weighted Mondays and 8 tickets at 10am across them, expect ~2.
    const divisor = dayWeight[dow] > 0 ? dayWeight[dow] : 1;
    const expectedByHour = weightedCount[dow].map((c) => c / divisor);

    const expectedTotal = round1(
      expectedByHour.reduce((s, x) => s + x, 0),
    );
    const mean =
      expectedByHour.filter((x) => x > 0).length > 0
        ? expectedTotal /
          Math.max(1, expectedByHour.filter((x) => x > 0).length)
        : 0;

    const hours: HourForecast[] = expectedByHour.map((expected, hour) => ({
      hour,
      expected: round1(expected),
      level:
        expected <= mean * 0.5
          ? 'quiet'
          : expected >= mean * 1.5
            ? 'busy'
            : 'normal',
    }));

    // Peak hour = max expected (null if the day has no signal).
    let peakHour: number | null = null;
    let peakVal = 0;
    for (const h of hours) {
      if (h.expected > peakVal) {
        peakVal = h.expected;
        peakHour = h.hour;
      }
    }

    const sampleTickets = tickets.length;
    const confidence: DemandForecast['confidence'] =
      sampleTickets >= 200 && dayWeight[dow] >= 3
        ? 'high'
        : sampleTickets >= 50
          ? 'medium'
          : 'low';

    const predictedWaitMinutes = await this.predictWaitMinutes(
      businessId,
      since,
    );

    return {
      dayOfWeek: dow,
      basedOnDays: trainingDays,
      sampleTickets,
      confidence,
      hours,
      peakHour,
      expectedTotal,
      predictedWaitMinutes,
    };
  }

  /**
   * Predict today's likely wait (minutes) as an EWMA over recently served
   * tickets' realized waits (calledAt - createdAt), most-recent weighted most.
   * Returns null when there isn't enough signal.
   */
  private async predictWaitMinutes(
    businessId: string,
    since: Date,
  ): Promise<number | null> {
    const served = await this.prisma.ticket.findMany({
      where: {
        businessId,
        status: TicketStatus.DONE,
        doneAt: { gte: since },
        calledAt: { not: null },
      },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true, calledAt: true },
    });
    let ewma: number | null = null;
    let n = 0;
    for (const t of served) {
      if (!t.calledAt) continue;
      const mins = (t.calledAt.getTime() - t.createdAt.getTime()) / 60000;
      if (mins < 0) continue;
      ewma = ewma === null ? mins : WAIT_EWMA_ALPHA * mins + (1 - WAIT_EWMA_ALPHA) * ewma;
      n += 1;
    }
    if (ewma === null || n < 5) return null; // too little signal
    return Math.round(ewma);
  }
}

function grid7x24(): number[][] {
  return Array.from({ length: 7 }, () => new Array(24).fill(0));
}
function round1(x: number): number {
  return Math.round(x * 10) / 10;
}
