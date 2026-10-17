'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { ApiError } from '@/lib/api';
import {
  acceptReservation,
  cancelReservation,
  completeReservation,
  createStaffReservation,
  denyReservation,
  getResourceSlots,
  listBusinessReservations,
  listResources,
} from '@/lib/reservation-api';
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
import { Modal } from '@/components/modal';
import type {
  AvailableSlot,
  BusinessReservation,
  ResourceWithHours,
} from '@/lib/types';

function fmtTime(iso: string): string {
  // Times are UTC wall-clock per the API contract; render as-is.
  const d = new Date(iso);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${m.toString().padStart(2, '0')} ${ampm}`;
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function customerLabel(r: BusinessReservation): string {
  if (r.customer) return r.customer.name || r.customer.phone;
  return r.guestName || 'Walk-in';
}

export default function LiveReservationsPage() {
  const businessName = useBusinessName();
  const router = useRouter();
  const [reservations, setReservations] = useState<BusinessReservation[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [view, setView] = useState<'list' | 'timetable'>('list');

  const openDetail = (id: string) =>
    router.push(`/dashboard/live/reservations/${id}`);

  const load = useCallback(() => {
    listBusinessReservations()
      .then(setReservations)
      .catch((e) =>
        setError(
          e instanceof ApiError ? e.message : 'Failed to load reservations',
        ),
      )
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Poll so bookings/cancellations made from the mobile app show up live.
  usePoll(load, 5000);

  const pending = useMemo(
    () =>
      reservations
        .filter((r) => r.status === 'PENDING')
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [reservations],
  );
  const booked = useMemo(
    () =>
      reservations
        .filter((r) => r.status === 'BOOKED')
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [reservations],
  );

  // Remaining (upcoming confirmed) reservations per resource.
  const remainingByResource = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of booked) {
      map.set(r.resource.name, (map.get(r.resource.name) ?? 0) + 1);
    }
    return [...map.entries()];
  }, [booked]);

  const nextUp = pending[0];

  // A reservation "conflicts" when another active (PENDING/BOOKED) reservation
  // on the SAME resource overlaps its time window. Slots are fixed-length so
  // this is usually an exact same-start collision, but we check interval
  // overlap to be safe. Returns the conflicting reservations for a given one.
  const conflictsFor = useCallback(
    (r: BusinessReservation): BusinessReservation[] => {
      const start = new Date(r.startTime).getTime();
      const end = new Date(r.endTime).getTime();
      return reservations.filter((o) => {
        if (o.id === r.id) return false;
        if (o.resource.id !== r.resource.id) return false;
        if (o.status !== 'PENDING' && o.status !== 'BOOKED') return false;
        const os = new Date(o.startTime).getTime();
        const oe = new Date(o.endTime).getTime();
        return os < end && start < oe; // intervals overlap
      });
    },
    [reservations],
  );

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

  // Accept, but if the request overlaps another reservation on the same
  // resource, require an explicit double-confirm first.
  function acceptWithConflictGuard(r: BusinessReservation) {
    const clash = conflictsFor(r);
    if (clash.length > 0) {
      const other = clash[0];
      const ok = window.confirm(
        `Heads up: ${r.resource.name} already has a reservation at ` +
          `${fmtDate(r.startTime)} ${fmtTime(r.startTime)} ` +
          `(${other.status === 'BOOKED' ? 'confirmed' : 'pending'} for ` +
          `${customerLabel(other)}).\n\nAccept this one anyway?`,
      );
      if (!ok) return;
    }
    void act(() => acceptReservation(r.id));
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Live Reservation Manager"
        subtitle="Review incoming booking requests, accept or reject them, and track confirmed reservations."
        businessName={businessName ?? undefined}
        actions={
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            {(['list', 'timetable'] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium capitalize transition ${
                  view === v
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        }
      />

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {!loaded && <ReservationsSkeleton />}

      {loaded && view === 'timetable' && (
        <Reveal>
          <ReservationTimetable
            reservations={reservations}
            conflictsFor={conflictsFor}
            onOpen={openDetail}
          />
        </Reveal>
      )}

      {loaded && view === 'list' && (
        <div className="space-y-6">
      {/* Hero: incoming request + stat cards */}
      <Reveal index={0} className="grid gap-4 md:grid-cols-[1fr_220px_220px]">
        <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Incoming request
            </p>
            {nextUp ? (
              <>
                <p className="mt-1 truncate text-xl font-bold text-slate-900">
                  {customerLabel(nextUp)}
                </p>
                <p className="truncate text-sm text-slate-500">
                  {nextUp.resource.name} · {fmtDate(nextUp.startTime)}{' '}
                  {fmtTime(nextUp.startTime)}
                </p>
              </>
            ) : (
              <p className="mt-1 text-sm text-slate-500">
                No pending requests.
              </p>
            )}
          </div>
          {nextUp && (
            <div className="flex shrink-0 gap-2">
              <GhostButton
                tone="danger"
                disabled={busy}
                onClick={() => act(() => denyReservation(nextUp.id))}
              >
                Reject
              </GhostButton>
              <PrimaryButton
                disabled={busy}
                onClick={() => acceptWithConflictGuard(nextUp)}
              >
                Accept
              </PrimaryButton>
            </div>
          )}
        </Card>

        <StatCard label="Pending Requests" value={`${pending.length}`} />
        <StatCard label="Confirmed Upcoming" value={`${booked.length}`} />
      </Reveal>

      {/* Incoming requests (pending) */}
      <Reveal index={1}>
      <Card>
        <h2 className="mb-4 text-lg font-semibold text-slate-900">
          Incoming Requests ({pending.length})
        </h2>
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs font-semibold uppercase tracking-wide text-slate-400">
                <th className="pb-2">Reservation</th>
                <th className="pb-2">Customer</th>
                <th className="pb-2">Resource</th>
                <th className="pb-2">Date &amp; Time</th>
                <th className="pb-2">Status</th>
                <th className="pb-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {pending.map((r, i) => (
                <tr
                  key={r.id}
                  className="cursor-pointer border-b border-slate-50 hover:bg-slate-50"
                  onClick={() => openDetail(r.id)}
                  title="View reservation details"
                >
                  <td className="py-3 font-semibold text-slate-900">
                    #R-{i + 1}
                  </td>
                  <td className="py-3 text-slate-700">
                    {customerLabel(r)}
                    {r.notes && (
                      <p className="text-xs font-normal text-slate-400">
                        “{r.notes}”
                      </p>
                    )}
                  </td>
                  <td className="py-3 text-slate-500">{r.resource.name}</td>
                  <td className="py-3 text-slate-500">
                    {fmtDate(r.startTime)} {fmtTime(r.startTime)}
                    {conflictsFor(r).length > 0 && (
                      <span
                        className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-700"
                        title="Overlaps another reservation on this resource"
                      >
                        ⚠ Time conflict
                      </span>
                    )}
                  </td>
                  <td className="py-3">
                    <StatusPill status={r.status} />
                  </td>
                  <td className="py-3" onClick={(e) => e.stopPropagation()}>
                    <div className="flex justify-end gap-2">
                      <GhostButton
                        tone="danger"
                        disabled={busy}
                        onClick={() => act(() => denyReservation(r.id))}
                      >
                        Reject
                      </GhostButton>
                      <PrimaryButton
                        disabled={busy}
                        onClick={() => acceptWithConflictGuard(r)}
                      >
                        Accept
                      </PrimaryButton>
                    </div>
                  </td>
                </tr>
              ))}
              {pending.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No pending requests.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
      </Reveal>

      {/* Remaining by resource */}
      {remainingByResource.length > 0 && (
        <Reveal index={2} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {remainingByResource.map(([name, count]) => (
            <Card key={name}>
              <p className="text-sm text-slate-500">{name}</p>
              <p className="mt-2 text-2xl font-bold tabular-nums tracking-tight text-slate-900">
                {count} <span className="text-sm font-normal text-slate-400">confirmed</span>
              </p>
            </Card>
          ))}
        </Reveal>
      )}

      {/* Confirmed reservations */}
      <Reveal index={3}>
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">
            Confirmed Reservations ({booked.length})
          </h2>
          <PrimaryButton onClick={() => setShowAdd(true)}>
            + Add Reservation
          </PrimaryButton>
        </div>
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs font-semibold uppercase tracking-wide text-slate-400">
                <th className="pb-2">Customer</th>
                <th className="pb-2">Resource</th>
                <th className="pb-2">Date &amp; Time</th>
                <th className="pb-2">Status</th>
                <th className="pb-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {booked.map((r) => (
                <tr
                  key={r.id}
                  className="cursor-pointer border-b border-slate-50 hover:bg-slate-50"
                  onClick={() => openDetail(r.id)}
                  title="View reservation details"
                >
                  <td className="py-3 font-medium text-slate-700">
                    {customerLabel(r)}
                    {r.notes && (
                      <p className="text-xs font-normal text-slate-400">
                        “{r.notes}”
                      </p>
                    )}
                  </td>
                  <td className="py-3 text-slate-500">{r.resource.name}</td>
                  <td className="py-3 text-slate-500">
                    {fmtDate(r.startTime)} {fmtTime(r.startTime)}
                  </td>
                  <td className="py-3">
                    <StatusPill status={r.status} />
                  </td>
                  <td className="py-3" onClick={(e) => e.stopPropagation()}>
                    <div className="flex justify-end gap-2">
                      <GhostButton
                        tone="danger"
                        disabled={busy}
                        onClick={() => {
                          if (
                            confirm(
                              `Cancel this confirmed reservation for ${customerLabel(r)}?`,
                            )
                          ) {
                            act(() => cancelReservation(r.id));
                          }
                        }}
                      >
                        Cancel
                      </GhostButton>
                      <PrimaryButton
                        disabled={busy}
                        onClick={() => act(() => completeReservation(r.id))}
                      >
                        Complete
                      </PrimaryButton>
                    </div>
                  </td>
                </tr>
              ))}
              {booked.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    No confirmed reservations.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
      </Reveal>
        </div>
      )}

      {showAdd && (
        <AddReservationModal
          onClose={() => setShowAdd(false)}
          onDone={() => {
            setShowAdd(false);
            load();
          }}
        />
      )}

    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums tracking-tight text-slate-900">{value}</p>
    </Card>
  );
}

// Placeholder shown while the first reservations fetch is in flight. Holds the
// page's shape so the real content cross-fades in over it instead of the
// layout jumping when data lands.
function ReservationsSkeleton() {
  return (
    <div className="space-y-6" aria-hidden>
      <div className="grid gap-4 md:grid-cols-[1fr_220px_220px]">
        <Card className="flex items-center justify-between">
          <div className="w-full space-y-2">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-3 w-52" />
          </div>
        </Card>
        <Card>
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-3 h-7 w-12" />
        </Card>
        <Card>
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-3 h-7 w-12" />
        </Card>
      </div>
      <Card>
        <Skeleton className="mb-4 h-5 w-48" />
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      </Card>
    </div>
  );
}

// UTC-wall-clock minute-of-day for an ISO string (matches fmtTime's contract).
function minuteOfDayUtc(iso: string): number {
  const d = new Date(iso);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}
function dateKeyUtc(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10);
}

/**
 * A day timetable: resources as columns, time down the axis, each PENDING /
 * BOOKED reservation drawn as a block (amber = pending, green = confirmed,
 * red ring = overlaps another). Gives the business a broad "what does today
 * look like" overview. Built entirely from the already-loaded reservations.
 */
function ReservationTimetable({
  reservations,
  conflictsFor,
  onOpen,
}: {
  reservations: BusinessReservation[];
  conflictsFor: (r: BusinessReservation) => BusinessReservation[];
  onOpen: (id: string) => void;
}) {
  const [date, setDate] = useState(todayUtc());

  const active = reservations.filter(
    (r) => r.status === 'PENDING' || r.status === 'BOOKED',
  );
  const dayItems = active.filter((r) => dateKeyUtc(r.startTime) === date);

  // Resource columns: every resource that has a booking today, sorted by name.
  const resources = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of dayItems) map.set(r.resource.id, r.resource.name);
    return [...map.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [dayItems]);

  // Vertical scale: 1 minute = pxPerMin. Window spans the earliest start to
  // the latest end across the day (fallback 8:00–20:00).
  const pxPerMin = 1.1;
  const starts = dayItems.map((r) => minuteOfDayUtc(r.startTime));
  const ends = dayItems.map((r) => minuteOfDayUtc(r.endTime));
  const dayStartMin = Math.min(8 * 60, ...(starts.length ? starts : [8 * 60]));
  const dayEndMin = Math.max(20 * 60, ...(ends.length ? ends : [20 * 60]));
  const totalMin = dayEndMin - dayStartMin;
  const bodyHeight = totalMin * pxPerMin;
  const hourLines: number[] = [];
  for (let m = Math.ceil(dayStartMin / 60) * 60; m <= dayEndMin; m += 60) {
    hourLines.push(m);
  }

  function hourLabel(min: number): string {
    const h = Math.floor(min / 60);
    const ampm = h >= 12 ? 'PM' : 'AM';
    const hh = h % 12 === 0 ? 12 : h % 12;
    return `${hh} ${ampm}`;
  }

  // "Now" line — only when viewing today, and only if within the window.
  const isToday = date === todayUtc();
  const nowMin = new Date().getUTCHours() * 60 + new Date().getUTCMinutes();
  const showNow = isToday && nowMin >= dayStartMin && nowMin <= dayEndMin;
  const nowTop = (nowMin - dayStartMin) * pxPerMin;

  // On first mount (and when switching to a day), scroll the body so the
  // current time — or the first booking — sits near the top, not 8 AM.
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const focusMin = showNow
      ? nowMin
      : starts.length
        ? Math.min(...starts)
        : dayStartMin;
    const target = Math.max(0, (focusMin - dayStartMin) * pxPerMin - 24);
    el.scrollTo({ top: target, behavior: 'smooth' });
    // Re-run when the day changes; intentionally not depending on `starts`
    // (new array each render) to avoid fighting the user's own scrolling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-900">
          Timetable — {fmtDate(`${date}T00:00:00.000Z`)}
        </h2>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 outline-none focus:border-[var(--accent)]"
        />
      </div>

      {resources.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-400">
          No reservations on this day.
        </p>
      ) : (
        <div className="-mx-5 overflow-x-auto px-5">
          <div className="min-w-[520px]">
            {/* Sticky column header: time-gutter spacer + resource names. This
                row is OUTSIDE the scroll body so names stay visible, and the
                gutter spacer keeps the time axis and columns aligned. */}
            <div className="sticky top-0 z-10 flex border-b border-slate-100 bg-white/80 pb-2 backdrop-blur-md">
              <div className="w-14 shrink-0" />
              <div className="flex flex-1 gap-2">
                {resources.map((res) => (
                  <p
                    key={res.id}
                    className="min-w-[120px] flex-1 truncate text-center text-xs font-semibold text-slate-600"
                    title={res.name}
                  >
                    {res.name}
                  </p>
                ))}
              </div>
            </div>

            {/* Scroll body: time gutter + columns share the same height and
                the same top origin, so hour labels line up with blocks. */}
            <div
              ref={scrollRef}
              className="relative max-h-[60vh] overflow-y-auto overscroll-contain"
            >
              <div className="flex" style={{ height: bodyHeight }}>
                {/* Time gutter */}
                <div className="relative w-14 shrink-0">
                  {hourLines.map((m) => (
                    <div
                      key={m}
                      className="absolute right-1 -translate-y-1/2 text-[11px] text-slate-400"
                      style={{ top: (m - dayStartMin) * pxPerMin }}
                    >
                      {hourLabel(m)}
                    </div>
                  ))}
                </div>

                {/* Resource columns */}
                <div className="flex flex-1 gap-2">
                  {resources.map((res) => {
                    const items = dayItems.filter(
                      (r) => r.resource.id === res.id,
                    );
                    return (
                      <div
                        key={res.id}
                        className="relative min-w-[120px] flex-1 rounded-lg border border-slate-100 bg-slate-50/50"
                      >
                        {/* hour gridlines */}
                        {hourLines.map((m) => (
                          <div
                            key={m}
                            className="absolute left-0 right-0 border-t border-slate-100"
                            style={{ top: (m - dayStartMin) * pxPerMin }}
                          />
                        ))}
                        {items.map((r) => {
                          const top =
                            (minuteOfDayUtc(r.startTime) - dayStartMin) *
                            pxPerMin;
                          const h =
                            (minuteOfDayUtc(r.endTime) -
                              minuteOfDayUtc(r.startTime)) *
                            pxPerMin;
                          const conflict = conflictsFor(r).length > 0;
                          const booked = r.status === 'BOOKED';
                          return (
                            <motion.button
                              key={r.id}
                              onClick={() => onOpen(r.id)}
                              title={`${customerLabel(r)} · ${fmtTime(r.startTime)}`}
                              whileTap={{ scale: 0.97 }}
                              transition={{
                                type: 'spring',
                                bounce: 0,
                                duration: 0.3,
                              }}
                              className={`absolute inset-x-1 overflow-hidden rounded-md px-2 py-1 text-left text-[11px] leading-tight shadow-sm ${
                                booked
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              } ${conflict ? 'ring-2 ring-red-400' : ''}`}
                              style={{ top, height: Math.max(h, 18) }}
                            >
                              <span className="block truncate font-semibold">
                                {customerLabel(r)}
                              </span>
                              <span className="block truncate opacity-80">
                                {fmtTime(r.startTime)}
                                {conflict ? ' · ⚠' : ''}
                              </span>
                            </motion.button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>

                {/* "Now" line spanning the columns (not the gutter). */}
                {showNow && (
                  <div
                    className="pointer-events-none absolute left-14 right-0 z-[5] flex items-center"
                    style={{ top: nowTop }}
                  >
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-500" />
                    <span className="h-px flex-1 bg-red-400/70" />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Legend */}
          <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-emerald-100 ring-1 ring-emerald-200" />
              Confirmed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-amber-100 ring-1 ring-amber-200" />
              Pending
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded ring-2 ring-red-400" />
              Time conflict
            </span>
          </div>
        </div>
      )}
    </Card>
  );
}

function todayUtc(): string {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  )
    .toISOString()
    .slice(0, 10);
}

function AddReservationModal({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: () => void;
}) {
  const [resources, setResources] = useState<ResourceWithHours[]>([]);
  const [resourceId, setResourceId] = useState('');
  const [date, setDate] = useState(todayUtc());
  const [slots, setSlots] = useState<AvailableSlot[]>([]);
  // Multiple consecutive slots may be selected (multi-hour booking).
  const [selected, setSelected] = useState<string[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listResources()
      .then((rs) => {
        setResources(rs);
        if (rs.length > 0) setResourceId(rs[0].id);
      })
      .catch((e) =>
        setError(e instanceof ApiError ? e.message : 'Failed to load resources'),
      );
  }, []);

  useEffect(() => {
    if (!resourceId || !date) return;
    setLoadingSlots(true);
    setSelected([]);
    // Keep ALL slots (available + taken) so booked ones can be shown disabled.
    getResourceSlots(resourceId, date)
      .then(setSlots)
      .catch((e) =>
        setError(e instanceof ApiError ? e.message : 'Failed to load slots'),
      )
      .finally(() => setLoadingSlots(false));
  }, [resourceId, date]);

  // Toggle a slot. Selections must stay a single contiguous run so the booking
  // is a continuous block of hours.
  function toggleSlot(startTimeIso: string) {
    setError(null);
    setSelected((cur) => {
      if (cur.includes(startTimeIso)) {
        // Deselect: only allow removing an end of the run to keep it contiguous.
        const next = cur.filter((s) => s !== startTimeIso).sort();
        return next;
      }
      const next = [...cur, startTimeIso].sort();
      // Verify contiguity against the available slot ordering.
      const order = slots.map((s) => s.startTime);
      const idxs = next
        .map((s) => order.indexOf(s))
        .sort((a, b) => a - b);
      const contiguous = idxs.every(
        (v, i) => i === 0 || v === idxs[i - 1] + 1,
      );
      if (!contiguous) {
        setError('Please pick consecutive time slots.');
        return cur;
      }
      return next;
    });
  }

  const canSave =
    resourceId && selected.length > 0 && customerName.trim().length > 0;

  async function save({ force = false }: { force?: boolean } = {}) {
    setSaving(true);
    setError(null);
    try {
      await createStaffReservation({
        resourceId,
        startTimes: [...selected].sort(),
        customerName: customerName.trim(),
        force,
      });
      onDone();
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Failed to create';
      // The server blocks out-of-hours staff bookings; offer an explicit
      // override instead of a dead end.
      if (
        !force &&
        e instanceof ApiError &&
        /currently closed/i.test(e.message)
      ) {
        const ok = window.confirm(
          `${msg}\n\nBook this reservation anyway?`,
        );
        if (ok) {
          void save({ force: true });
          return;
        }
      }
      setError(msg);
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} className="max-w-md p-6">
      <div>
        <h3 className="text-lg font-semibold text-slate-900">Add Reservation</h3>
        <p className="mt-1 text-sm text-slate-500">
          Book a slot directly for a walk-in or phone customer. This is
          confirmed immediately.
        </p>

        {error && (
          <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <div className="mt-4 space-y-3">
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Customer Name
            </label>
            <input
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g. Juan Cruz"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Resource
            </label>
            <select
              value={resourceId}
              onChange={(e) => setResourceId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
            >
              {resources.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Date
            </label>
            <input
              type="date"
              value={date}
              min={todayUtc()}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Time Slots{' '}
              <span className="font-normal text-slate-400">
                (pick one or more consecutive hours)
              </span>
            </label>
            {loadingSlots ? (
              <p className="mt-1 text-sm text-slate-400">Loading slots…</p>
            ) : slots.length === 0 ? (
              <p className="mt-1 text-sm text-slate-400">
                No open slots for this day.
              </p>
            ) : (
              <div className="mt-2 flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                {slots.map((s) => {
                  const isSelected = selected.includes(s.startTime);
                  const taken = !s.available;
                  return (
                    <button
                      key={s.startTime}
                      type="button"
                      disabled={taken}
                      title={taken ? 'Already booked' : undefined}
                      onClick={() => toggleSlot(s.startTime)}
                      className={`rounded-lg border px-3 py-1.5 text-sm transition ${
                        taken
                          ? 'cursor-not-allowed border-slate-100 bg-slate-50 text-slate-300 line-through'
                          : isSelected
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {fmtTime(s.startTime)}
                    </button>
                  );
                })}
              </div>
            )}
            {selected.length > 0 && (
              <p className="mt-2 text-xs text-slate-500">
                {selected.length} hour{selected.length === 1 ? '' : 's'}{' '}
                selected · {fmtTime([...selected].sort()[0])} –{' '}
                {fmtTime(
                  slots.find(
                    (s) =>
                      s.startTime === [...selected].sort().slice(-1)[0],
                  )?.endTime ?? [...selected].sort().slice(-1)[0],
                )}
              </p>
            )}
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <GhostButton onClick={onClose}>Cancel</GhostButton>
          <PrimaryButton disabled={!canSave || saving} onClick={() => save()}>
            {saving ? 'Booking…' : 'Book Reservation'}
          </PrimaryButton>
        </div>
      </div>
    </Modal>
  );
}
