'use client';

import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ApiError } from '@/lib/api';
import {
  downloadTicketsCsv,
  getDailyInsights,
  getPeakHours,
  getStatsSummary,
} from '@/lib/dashboard-api';
import { ACTIVITY_CATEGORIES, getActivityLogs } from '@/lib/activity-api';
import { useBusinessName, usePlanLimits } from '@/lib/use-business';
import { useAuth } from '@/lib/auth-context';
import { Card, PageHeader, Reveal } from '@/components/ui';
import type {
  ActivityLogEntry,
  DailyInsights,
  HourCount,
  StatsSummary,
} from '@/lib/types';

const RANGES = [
  { label: 'Today', days: 1 },
  { label: '7 days', days: 7 },
  { label: '30 days', days: 30 },
];

const LOG_FILTERS = ['All', ...ACTIVITY_CATEGORIES] as const;

export default function StatisticsPage() {
  const businessName = useBusinessName();
  const { account } = useAuth();
  const isOwner = account?.role === 'OWNER';
  const { limits, ready: planReady } = usePlanLimits();
  const canStats = limits?.statistics ?? false;
  const canForecast = limits?.forecast ?? false;
  const canInsights = limits?.insights ?? false;
  const [days, setDays] = useState(7);
  const [summary, setSummary] = useState<StatsSummary | null>(null);
  const [hours, setHours] = useState<HourCount[]>([]);
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);
  const [logCategory, setLogCategory] = useState<string>('All');
  const [insights, setInsights] = useState<DailyInsights | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!planReady || !canStats) return; // gated by plan — don't fetch
    setError(null);
    Promise.all([getStatsSummary(days), getPeakHours(days)])
      .then(([s, h]) => {
        setSummary(s);
        setHours(h);
      })
      .catch((e) =>
        setError(e instanceof ApiError ? e.message : 'Failed to load stats'),
      );
  }, [days, planReady, canStats]);

  // ML forecast + daily insights (independent of the range selector — always
  // "today" + recent history). Only fetched when the plan includes insights.
  useEffect(() => {
    if (!planReady || !canInsights) return;
    getDailyInsights()
      .then(setInsights)
      .catch(() => {
        /* non-fatal: the page still renders the rest of the stats */
      });
  }, [planReady, canInsights]);

  // Owner-only activity log.
  useEffect(() => {
    if (!isOwner) return;
    getActivityLogs(100, logCategory)
      .then(setLogs)
      .catch(() => {
        /* non-owners get 403; ignore */
      });
  }, [isOwner, logCategory]);

  const completionPct = summary
    ? Math.round(summary.completionRate * 100)
    : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daily Statistics"
        subtitle="Analyze walk-ins, busiest hours, and service performance."
        businessName={businessName ?? undefined}
      />

      {/* Range selector + export */}
      <div className="flex flex-wrap items-center gap-2">
        {RANGES.map((r) => (
          <button
            key={r.days}
            onClick={() => setDays(r.days)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium ${
              days === r.days
                ? 'bg-[var(--accent)] text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {r.label}
          </button>
        ))}
        {canStats && (
          <button
            onClick={async () => {
              try {
                await downloadTicketsCsv(days);
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Export failed');
              }
            }}
            className="ml-auto rounded-full border border-slate-200 bg-white px-4 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            ⬇ Export CSV
          </button>
        )}
      </div>

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {/* Historical statistics are gated on the plan. */}
      {planReady && !canStats && (
        <LockCard
          title="Business statistics are a paid feature"
          detail="Upgrade your plan to see customers served, busiest hours, service breakdown, and outcome summaries. Live queue counts stay available on every plan."
        />
      )}

      {canStats && (
        <>
          {/* Stat cards */}
          <Reveal index={0} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Customers Served"
              value={summary ? String(summary.servedCount) : '—'}
            />
            <StatCard
              label="Avg. Wait Time"
              value={summary ? `${summary.avgWaitMinutes} min` : '—'}
            />
            <StatCard
              label="No-Show Count"
              value={summary ? String(summary.noShowCount) : '—'}
            />
            <StatCard
              label="Completion Rate"
              value={summary ? `${completionPct}%` : '—'}
            />
          </Reveal>

          {/* AI insights + ML demand forecast (Medium+). */}
          {canInsights && insights && (
            <Reveal index={1}>
              <InsightsCard data={insights} />
            </Reveal>
          )}
          {canStats && !canForecast && (
            <LockCard
              title="Unlock AI forecasts & daily insights"
              detail="Upgrade to the Medium plan to add machine-learning demand forecasts, expected-wait prediction, and plain-language daily insights."
            />
          )}

          {/* Busiest hours */}
          <Reveal index={1}>
          <Card>
            <h2 className="mb-4 text-lg font-semibold text-slate-900">
              Busiest Hours
            </h2>
            <HoursChart hours={hours} />
          </Card>
          </Reveal>

          <Reveal index={2} className="grid gap-6 lg:grid-cols-2">
            {/* Service breakdown */}
            <Card>
              <h2 className="mb-4 text-lg font-semibold text-slate-900">
                Service Breakdown
              </h2>
              <ServiceBreakdown summary={summary} />
            </Card>

            {/* Outcome summary */}
            <Card>
              <h2 className="mb-4 text-lg font-semibold text-slate-900">
                Outcome Summary
              </h2>
              <OutcomeSummary summary={summary} />
            </Card>
          </Reveal>
        </>
      )}

      {/* Activity log (owner only) */}
      {isOwner && (
        <Reveal index={3}>
        <Card>
          <h2 className="mb-1 text-lg font-semibold text-slate-900">
            Activity Log
          </h2>
          <p className="mb-3 text-xs text-slate-400">
            Recent reservation, service, walk-in, and complaint events.
          </p>
          <div
            className="mb-4 flex flex-wrap gap-2"
            role="group"
            aria-label="Filter activity log by category"
          >
            {LOG_FILTERS.map((c) => (
              <button
                key={c}
                onClick={() => setLogCategory(c)}
                aria-pressed={logCategory === c}
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  logCategory === c
                    ? 'bg-[var(--accent)] text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
          <ActivityLog logs={logs} category={logCategory} />
        </Card>
        </Reveal>
      )}
    </div>
  );
}

function ActivityLog({
  logs,
  category,
}: {
  logs: ActivityLogEntry[];
  category: string;
}) {
  if (logs.length === 0) {
    return (
      <p className="text-sm text-slate-400">
        {category === 'All'
          ? 'No activity recorded yet.'
          : `No ${category} activity recorded yet.`}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-slate-50">
      {logs.map((l) => (
        <li key={l.id} className="flex items-start gap-3 py-2.5">
          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]" />
          <div className="min-w-0 flex-1">
            <p className="text-sm text-slate-700">{l.message}</p>
            <p className="text-xs text-slate-400">
              {l.category} · {l.actor ? `${l.actor} · ` : ''}
              {formatLogTime(l.createdAt)}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-500">
            {l.action.replace(/_/g, ' ')}
          </span>
        </li>
      ))}
    </ul>
  );
}

function formatLogTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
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
  return `${h}${ampm}`;
}

// AI insights + ML demand forecast. The narrative insights come from the
// model + recent stats; the mini bar chart shows the predicted per-hour demand
// for today (the model's actual output).
function InsightsCard({ data }: { data: DailyInsights }) {
  const { forecast, insights } = data;
  const maxExpected = Math.max(1, ...forecast.hours.map((h) => h.expected));
  // Only show hours with any predicted demand, to keep the chart readable.
  const active = forecast.hours.filter((h) => h.expected > 0);

  const toneCls: Record<string, string> = {
    good: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    warn: 'bg-amber-50 text-amber-700 ring-amber-200',
    info: 'bg-[var(--accent)]/5 text-[var(--accent)] ring-[var(--accent)]/20',
  };

  return (
    <Card>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-slate-900">
          AI Insights &amp; Forecast
        </h2>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium capitalize text-slate-500">
          {forecast.confidence} confidence ·{' '}
          {DOW_NAMES[forecast.dayOfWeek]}
        </span>
      </div>
      <p className="mb-4 text-xs text-slate-400">
        Predicted from {forecast.sampleTickets} recent tickets over the last{' '}
        {forecast.basedOnDays} days, learned per weekday and hour.
      </p>

      {/* Narrative insights */}
      {insights.length > 0 ? (
        <div className="space-y-2">
          {insights.map((ins, i) => (
            <div
              key={`${ins.kind}-${i}`}
              className={`rounded-xl px-3 py-2.5 ring-1 ${
                toneCls[ins.tone] ?? toneCls.info
              }`}
            >
              <p className="text-sm font-semibold">{ins.title}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                {ins.detail}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate-400">
          Not enough history yet to generate insights.
        </p>
      )}

      {/* Forecast mini chart: predicted demand per hour today */}
      {active.length > 0 && (
        <div className="mt-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
            Predicted demand today
            {forecast.predictedWaitMinutes !== null && (
              <span className="ml-2 font-normal normal-case text-slate-400">
                · typical wait ~{forecast.predictedWaitMinutes} min
              </span>
            )}
          </p>
          <div className="flex h-28 items-end gap-[3px]">
            {forecast.hours.map((h) => {
              const isPeak = h.hour === forecast.peakHour;
              return (
                <div
                  key={h.hour}
                  className="flex h-full flex-1 flex-col items-stretch justify-end"
                  title={`${hourLabel(h.hour)}: ~${h.expected} expected`}
                >
                  <div
                    className={`w-full rounded-t ${
                      isPeak ? 'bg-[var(--accent)]' : 'bg-[var(--accent)]/40'
                    }`}
                    style={{
                      height: `${(h.expected / maxExpected) * 100}%`,
                      minHeight: h.expected > 0 ? '3px' : '0',
                    }}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-1 flex gap-[3px]">
            {forecast.hours.map((h) => (
              <div
                key={h.hour}
                className="flex-1 text-center text-[9px] text-slate-400"
              >
                {h.hour % 3 === 0 ? hourLabel(h.hour) : ''}
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

// An "upgrade to unlock" placeholder shown where a plan-gated feature would be.
function LockCard({ title, detail }: { title: string; detail: string }) {
  return (
    <Card className="border-dashed">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 text-lg" aria-hidden>
          🔒
        </span>
        <div className="min-w-0">
          <p className="font-semibold text-slate-800">{title}</p>
          <p className="mt-1 text-sm text-slate-500">{detail}</p>
          <p className="mt-2 text-xs text-slate-400">
            Plan changes are handled by LineFree — contact us to upgrade.
          </p>
        </div>
      </div>
    </Card>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-2 text-3xl font-bold tabular-nums tracking-tight text-slate-900">{value}</p>
    </Card>
  );
}

function HoursChart({ hours }: { hours: HourCount[] }) {
  const max = Math.max(1, ...hours.map((h) => h.count));
  const hasData = hours.some((h) => h.count > 0);
  // Show a compact label every 3 hours to avoid clutter.
  return (
    <div>
      <div className="flex h-44 items-end gap-[3px]">
        {hours.map((h) => (
          <div
            key={h.hour}
            className="flex h-full flex-1 flex-col items-stretch justify-end"
            title={`${formatHour(h.hour)}: ${h.count}`}
          >
            <motion.div
              className="w-full rounded-t bg-[var(--accent)]"
              style={{ minHeight: h.count > 0 ? '4px' : '0' }}
              initial={{ height: 0 }}
              // Percentage height resolves against the full-height column
              // (h-full); the tallest hour reaches the top of the chart.
              animate={{ height: `${(h.count / max) * 100}%` }}
              transition={{
                type: 'spring',
                bounce: 0.15,
                duration: 0.5,
                delay: Math.min(h.hour * 0.012, 0.3),
              }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-[3px]">
        {hours.map((h) => (
          <div
            key={h.hour}
            className="flex-1 text-center text-[9px] text-slate-400"
          >
            {h.hour % 3 === 0 ? formatHour(h.hour) : ''}
          </div>
        ))}
      </div>
      {!hasData && (
        <p className="mt-2 text-center text-xs text-slate-400">
          No ticket activity in this range.
        </p>
      )}
    </div>
  );
}

function ServiceBreakdown({ summary }: { summary: StatsSummary | null }) {
  if (!summary || summary.serviceBreakdown.length === 0) {
    return (
      <p className="text-sm text-slate-400">No served tickets in this range.</p>
    );
  }
  const total = summary.serviceBreakdown.reduce((s, r) => s + r.count, 0);
  return (
    <div className="space-y-3">
      {summary.serviceBreakdown.map((r) => {
        const pct = total > 0 ? Math.round((r.count / total) * 100) : 0;
        return (
          <div key={r.serviceId ?? r.name}>
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-700">{r.name}</span>
              <span className="text-slate-400">
                {r.count} · {pct}%
              </span>
            </div>
            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <motion.div
                className="h-full rounded-full bg-[var(--accent)]"
                initial={{ width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{ type: 'spring', bounce: 0, duration: 0.5 }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function OutcomeSummary({ summary }: { summary: StatsSummary | null }) {
  if (!summary || summary.totalResolved === 0) {
    return (
      <p className="text-sm text-slate-400">
        No completed, no-show, or cancelled tickets in this range.
      </p>
    );
  }
  const rows = [
    { label: 'Completed', count: summary.servedCount, color: 'bg-emerald-500' },
    { label: 'No-Show', count: summary.noShowCount, color: 'bg-red-400' },
    { label: 'Cancelled', count: summary.cancelledCount, color: 'bg-slate-400' },
  ];
  const total = summary.totalResolved;
  return (
    <div className="space-y-4">
      {/* Stacked bar */}
      <div className="flex h-4 w-full overflow-hidden rounded-full bg-slate-100">
        {rows.map(
          (r) =>
            r.count > 0 && (
              <div
                key={r.label}
                className={r.color}
                style={{ width: `${(r.count / total) * 100}%` }}
                title={`${r.label}: ${r.count}`}
              />
            ),
        )}
      </div>
      <div className="space-y-2">
        {rows.map((r) => {
          const pct = Math.round((r.count / total) * 100);
          return (
            <div
              key={r.label}
              className="flex items-center justify-between text-sm"
            >
              <span className="flex items-center gap-2 text-slate-700">
                <span className={`h-2.5 w-2.5 rounded-full ${r.color}`} />
                {r.label}
              </span>
              <span className="text-slate-400">
                {r.count} · {pct}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function formatHour(hour: number): string {
  const ampm = hour >= 12 ? 'p' : 'a';
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}${ampm}`;
}
