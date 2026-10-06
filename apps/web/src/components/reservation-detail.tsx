'use client';

import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import {
  acceptReservation,
  cancelReservation,
  completeReservation,
  denyReservation,
  getReservationDetail,
} from '@/lib/reservation-api';
import { Card, GhostButton, PrimaryButton, StatusPill } from '@/components/ui';
import type { BusinessReservation } from '@/lib/types';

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
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function customerLabel(r: BusinessReservation): string {
  if (r.customer) return r.customer.name || r.customer.phone;
  return r.guestName || 'Walk-in';
}

/**
 * Reservation detail body: booking info + actions (accept/reject for pending,
 * cancel/complete for confirmed). Reused both as a standalone page and inside
 * a modal. `onDone` fires after an action that finalizes the reservation.
 */
export function ReservationDetailView({
  reservationId,
  backLabel = 'Go Back',
  onBack,
  onChanged,
  onDone,
}: {
  reservationId: string;
  backLabel?: string;
  onBack?: () => void;
  onChanged?: () => void;
  onDone?: () => void;
}) {
  const [res, setRes] = useState<BusinessReservation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function load() {
    getReservationDetail(reservationId)
      .then(setRes)
      .catch((e) =>
        setError(
          e instanceof ApiError ? e.message : 'Failed to load reservation',
        ),
      );
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reservationId]);

  async function act(fn: () => Promise<unknown>, closes = false) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onChanged?.();
      load();
      if (closes) onDone?.();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  const isPending = res?.status === 'PENDING';
  const isBooked = res?.status === 'BOOKED';

  if (error && !res) {
    return (
      <Card>
        <p className="text-sm text-red-700">{error}</p>
        {onBack && (
          <div className="mt-4">
            <GhostButton onClick={onBack}>{backLabel}</GhostButton>
          </div>
        )}
      </Card>
    );
  }

  if (!res) {
    return (
      <Card>
        <p className="text-sm text-slate-400">Loading reservation…</p>
      </Card>
    );
  }

  return (
    <>
      {error && (
        <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <Card>
        <dl className="space-y-3 text-sm">
          <div className="flex items-center justify-between border-b border-slate-50 pb-3">
            <dt className="text-slate-500">Customer</dt>
            <dd className="font-medium text-slate-900">{customerLabel(res)}</dd>
          </div>
          <div className="flex items-center justify-between border-b border-slate-50 pb-3">
            <dt className="text-slate-500">Resource</dt>
            <dd className="font-medium text-slate-900">{res.resource.name}</dd>
          </div>
          <div className="flex items-center justify-between border-b border-slate-50 pb-3">
            <dt className="text-slate-500">Date &amp; Time</dt>
            <dd className="font-medium text-slate-900">
              {fmtDate(res.startTime)} · {fmtTime(res.startTime)} –{' '}
              {fmtTime(res.endTime)}
            </dd>
          </div>
          <div className="flex items-center justify-between border-b border-slate-50 pb-3">
            <dt className="text-slate-500">Status</dt>
            <dd>
              <StatusPill status={res.status} />
            </dd>
          </div>
          {res.notes && (
            <div className="pt-1">
              <dt className="text-slate-500">Customer Notes</dt>
              <dd className="mt-1 rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
                “{res.notes}”
              </dd>
            </div>
          )}
        </dl>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
          {onBack && <GhostButton onClick={onBack}>{backLabel}</GhostButton>}
          {isPending && (
            <>
              <GhostButton
                tone="danger"
                disabled={busy}
                onClick={() => act(() => denyReservation(res.id), true)}
              >
                Reject
              </GhostButton>
              <PrimaryButton
                disabled={busy}
                onClick={() => act(() => acceptReservation(res.id))}
              >
                Accept
              </PrimaryButton>
            </>
          )}
          {isBooked && (
            <>
              <GhostButton
                tone="danger"
                disabled={busy}
                onClick={() => act(() => cancelReservation(res.id), true)}
              >
                Cancel
              </GhostButton>
              <PrimaryButton
                disabled={busy}
                onClick={() => act(() => completeReservation(res.id), true)}
              >
                Mark as Completed
              </PrimaryButton>
            </>
          )}
        </div>
      </Card>
    </>
  );
}

/**
 * Modal wrapper around ReservationDetailView (used by the Live Reservations
 * table).
 */
export function ReservationDetailModal({
  reservationId,
  onClose,
  onChanged,
}: {
  reservationId: string;
  onClose: () => void;
  onChanged?: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/30 p-4 sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-label="Reservation detail"
    >
      <div className="w-full max-w-lg">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Reservation Detail
            </h2>
            <p className="text-sm text-slate-500">
              Review the booking and update its status.
            </p>
          </div>
          <GhostButton onClick={onClose}>Close</GhostButton>
        </div>
        <ReservationDetailView
          reservationId={reservationId}
          backLabel="Close"
          onBack={onClose}
          onChanged={onChanged}
          onDone={onClose}
        />
      </div>
    </div>
  );
}
