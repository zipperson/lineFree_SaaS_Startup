'use client';

import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import {
  completeTicket,
  getTicketDetail,
  noShowTicket,
  serveTicket,
} from '@/lib/queue-api';
import { Card, GhostButton, PrimaryButton, StatusPill } from '@/components/ui';
import type { TicketDetail } from '@/lib/types';

function fmtClock(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${m.toString().padStart(2, '0')} ${ampm}`;
}

interface TimelineStep {
  label: string;
  detail: string;
  at: string | null;
  done: boolean;
}

function buildTimeline(t: TicketDetail): TimelineStep[] {
  const closed =
    t.status === 'DONE' || t.status === 'CANCELLED' || t.status === 'NO_SHOW';
  return [
    {
      label: 'Ticket Created',
      detail: 'Joined the waitlist',
      at: t.createdAt,
      done: true,
    },
    {
      label: 'Called to Counter',
      detail: 'Notification sent to customer',
      at: t.calledAt,
      done: t.calledAt != null,
    },
    {
      label: 'In Progress',
      detail: t.service?.name ? `${t.service.name} started` : 'Service started',
      at: t.servedAt,
      done: t.servedAt != null,
    },
    {
      label:
        t.status === 'NO_SHOW'
          ? 'Marked No-Show'
          : t.status === 'CANCELLED'
            ? 'Cancelled'
            : 'Checkout & Complete',
      detail: closed ? 'Session closed' : 'Awaiting completion',
      at: t.doneAt,
      done: closed,
    },
  ];
}

/**
 * The "Ticket Detail Manager" body: a status timeline + session info and
 * actions. Reused both as a standalone page and inside a modal.
 *
 * Internal session notes are kept client-side only (there is no notes field on
 * tickets in the API); they are a convenience scratchpad for the current view.
 *
 * `onDone` fires after an action that closes the ticket (complete/no-show) so
 * a modal can close itself; a page can ignore it and just reflect the status.
 */
export function TicketDetailView({
  ticketId,
  backLabel = 'Go Back',
  onBack,
  onChanged,
  onDone,
}: {
  ticketId: string;
  backLabel?: string;
  onBack?: () => void;
  onChanged?: () => void;
  onDone?: () => void;
}) {
  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState('');

  function load() {
    getTicketDetail(ticketId)
      .then(setTicket)
      .catch((e) =>
        setError(e instanceof ApiError ? e.message : 'Failed to load ticket'),
      );
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticketId]);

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

  const timeline = ticket ? buildTimeline(ticket) : [];
  const isOpen =
    ticket != null &&
    ticket.status !== 'DONE' &&
    ticket.status !== 'CANCELLED' &&
    ticket.status !== 'NO_SHOW';
  const canServe = ticket?.status === 'CALLED';
  const canComplete = ticket?.status === 'SERVING';

  if (error && !ticket) {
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

  if (!ticket) {
    return (
      <Card>
        <p className="text-sm text-slate-400">Loading ticket…</p>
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
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Status timeline */}
        <Card>
          <h3 className="mb-5 text-base font-semibold text-slate-900">
            Status Timeline
          </h3>
          <ol className="space-y-5">
            {timeline.map((step, i) => (
              <li key={i} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <span
                    className={`mt-1 h-3 w-3 shrink-0 rounded-full ${
                      step.done ? 'bg-[var(--accent)]' : 'bg-slate-200'
                    }`}
                  />
                  {i < timeline.length - 1 && (
                    <span
                      className={`mt-1 w-px flex-1 ${
                        step.done ? 'bg-[var(--accent)]/40' : 'bg-slate-150'
                      }`}
                      style={{ minHeight: 28 }}
                    />
                  )}
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <p
                      className={`text-sm font-semibold ${
                        step.done ? 'text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      {step.label}
                    </p>
                    <p className="text-xs text-slate-400">
                      {step.at ? fmtClock(step.at) : 'Pending'}
                    </p>
                  </div>
                  <p className="text-xs text-slate-500">{step.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </Card>

        {/* Active session info + actions */}
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">
              Session Info
            </h3>
            <span className="text-sm font-semibold text-[var(--accent)]">
              Ticket #Q-{ticket.number}
            </span>
          </div>

          <dl className="space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-slate-50 pb-3">
              <dt className="text-slate-500">Customer Name</dt>
              <dd className="font-medium text-slate-900">
                {ticket.customer.name || ticket.customer.phone}
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-50 pb-3">
              <dt className="text-slate-500">Service Selected</dt>
              <dd className="font-medium text-slate-900">
                {ticket.service?.name ?? '—'}
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-50 pb-3">
              <dt className="text-slate-500">Queue</dt>
              <dd className="font-medium text-slate-900">{ticket.queue.name}</dd>
            </div>
            <div className="flex items-center justify-between pb-1">
              <dt className="text-slate-500">Status</dt>
              <dd>
                <StatusPill status={ticket.status} />
              </dd>
            </div>
          </dl>

          <label className="mt-4 block text-sm font-medium text-slate-700">
            Internal Session Notes (optional)
          </label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            placeholder="Add checkout notes, tips, or follow-up preferences…"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
          />

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            {isOpen ? (
              <GhostButton
                tone="danger"
                disabled={busy}
                onClick={() => act(() => noShowTicket(ticket.id), true)}
              >
                {ticket.status === 'WAITING' ? 'Cancel Ticket' : 'No Show'}
              </GhostButton>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              {onBack && <GhostButton onClick={onBack}>{backLabel}</GhostButton>}
              {canServe && (
                <PrimaryButton
                  disabled={busy}
                  onClick={() => act(() => serveTicket(ticket.id))}
                >
                  Start Serving
                </PrimaryButton>
              )}
              {canComplete && (
                <PrimaryButton
                  disabled={busy}
                  onClick={() => act(() => completeTicket(ticket.id), true)}
                >
                  Mark as Completed
                </PrimaryButton>
              )}
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}

/**
 * Modal wrapper around TicketDetailView (used by the Live Queues table).
 */
export function TicketDetailModal({
  ticketId,
  onClose,
  onChanged,
}: {
  ticketId: string;
  onClose: () => void;
  onChanged?: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/30 p-4 sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-label="Ticket detail"
    >
      <div className="w-full max-w-4xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Ticket Detail Manager
            </h2>
            <p className="text-sm text-slate-500">
              Review the status timeline, jot notes, and finalize checkout.
            </p>
          </div>
          <GhostButton onClick={onClose}>Close</GhostButton>
        </div>
        <TicketDetailView
          ticketId={ticketId}
          backLabel="Close"
          onBack={onClose}
          onChanged={onChanged}
          onDone={onClose}
        />
      </div>
    </div>
  );
}
