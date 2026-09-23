'use client';

import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import {
  getBusinessReservations,
  getLiveCounts,
  getPeakHours,
  getServedPerDay,
} from '@/lib/dashboard-api';
import { BarChart, type BarDatum } from '@/components/bar-chart';
import type {
  BusinessReservation,
  DayCount,
  HourCount,
  LiveCounts,
} from '@/lib/types';

function formatSlot(iso: string): string {
  // Times are UTC wall-clock (see API contract). Display as UTC to match.
  const d = new Date(iso);
  return d.toLocaleString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function ReservationsPage() {
  const [live, setLive] = useState<LiveCounts | null>(null);
  const [served, setServed] = useState<DayCount[]>([]);
  const [peak, setPeak] = useState<HourCount[]>([]);
  const [reservations, setReservations] = useState<BusinessReservation[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      getLiveCounts(),
      getServedPerDay(7),
      getPeakHours(7),
      getBusinessReservations(),
    ])
      .then(([l, s, p, r]) => {
        setLive(l);
        setServed(s);
        setPeak(p);
        setReservations(r);
      })
      .catch((e) =>
        setError(e instanceof ApiError ? e.message : 'Failed to load data'),
      );
  }, []);

  const servedData: BarDatum[] = served.map((d) => ({
    // MM-DD label
    label: d.date.slice(5),
    value: d.count,
  }));
  const peakData: BarDatum[] = peak.map((h) => ({
    label: String(h.hour),
    value: h.count,
  }));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          Reservations &amp; analytics
        </h1>
        <p className="mt-1 text-sm text-zinc-500">
          Today at a glance, recent trends, and upcoming bookings.
        </p>
      </div>

      {error && (
        <p className="rounded-md bg-red-50 dark:bg-red-950 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      {/* Live count cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Waiting now" value={live?.waitingNow} />
        <StatCard label="Being served" value={live?.servingNow} />
        <StatCard label="Served today" value={live?.servedToday} />
        <StatCard
          label="Reservations today"
          value={live?.reservationsToday}
        />
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5">
          <h2 className="text-sm font-medium text-zinc-900 dark:text-zinc-50">
            Customers served (last 7 days)
          </h2>
          <div className="mt-4">
            <BarChart data={servedData} />
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5">
          <h2 className="text-sm font-medium text-zinc-900 dark:text-zinc-50">
            Peak hours (tickets by hour, UTC)
          </h2>
          <div className="mt-4">
            <BarChart data={peakData} />
          </div>
        </div>
      </div>

      {/* Upcoming reservations */}
      <div>
        <h2 className="text-lg font-medium text-zinc-900 dark:text-zinc-50">
          Upcoming reservations
        </h2>
        <p className="mt-1 text-xs text-zinc-400">
          Read-only view. Customers manage cancellations from the mobile app.
        </p>
        <div className="mt-3 overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 dark:bg-zinc-900 text-left text-xs uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="px-4 py-2 font-medium">Resource</th>
                <th className="px-4 py-2 font-medium">Customer</th>
                <th className="px-4 py-2 font-medium">Time (UTC)</th>
                <th className="px-4 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {reservations.length === 0 && (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-6 text-center text-zinc-500"
                  >
                    No upcoming reservations.
                  </td>
                </tr>
              )}
              {reservations.map((r) => (
                <tr key={r.id} className="bg-white dark:bg-zinc-950">
                  <td className="px-4 py-3 text-zinc-900 dark:text-zinc-100">
                    {r.resource.name}
                  </td>
                  <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                    {r.customer.name || r.customer.phone}
                  </td>
                  <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                    {formatSlot(r.startTime)}
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-green-100 dark:bg-green-950 px-2 py-0.5 text-xs text-green-700 dark:text-green-300">
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value?: number }) {
  return (
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
        {value ?? '—'}
      </p>
    </div>
  );
}
