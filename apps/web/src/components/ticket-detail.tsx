'use client';

import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import {
  callTicket,
  completeTicket,
  getTicketDetail,
  noShowTicket,
  serveTicket,
  updateTicketNotes,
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

// Shows a customer's reliability (completed-vs-no-show history) so staff can
// gauge how likely they are to show. "New" for first-timers.
function ReliabilityBadge({
  reliability,
}: {
  reliability: TicketDetail['reliability'];
}) {
  const { score, label, completed, noShows } = reliability;
  const cls =
    label === 'excellent' || label === 'good'
      ? 'bg-emerald-100 text-emerald-700'
      : label === 'fair'
        ? 'bg-amber-100 text-amber-700'
        : label === 'poor'
          ? 'bg-red-100 text-red-700'
          : 'bg-slate-100 text-slate-600';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${cls}`}
      title={`${completed} completed · ${noShows} no-show${noShows === 1 ? '' : 's'}`}
    >
      {score !== null ? `${label} · ${score}%` : 'New customer'}
    </span>
  );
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
  const [notesDirty, setNotesDirty] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesSaved, setNotesSaved] = useState(false);

  function load() {
    getTicketDetail(ticketId)
      .then((t) => {
        setTicket(t);
        // Only sync the textarea from the server when the user hasn't started
        // editing, so we don't clobber in-progress edits on a reload.
        setNotes((cur) => (notesDirty ? cur : (t.notes ?? '')));
      })
      .catch((e) =>
        setError(e instanceof ApiError ? e.message : 'Failed to load ticket'),
      );
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticketId]);

  async function saveNotes() {
    if (!ticket) return;
    setSavingNotes(true);
    setError(null);
    try {
      const updated = await updateTicketNotes(ticket.id, notes);
      setTicket(updated);
      setNotes(updated.notes ?? '');
      setNotesDirty(false);
      setNotesSaved(true);
      setTimeout(() => setNotesSaved(false), 2000);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to save notes');
    } finally {
      setSavingNotes(false);
    }
  }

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
  const isWaiting = ticket?.status === 'WAITING';
  const canServe = ticket?.status === 'CALLED';
  const canComplete = ticket?.status === 'SERVING';

  if (error && !ticket) {
    return (
      <Card>
        <p className="text-sm text-red-700">{error}</p>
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
      {onBack && (
        <div className="mb-4">
          <GhostButton onClick={onBack}>{backLabel}</GhostButton>
        </div>
      )}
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
              <dt className="text-slate-500">Reliability</dt>
              <dd>
                <ReliabilityBadge reliability={ticket.reliability} />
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

          <div className="mt-4 flex items-center justify-between">
            <label
              htmlFor="ticket-notes"
              className="block text-sm font-medium text-slate-700"
            >
              Internal Session Notes (optional)
            </label>
            {notesSaved && (
              <span className="text-xs font-medium text-emerald-600">
                Saved
              </span>
            )}
          </div>
          <textarea
            id="ticket-notes"
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setNotesDirty(true);
              setNotesSaved(false);
            }}
            rows={3}
            placeholder="Add checkout notes, tips, or follow-up preferences…"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
          />
          <div className="mt-2 flex justify-end">
            <GhostButton
              disabled={!notesDirty || savingNotes}
              onClick={saveNotes}
            >
              {savingNotes ? 'Saving…' : 'Save notes'}
            </GhostButton>
          </div>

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
            <div className="flex items-center gap-2">
              {isWaiting && (
                <div className="flex flex-col items-end">
                  <PrimaryButton
                    disabled={busy || ticket.aheadCount > 0}
                    onClick={() => act(() => callTicket(ticket.id))}
                  >
                    Call
                  </PrimaryButton>
                  {ticket.aheadCount > 0 && (
                    <span className="mt-1 text-right text-xs text-slate-400">
                      {ticket.aheadCount === 1
                        ? 'There is still 1 ticket ahead of this one.'
                        : `There are still ${ticket.aheadCount} tickets ahead of this one.`}
                    </span>
                  )}
                </div>
              )}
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


