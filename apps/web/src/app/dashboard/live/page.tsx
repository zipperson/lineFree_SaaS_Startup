'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '@/lib/api';
import { getDailyDigest, getLiveCounts } from '@/lib/dashboard-api';
import { getQueueDetail, getQueueHistory, listQueues } from '@/lib/queue-api';
import {
  acceptReservation,
  denyReservation,
  listBusinessReservations,
  listReservationHistory,
} from '@/lib/reservation-api';
import { useAuth } from '@/lib/auth-context';
import { useBusinessName } from '@/lib/use-business';
import { usePoll } from '@/lib/use-poll';
import {
  Card,
  GhostButton,
  PageHeader,
  PrimaryButton,
  Reveal,
  Skeleton,
  StatusPill,
} from '@/components/ui';
import { QueueQrModal } from '@/components/queue-qr-modal';
import type {
  BusinessReservation,
  DailyDigest,
  LiveCounts,
  QueueSummary,
  TicketHistoryRow,
  TicketWithCustomer,
} from '@/lib/types';

// Dedicated detail-page routes opened from the Live Dashboard.
const ticketHref = (id: string) => `/dashboard/live/tickets/${id}`;
const reservationHref = (id: string) => `/dashboard/live/reservations/${id}`;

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

// Hour-of-day (0..23) to a short label, e.g. 14 -> "2 PM".
function formatHour(hour: number): string {
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h} ${ampm}`;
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
  const router = useRouter();
  const { account } = useAuth();
  // Owners and managers can review the full history (incl. completed items).
  const canSeeHistory =
    account?.role === 'OWNER' || account?.role === 'MANAGER';
  const [counts, setCounts] = useState<LiveCounts | null>(null);
  const [digest, setDigest] = useState<DailyDigest | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [bundles, setBundles] = useState<QueueBundle[]>([]);
  const [reservations, setReservations] = useState<BusinessReservation[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Which queue's "scan to join" QR modal is open.
  const [qrQueue, setQrQueue] = useState<{ id: string; name: string } | null>(
    null,
  );

  // Manager history view.
  const [showHistory, setShowHistory] = useState(false);
  const [histTab, setHistTab] = useState<'queues' | 'reservations'>('queues');
  const [ticketHistory, setTicketHistory] = useState<TicketHistoryRow[]>([]);
  const [resHistory, setResHistory] = useState<BusinessReservation[]>([]);
  const [histLoading, setHistLoading] = useState(false);
  const [histError, setHistError] = useState<string | null>(null);

  const loadHistory = useCallback(() => {
    setHistLoading(true);
    setHistError(null);
    Promise.all([getQueueHistory(), listReservationHistory()])
      .then(([tickets, res]) => {
        setTicketHistory(tickets);
        setResHistory(res);
      })
      .catch((e) =>
        setHistError(
          e instanceof ApiError ? e.message : 'Failed to load history',
        ),
      )
      .finally(() => setHistLoading(false));
  }, []);

  const load = useCallback(() => {
    // Digest is best-effort and independent — don't let it block the rest.
    getDailyDigest()
      .then(setDigest)
      .catch(() => {
        /* non-fatal */
      });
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
      )
      .finally(() => setLoaded(true));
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
        actions={
          <a
            href="/monitor"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-white transition hover:opacity-90"
            title="Open a full-screen queue display for customers in your location"
          >
            <MonitorIcon />
            Open Ticket Monitor
          </a>
        }
      />

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {digest && (
        <div className="rounded-2xl border border-[var(--accent)]/20 bg-[var(--accent)]/5 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
            Today&apos;s briefing
          </p>
          <p className="mt-1 text-lg font-bold text-slate-900">
            {digest.headline}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {digest.servedToday} served today · {digest.reservationsToday}{' '}
            reservation{digest.reservationsToday === 1 ? '' : 's'} booked
            {digest.peakHour !== null && (
              <> · busiest ~{formatHour(digest.peakHour)}</>
            )}
          </p>
        </div>
      )}

      {!loaded && <LiveSkeleton />}

      {loaded && (
      <>
      {/* Summary */}
      <Reveal index={0} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Waiting in line" value={`${totalWaiting}`} />
        <StatCard
          label="Being served"
          value={`${counts?.servingNow ?? 0}`}
        />
        <StatCard label="Pending requests" value={`${pending.length}`} />
        <StatCard label="Confirmed bookings" value={`${booked.length}`} />
      </Reveal>

      {/* Two columns: queues | reservations */}
      <Reveal index={1} className="grid gap-6 lg:grid-cols-2">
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
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() =>
                          setQrQueue({ id: b.queue.id, name: b.queue.name })
                        }
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline"
                        title="Show a QR code customers can scan to join this queue"
                      >
                        <QrIcon />
                        Show QR
                      </button>
                      {b.waiting[0] ? (
                        <Link
                          href={ticketHref(b.waiting[0].id)}
                          className="text-xs font-semibold text-[var(--accent)] hover:underline"
                        >
                          Open next →
                        </Link>
                      ) : (
                        <Link
                          href="/dashboard/live/queues"
                          className="text-xs font-semibold text-[var(--accent)] hover:underline"
                        >
                          Open
                        </Link>
                      )}
                    </div>
                  </div>

                  {/* Next few waiting customers — each opens its own ticket page */}
                  {b.waiting.length > 0 ? (
                    <ul className="mt-3 space-y-1">
                      {b.waiting.slice(0, 3).map((t) => (
                        <li key={t.id}>
                          <Link
                            href={ticketHref(t.id)}
                            className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50"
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
                          </Link>
                        </li>
                      ))}
                      {b.waiting.length > 3 && (
                        <li className="px-2 text-xs text-slate-400">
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
                  <Link
                    href={reservationHref(r.id)}
                    className="-m-2 flex flex-wrap items-start justify-between gap-2 rounded-lg p-2 hover:bg-slate-50"
                  >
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
                  </Link>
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
      </Reveal>

      {/* Manager-only: full history across all queues and reservations */}
      {canSeeHistory && (
        <Reveal index={2}>
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                All Queues &amp; Reservations
              </h2>
              <p className="text-xs text-slate-400">
                Manager view — includes completed, cancelled, and past records.
              </p>
            </div>
            <GhostButton
              onClick={() => {
                const next = !showHistory;
                setShowHistory(next);
                if (next && ticketHistory.length === 0 && resHistory.length === 0) {
                  loadHistory();
                }
              }}
            >
              {showHistory ? 'Hide history' : 'View all history'}
            </GhostButton>
          </div>

          {showHistory && (
            <div className="mt-4">
              <div className="mb-3 flex items-center gap-2">
                <HistTab
                  label={`Queues (${ticketHistory.length})`}
                  active={histTab === 'queues'}
                  onClick={() => setHistTab('queues')}
                />
                <HistTab
                  label={`Reservations (${resHistory.length})`}
                  active={histTab === 'reservations'}
                  onClick={() => setHistTab('reservations')}
                />
                <button
                  onClick={loadHistory}
                  className="ml-auto text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  Refresh
                </button>
              </div>

              {histError && (
                <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                  {histError}
                </p>
              )}

              {histLoading ? (
                <p className="py-6 text-center text-sm text-slate-400">
                  Loading history…
                </p>
              ) : histTab === 'queues' ? (
                <TicketHistoryTable
                  rows={ticketHistory}
                  onOpen={(id) => router.push(ticketHref(id))}
                />
              ) : (
                <ReservationHistoryTable
                  rows={resHistory}
                  onOpen={(id) => router.push(reservationHref(id))}
                />
              )}
            </div>
          )}
        </Card>
        </Reveal>
      )}
      </>
      )}

      <QueueQrModal
        open={qrQueue !== null}
        queueId={qrQueue?.id ?? null}
        queueName={qrQueue?.name ?? ''}
        onClose={() => setQrQueue(null)}
      />
    </div>
  );
}

function QrIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 14h3v3M21 14v7M14 21h3" />
    </svg>
  );
}

function HistTab({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full px-3 py-1 text-xs font-medium ${
        active
          ? 'bg-[var(--accent)] text-white'
          : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
      }`}
    >
      {label}
    </button>
  );
}

