'use client';

import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ApiError } from '@/lib/api';
import {
  getPeakHours,
  getStatsSummary,
} from '@/lib/dashboard-api';
import { ACTIVITY_CATEGORIES, getActivityLogs } from '@/lib/activity-api';
import { useBusinessName } from '@/lib/use-business';
import { useAuth } from '@/lib/auth-context';
import { Card, PageHeader, Reveal } from '@/components/ui';
import type { ActivityLogEntry, HourCount, StatsSummary } from '@/lib/types';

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
  const [days, setDays] = useState(7);
  const [summary, setSummary] = useState<StatsSummary | null>(null);
  const [hours, setHours] = useState<HourCount[]>([]);
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);
  const [logCategory, setLogCategory] = useState<string>('All');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    Promise.all([getStatsSummary(days), getPeakHours(days)])
      .then(([s, h]) => {
        setSummary(s);
        setHours(h);
      })
      .catch((e) =>
        setError(e instanceof ApiError ? e.message : 'Failed to load stats'),
      );
  }, [days]);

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

      {/* Range selector */}
      <div className="flex gap-2">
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
      </div>

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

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
