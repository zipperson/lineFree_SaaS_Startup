'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '@/lib/api';
import { getLiveCounts } from '@/lib/dashboard-api';
import { getQueueDetail, listQueues } from '@/lib/queue-api';
import {
  acceptReservation,
  denyReservation,
  listBusinessReservations,
} from '@/lib/reservation-api';
import { useBusinessName } from '@/lib/use-business';
import { usePoll } from '@/lib/use-poll';
import {
  Card,
  GhostButton,
  PageHeader,
  PrimaryButton,
  StatusPill,
} from '@/components/ui';
import type {
  BusinessReservation,
  LiveCounts,
  QueueSummary,
  TicketWithCustomer,
} from '@/lib/types';

interface QueueBundle {
  queue: QueueSummary;
  waiting: TicketWithCustomer[];
  active: TicketWithCustomer[];
  serviceName: string;
}

function minutesSince(iso: string): number {
  if (!iso) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${m.toString().padStart(2, '0')} ${ampm}`;
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  });
}

function customerLabel(r: BusinessReservation): string {
  if (r.customer) return r.customer.name || r.customer.phone;
  return r.guestName || 'Walk-in';
}

/**
 * Live Dashboard overview: shows incoming queues AND reservations together,
 * with drill-down into the dedicated Live Queues / Live Reservations pages.
 */
export default function LiveOverviewPage() {
  const businessName = useBusinessName();
  const [counts, setCounts] = useState<LiveCounts | null>(null);
  const [bundles, setBundles] = useState<QueueBundle[]>([]);
  const [reservations, setReservations] = useState<BusinessReservation[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    Promise.all([getLiveCounts(), listQueues(), listBusinessReservations()])
      .then(async ([c, queues, res]) => {
        setCounts(c);
        setReservations(res);
        // Pull each queue's detail so we can show who is actually waiting.
        const details = await Promise.all(
          queues.map(async (q) => {
            try {
              const d = await getQueueDetail(q.id);
              const tickets = d.tickets ?? [];
              return {
                queue: q,
                waiting: tickets
                  .filter((t) => t.status === 'WAITING')
                  .sort((a, b) => a.position - b.position),
                active: tickets.filter(
                  (t) => t.status === 'CALLED' || t.status === 'SERVING',
                ),
                serviceName: d.queue.service?.name ?? d.queue.name,
              } as QueueBundle;
            } catch {
              return {
                queue: q,
                waiting: [],
                active: [],
                serviceName: q.service?.name ?? q.name,
              } as QueueBundle;
            }
          }),
        );
        setBundles(details);
        setError(null);
      })
      .catch((e) =>
        setError(
          e instanceof ApiError ? e.message : 'Failed to load live data',
        ),
      );
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Keep the overview fresh (covers mobile-app driven changes too).
  usePoll(load, 6000);

  const pending = useMemo(
    () =>
      reservations
        .filter((r) => r.status === 'PENDING')
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [reservations],
  );
  const booked = useMemo(
    () => reservations.filter((r) => r.status === 'BOOKED'),
    [reservations],
  );
  const totalWaiting = bundles.reduce((s, b) => s + b.waiting.length, 0);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Live Dashboard"
        subtitle="Everything happening right now — incoming queues and reservation requests."
        businessName={businessName ?? undefined}
      />

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {/* Summary */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Waiting in line" value={`${totalWaiting}`} />
        <StatCard
          label="Being served"
          value={`${counts?.servingNow ?? 0}`}
        />
        <StatCard label="Pending requests" value={`${pending.length}`} />
        <StatCard label="Confirmed bookings" value={`${booked.length}`} />
      </div>

      {/* Two columns: queues | reservations */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Incoming queues */}
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-slate-900">
              Incoming Queues
            </h2>
            <Link
              href="/dashboard/live/queues"
              className="text-sm font-semibold text-[var(--accent)] hover:underline"
            >
              Manage queues →
            </Link>
          </div>

          {bundles.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">
              No queues set up yet.
            </p>
          ) : (
            <div className="space-y-4">
              {bundles.map((b) => (
                <div
                  key={b.queue.id}
                  className="rounded-xl border border-slate-100 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">
                        {b.queue.name}
                      </p>
                      <p className="text-xs text-slate-400">
                        {b.waiting.length} waiting · {b.active.length} in service
                      </p>
                    </div>
                    <Link
                      href="/dashboard/live/queues"
                      className="text-xs font-semibold text-[var(--accent)] hover:underline"
                    >
                      Open
                    </Link>
                  </div>

                  {/* Next few waiting customers */}
                  {b.waiting.length > 0 ? (
                    <ul className="mt-3 space-y-2">
                      {b.waiting.slice(0, 3).map((t) => (
                        <li
                          key={t.id}
                          className="flex items-center justify-between gap-3 text-sm"
                        >
                          <span className="min-w-0 truncate text-slate-700">
                            <span className="font-semibold text-slate-900">
                              #Q-{t.number}
                            </span>{' '}
                            {t.customer.name || t.customer.phone}
                          </span>
                          <span className="shrink-0 text-xs text-slate-400">
                            {minutesSince(t.createdAt)} mins
                          </span>
                        </li>
                      ))}
                      {b.waiting.length > 3 && (
                        <li className="text-xs text-slate-400">
                          +{b.waiting.length - 3} more waiting
                        </li>
                      )}
                    </ul>
                  ) : (
                    <p className="mt-3 text-sm text-slate-400">
                      Nobody waiting.
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Incoming reservations */}
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-slate-900">
              Incoming Reservations
            </h2>
            <Link
              href="/dashboard/live/reservations"
              className="text-sm font-semibold text-[var(--accent)] hover:underline"
            >
              Manage reservations →
            </Link>
          </div>

          {pending.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">
              No pending requests.
            </p>
          ) : (
            <div className="space-y-3">
              {pending.slice(0, 5).map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-slate-100 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">
                        {customerLabel(r)}
                      </p>
                      <p className="text-xs text-slate-400">
                        {r.resource.name} · {fmtDate(r.startTime)}{' '}
                        {fmtTime(r.startTime)}
                      </p>
                    </div>
                    <StatusPill status={r.status} />
                  </div>
                  <div className="mt-3 flex gap-2">
                    <GhostButton
                      tone="danger"
                      disabled={busy}
                      onClick={() => act(() => denyReservation(r.id))}
                    >
                      Reject
                    </GhostButton>
                    <PrimaryButton
                      disabled={busy}
                      onClick={() => act(() => acceptReservation(r.id))}
                    >
                      Accept
                    </PrimaryButton>
                  </div>
                </div>
              ))}
              {pending.length > 5 && (
                <p className="text-xs text-slate-400">
                  +{pending.length - 5} more pending requests
                </p>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-2 text-3xl font-bold text-slate-900">{value}</p>
    </Card>
  );
}