function TicketHistoryTable({
  rows,
  onOpen,
}: {
  rows: TicketHistoryRow[];
  onOpen: (id: string) => void;
}) {
  if (rows.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-slate-400">
        No ticket history yet.
      </p>
    );
  }
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-slate-100 text-left text-xs font-semibold uppercase tracking-wide text-slate-400">
            <th className="pb-2">Ticket</th>
            <th className="pb-2">Customer</th>
            <th className="pb-2">Queue</th>
            <th className="pb-2">Service</th>
            <th className="pb-2">Created</th>
            <th className="pb-2">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr
              key={t.id}
              onClick={() => onOpen(t.id)}
              className="cursor-pointer border-b border-slate-50 hover:bg-slate-50"
              title="View ticket details"
            >
              <td className="py-3 font-semibold text-slate-900">
                #Q-{t.number}
              </td>
              <td className="py-3 text-slate-700">
                {t.customer.name || t.customer.phone}
              </td>
              <td className="py-3 text-slate-500">{t.queue.name}</td>
              <td className="py-3 text-slate-500">{t.service?.name ?? '—'}</td>
              <td className="py-3 text-slate-500">{fmtDate(t.createdAt)}</td>
              <td className="py-3">
                <StatusPill status={t.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReservationHistoryTable({
  rows,
  onOpen,
}: {
  rows: BusinessReservation[];
  onOpen: (id: string) => void;
}) {
  if (rows.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-slate-400">
        No reservation history yet.
      </p>
    );
  }
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-slate-100 text-left text-xs font-semibold uppercase tracking-wide text-slate-400">
            <th className="pb-2">Customer</th>
            <th className="pb-2">Resource</th>
            <th className="pb-2">Date &amp; Time</th>
            <th className="pb-2">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.id}
              onClick={() => onOpen(r.id)}
              className="cursor-pointer border-b border-slate-50 hover:bg-slate-50"
              title="View reservation details"
            >
              <td className="py-3 text-slate-700">{customerLabel(r)}</td>
              <td className="py-3 text-slate-500">{r.resource.name}</td>
              <td className="py-3 text-slate-500">
                {fmtDate(r.startTime)} {fmtTime(r.startTime)}
              </td>
              <td className="py-3">
                <StatusPill status={r.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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

// Placeholder shown while the first live-data fetch is in flight, so the
// layout holds steady and the real content cross-fades in over it.
function LiveSkeleton() {
  return (
    <div className="space-y-6" aria-hidden>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Card key={i}>
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-3 h-8 w-14" />
          </Card>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <Card key={i}>
            <Skeleton className="mb-4 h-5 w-40" />
            <div className="space-y-3">
              {[0, 1, 2].map((j) => (
                <Skeleton key={j} className="h-16 w-full" />
              ))}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

function MonitorIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  );
}
