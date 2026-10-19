import { Injectable } from '@nestjs/common';
import { AnalyticsService } from './analytics.service.js';
import { ForecastService } from './forecast.service.js';
import { toManilaWallClock } from '../common/time.js';

export type InsightTone = 'good' | 'warn' | 'info';

export interface Insight {
  // Short machine key (stable) so the UI can icon/style it.
  kind: string;
  tone: InsightTone;
  title: string;
  detail: string;
}

export interface DailyInsights {
  generatedAt: string; // ISO
  // The ML forecast the narrative insights are built from (so the UI can show
  // both the numbers and the plain-language takeaways).
  forecast: Awaited<ReturnType<ForecastService['getDemandForecast']>>;
  insights: Insight[];
}

// A concise "today at a glance" briefing for the owner dashboard. Operational
// (live counts) + a one-line forecast headline. Works on any plan.
export interface DailyDigest {
  generatedAt: string;
  headline: string;
  waitingNow: number;
  servingNow: number;
  servedToday: number;
  reservationsToday: number;
  // Predicted busiest hour + expected daily volume (null when no history).
  peakHour: number | null;
  expectedTotal: number | null;
}

const DOW_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

function hourLabel(hour: number): string {
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h} ${ampm}`;
}

@Injectable()
export class InsightsService {
  constructor(
    private readonly analytics: AnalyticsService,
    private readonly forecast: ForecastService,
  ) {}

  /**
   * Plain-language daily insights for the business owner, derived from the ML
   * demand forecast plus recent summary stats. Deterministic and explainable —
   * every sentence traces back to a number.
   */
  async getDailyInsights(businessId: string): Promise<DailyInsights> {
    const dow = toManilaWallClock(new Date()).dayOfWeek;
    const [forecast, summary, lastWeek] = await Promise.all([
      this.forecast.getDemandForecast(businessId),
      this.analytics.getSummary(businessId, 7),
      this.analytics.getSummary(businessId, 14),
    ]);

    const insights: Insight[] = [];

    // 1) Predicted busiest window today (the headline ML takeaway).
    if (forecast.peakHour !== null && forecast.expectedTotal >= 1) {
      insights.push({
        kind: 'peak_today',
        tone: 'info',
        title: `Busiest around ${hourLabel(forecast.peakHour)} today`,
        detail: `Based on your ${DOW_NAMES[dow]} history, expect your heaviest demand near ${hourLabel(
          forecast.peakHour,
        )} (~${forecast.hours[forecast.peakHour].expected} customers that hour). Consider extra staff then.`,
      });

      // Quiet windows — good for breaks / restocking.
      const quiet = forecast.hours
        .filter((h) => h.level === 'quiet' && h.expected > 0)
        .map((h) => h.hour);
      if (quiet.length > 0) {
        const span = `${hourLabel(quiet[0])}–${hourLabel(quiet[quiet.length - 1] + 1)}`;
        insights.push({
          kind: 'quiet_window',
          tone: 'good',
          title: 'Expected quiet stretch',
          detail: `Demand looks light around ${span}. A good window for breaks, restocking, or admin work.`,
        });
      }
    } else {
      insights.push({
        kind: 'need_more_data',
        tone: 'info',
        title: 'Still learning your patterns',
        detail:
          'Once you have a couple of weeks of queue activity, LineFree will forecast your busiest hours and expected waits for each day.',
      });
    }

    // 2) Predicted wait.
    if (forecast.predictedWaitMinutes !== null) {
      const w = forecast.predictedWaitMinutes;
      insights.push({
        kind: 'predicted_wait',
        tone: w >= 30 ? 'warn' : 'good',
        title: `Typical wait ~${w} min`,
        detail:
          w >= 30
            ? `Recent customers waited about ${w} minutes before being called. Long waits raise no-shows — consider adding a server at peak or enabling reservations.`
            : `Recent customers were called within about ${w} minutes — a healthy wait.`,
      });
    }

    // 3) No-show rate + trend (this week vs the prior week).
    if (summary.totalResolved >= 5) {
      const noShowPct = Math.round(
        (summary.noShowCount / summary.totalResolved) * 100,
      );
      // Prior week derived from the 14-day window minus the last 7.
      const priorResolved = lastWeek.totalResolved - summary.totalResolved;
      const priorNoShow = lastWeek.noShowCount - summary.noShowCount;
      const priorPct =
        priorResolved > 0
          ? Math.round((priorNoShow / priorResolved) * 100)
          : null;
      const trend =
        priorPct === null
          ? ''
          : noShowPct > priorPct
            ? ` — up from ${priorPct}% last week`
            : noShowPct < priorPct
              ? ` — down from ${priorPct}% last week`
              : ' — steady vs last week';
      insights.push({
        kind: 'no_show_rate',
        tone: noShowPct >= 15 ? 'warn' : 'good',
        title: `No-show rate ${noShowPct}%${priorPct !== null && noShowPct > priorPct ? ' ↑' : ''}`,
        detail:
          noShowPct >= 15
            ? `${noShowPct}% of resolved tickets this week were no-shows${trend}. The no-show cooldown is active; reminders at call time also help.`
            : `A healthy ${noShowPct}% no-show rate this week${trend}.`,
      });
    }

    // 4) Week-over-week demand change (volume trend).
    const priorServed = lastWeek.servedCount - summary.servedCount;
    if (priorServed > 0) {
      const change = Math.round(
        ((summary.servedCount - priorServed) / priorServed) * 100,
      );
      if (Math.abs(change) >= 10) {
        insights.push({
          kind: 'volume_trend',
          tone: change > 0 ? 'good' : 'warn',
          title: `Served customers ${change > 0 ? 'up' : 'down'} ${Math.abs(change)}% WoW`,
          detail: `You served ${summary.servedCount} this week vs ${priorServed} the week before (${change > 0 ? '+' : ''}${change}%).`,
        });
      }
    }

    // 5) Completion-rate callout when low.
    if (summary.totalResolved >= 10 && summary.completionRate < 0.7) {
      insights.push({
        kind: 'low_completion',
        tone: 'warn',
        title: `Only ${Math.round(summary.completionRate * 100)}% completed`,
        detail: `${Math.round(
          summary.completionRate * 100,
        )}% of tickets were completed; the rest were cancelled or no-shows. Shorter waits and call-time reminders usually lift this.`,
      });
    }

    return {
      generatedAt: new Date().toISOString(),
      forecast,
      insights,
    };
  }

  /**
   * A short "today at a glance" briefing for the owner dashboard: live
   * operational counts plus a one-line forecast headline. Unlike full
   * insights, this works on any plan (it's operational, not analytics).
   */
  async getDailyDigest(businessId: string): Promise<DailyDigest> {
    const [counts, forecast] = await Promise.all([
      this.analytics.getLiveCounts(businessId),
      this.forecast.getDemandForecast(businessId),
    ]);

    const peakHour = forecast.peakHour;
    const expectedTotal =
      forecast.sampleTickets > 0 ? forecast.expectedTotal : null;

    // Compose a single human headline from whatever signal we have.
    let headline: string;
    if (counts.waitingNow > 0) {
      headline = `${counts.waitingNow} customer${
        counts.waitingNow === 1 ? '' : 's'
      } waiting right now`;
      if (counts.servingNow > 0) {
        headline += `, ${counts.servingNow} being served`;
      }
      headline += '.';
    } else if (peakHour !== null && expectedTotal !== null) {
      headline = `Quiet so far. Expect your busiest stretch near ${hourLabel(
        peakHour,
      )} today (~${expectedTotal} customers).`;
    } else {
      headline = 'No one waiting yet today.';
    }

    return {
      generatedAt: new Date().toISOString(),
      headline,
      waitingNow: counts.waitingNow,
      servingNow: counts.servingNow,
      servedToday: counts.servedToday,
      reservationsToday: counts.reservationsToday,
      peakHour,
      expectedTotal,
    };
  }
}
