'use client';

import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  cancelTicket,
  getCustomerToken,
  joinViaToken,
  myTickets,
  PublicApiError,
  requestOtp,
  resolveQueue,
  verifyOtp,
  type JoinedTicket,
  type PublicQueue,
} from '@/lib/public-join-api';
import {
  alertCalled,
  notificationPermission,
  requestNotificationPermission,
} from '@/lib/notify';
import { enableWebPush } from '@/lib/web-push';
import { useResendCountdown } from '@/lib/use-resend-countdown';

type Step = 'loading' | 'landing' | 'phone' | 'otp' | 'joined' | 'invalid';

const ACTIVE_TICKET_STATUSES = ['WAITING', 'CALLED', 'SERVING'];
const CALLED_STATUSES = ['CALLED', 'SERVING'];

export default function JoinQueuePage() {
  const params = useParams<{ token: string }>();
  const token = params.token;

  const [step, setStep] = useState<Step>('loading');
  const [queue, setQueue] = useState<PublicQueue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [ticket, setTicket] = useState<JoinedTicket | null>(null);
  const [notifPerm, setNotifPerm] = useState<
    NotificationPermission | 'unsupported'
  >('default');
  // Resend cooldown so the customer sees the wait instead of hitting the 429.
  const resend = useResendCountdown();
  // Last status we reacted to, so we only alert once on the WAITING->CALLED edge.
  const lastStatusRef = useRef<string | null>(null);

  useEffect(() => {
    setNotifPerm(notificationPermission());
  }, []);

  // Apply a fresh ticket snapshot and, on the WAITING->CALLED edge, alert the
  // customer (sound + vibration + system notification).
  const applyTicket = useCallback(
    (next: JoinedTicket, businessName: string) => {
      const prev = lastStatusRef.current;
      if (
        prev != null &&
        !CALLED_STATUSES.includes(prev) &&
        CALLED_STATUSES.includes(next.status)
      ) {
        alertCalled(businessName, next.number);
      }
      lastStatusRef.current = next.status;
      setTicket(next);
    },
    [],
  );

  const load = useCallback(async () => {
    try {
      const q = await resolveQueue(token);
      setQueue(q);

      // Restore the "you're in line" view if the customer already has an
      // active ticket in THIS queue (e.g. they navigated away and came back).
      const customerToken = getCustomerToken();
      if (customerToken) {
        try {
          const tickets = await myTickets(customerToken);
          const existing = tickets.find(
            (t) =>
              t.queue?.id === q.queueId &&
              ACTIVE_TICKET_STATUSES.includes(t.status),
          );
          if (existing) {
            // Seed the baseline so restoring onto an already-CALLED ticket
            // doesn't spuriously re-alert.
            lastStatusRef.current = existing.status;
            setTicket({
              id: existing.id,
              number: existing.number,
              position: existing.position,
              status: existing.status,
            });
            setStep('joined');
            return;
          }
        } catch {
          // Token invalid/expired: fall through to the normal landing page.
        }
      }

      setStep('landing');
    } catch (e) {
      setError(
        e instanceof PublicApiError
          ? e.message
          : 'Could not load this queue. Please try again.',
      );
      setStep('invalid');
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  // While the customer is in line, keep their position/status fresh and detect
  // when they get called — even across page reopens. Keyed on the ticket id so
  // the interval isn't torn down every time the position/status updates.
  const ticketId = ticket?.id ?? null;
  const isTerminal =
    ticket != null && ['DONE', 'CANCELLED', 'NO_SHOW'].includes(ticket.status);
  const businessName = queue?.businessName ?? '';
  useEffect(() => {
    if (step !== 'joined' || !ticketId || isTerminal) return;
    const customerToken = getCustomerToken();
    if (!customerToken) return;

    const poll = async () => {
      try {
        const tickets = await myTickets(customerToken);
        const mine = tickets.find((t) => t.id === ticketId);
        if (mine) {
          applyTicket(
            {
              id: mine.id,
              number: mine.number,
              position: mine.position,
              status: mine.status,
            },
            businessName,
          );
        }
      } catch {
        /* transient network error — keep the last known state */
      }
    };

    const timer = setInterval(poll, 5000);
    return () => clearInterval(timer);
  }, [step, ticketId, isTerminal, businessName, applyTicket]);

  const isOpen = queue?.status === 'open';

  // Jump straight to joining if the customer already has a session on this
  // device (previously verified) — otherwise start the phone step.
  async function startJoin() {
    setError(null);
    const existing = getCustomerToken();
    if (existing) {
      await doJoin(existing);
    } else {
      setStep('phone');
    }
  }

  async function doJoin(customerToken: string) {
    setBusy(true);
    setError(null);
    try {
      const t = await joinViaToken(token, customerToken);
      lastStatusRef.current = t.status; // baseline: freshly WAITING
      setTicket(t);
      setStep('joined');
    } catch (e) {
      // A stale/expired token or any join error: fall back to phone login.
      if (e instanceof PublicApiError && e.status === 401) {
        setStep('phone');
      } else {
        setError(
          e instanceof PublicApiError ? e.message : 'Could not join the queue.',
        );
        if (step === 'loading' || step === 'landing') setStep('landing');
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitPhone(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await requestOtp(phone.trim());
      setDevCode(res.devCode ?? null);
      setStep('otp');
      resend.start();
    } catch (e) {
      setError(
        e instanceof PublicApiError ? e.message : 'Could not send the code.',
      );
    } finally {
      setBusy(false);
    }
  }

  // Re-send the code (only possible once the cooldown elapses).
  async function resendCode() {
    if (!resend.canResend || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await requestOtp(phone.trim());
      setDevCode(res.devCode ?? null);
      resend.start();
    } catch (e) {
      setError(
        e instanceof PublicApiError ? e.message : 'Could not resend the code.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitOtp(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const customerToken = await verifyOtp(
        phone.trim(),
        code.trim(),
        name.trim() || undefined,
      );
      await doJoin(customerToken);
    } catch (e) {
      setError(
        e instanceof PublicApiError ? e.message : 'Invalid or expired code.',
      );
      setBusy(false);
    }
  }

  async function enableNotifications() {
    const perm = await requestNotificationPermission();
    setNotifPerm(perm);
    // Also set up real background Web Push so the alert fires even when this
    // tab is closed. No-ops gracefully if the server has no VAPID keys.
    if (perm === 'granted') {
      const customerToken = getCustomerToken();
      if (customerToken) void enableWebPush(customerToken);
    }
  }

  async function cancel() {
    if (!ticket) return;
    const customerToken = getCustomerToken();
    if (!customerToken) return;
    if (!window.confirm('Leave the queue? You will lose your place in line.')) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await cancelTicket(ticket.id, customerToken);
      lastStatusRef.current = 'CANCELLED';
      setTicket({ ...ticket, status: 'CANCELLED', position: 0 });
    } catch (e) {
      setError(
        e instanceof PublicApiError ? e.message : 'Could not cancel.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        {step === 'loading' && (
          <p className="py-10 text-center text-slate-500">Loading…</p>
        )}

        {step === 'invalid' && (
          <div className="py-8 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-2xl">
              ⚠️
            </div>
            <h1 className="text-lg font-bold text-slate-900">Code not valid</h1>
            <p className="mt-2 text-sm text-slate-500">{error}</p>
          </div>
        )}

        {queue && step !== 'invalid' && (
          <>
            <QueueHeader queue={queue} />

            {step === 'landing' && (
              <div className="mt-6">
                {isOpen ? (
                  <button
                    onClick={startJoin}
                    disabled={busy}
                    className="w-full rounded-lg bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                  >
                    {busy ? 'Joining…' : 'Join this queue'}
                  </button>
                ) : (
                  <div className="rounded-lg bg-amber-50 px-4 py-3 text-center text-sm font-medium text-amber-700">
                    This business is currently closed.
                  </div>
                )}
                {error && (
                  <p className="mt-3 text-center text-sm text-red-600">{error}</p>
                )}
              </div>
            )}

            {step === 'phone' && (
              <form onSubmit={submitPhone} className="mt-6 space-y-4">
                <p className="text-sm text-slate-600">
                  Enter your mobile number to get a verification code.
                </p>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name (optional)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                />
                <input
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                  placeholder="e.g. +639171234567"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                />
                {error && <p className="text-sm text-red-600">{error}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                >
                  {busy ? 'Sending…' : 'Send code'}
                </button>
              </form>
            )}

            {step === 'otp' && (
              <form onSubmit={submitOtp} className="mt-6 space-y-4">
                <p className="text-sm text-slate-600">
                  Enter the 6-digit code sent to {phone}.
                </p>
                <input
                  type="text"
                  inputMode="numeric"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                  placeholder="123456"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-center text-lg tracking-widest outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                />
                {devCode && (
                  <p className="text-center text-xs text-slate-400">
                    Demo code: {devCode}
                  </p>
                )}
                {error && <p className="text-sm text-red-600">{error}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                >
                  {busy ? 'Joining…' : 'Verify & join'}
                </button>
                <button
                  type="button"
                  onClick={resendCode}
                  disabled={!resend.canResend || busy}
                  className="w-full text-center text-sm font-medium text-emerald-700 disabled:text-slate-400"
                >
                  {resend.canResend
                    ? 'Resend code'
                    : `Resend code in ${resend.seconds}s`}
                </button>
              </form>
            )}

            {step === 'joined' && ticket && (
              <JoinedView
                ticket={ticket}
                notifPerm={notifPerm}
                busy={busy}
                error={error}
                onEnableNotifications={enableNotifications}
                onCancel={cancel}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}

function JoinedView({
  ticket,
  notifPerm,
  busy,
  error,
  onEnableNotifications,
  onCancel,
}: {
  ticket: JoinedTicket;
  notifPerm: NotificationPermission | 'unsupported';
  busy: boolean;
  error: string | null;
  onEnableNotifications: () => void;
  onCancel: () => void;
}) {
  const called = ticket.status === 'CALLED' || ticket.status === 'SERVING';
  const closed = ticket.status === 'DONE' || ticket.status === 'NO_SHOW';
  const cancelled = ticket.status === 'CANCELLED';

  if (closed || cancelled) {
    return (
      <div className="mt-6 text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-3xl">
          {cancelled ? '🚫' : '🏁'}
        </div>
        <h2 className="text-lg font-bold text-slate-900">
          {cancelled ? 'Ticket cancelled' : 'All done'}
        </h2>
        <p className="mt-2 text-sm text-slate-500">
          Ticket #{ticket.number}
          {cancelled
            ? ' is no longer active.'
            : ' has been served. Thank you!'}
        </p>
      </div>
    );
  }

  return (
    <div className="mt-6 text-center">
      {called ? (
        <>
          {/* The emotional peak: the bell springs in with a little bounce
              (momentum-appropriate), then wiggles, synced to the chime +
              vibration fired by alertCalled(). */}
          <motion.div
            initial={{ scale: 0, rotate: -30 }}
            animate={{
              scale: 1,
              rotate: [0, -14, 12, -8, 0],
            }}
            transition={{
              scale: { type: 'spring', bounce: 0.45, duration: 0.6 },
              rotate: { delay: 0.25, duration: 0.6, ease: 'easeInOut' },
            }}
            className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-3xl"
          >
            🔔
          </motion.div>
          <motion.h2
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', bounce: 0.2, duration: 0.5 }}
            className="text-xl font-extrabold tracking-tight text-emerald-700"
          >
            It&apos;s your turn!
          </motion.h2>
          <div className="mt-4 rounded-xl bg-emerald-50 py-5">
            <p className="text-xs uppercase tracking-wide text-emerald-500">
              Now calling
            </p>
            {/* Number pops in big, then breathes to keep drawing the eye. */}
            <motion.p
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: [1.25, 1, 1.04, 1], opacity: 1 }}
              transition={{
                scale: { type: 'spring', bounce: 0.5, duration: 0.7 },
                opacity: { duration: 0.2 },
              }}
              className="text-5xl font-extrabold tabular-nums tracking-tight text-emerald-600"
            >
              #{ticket.number}
            </motion.p>
          </div>
          <p className="mt-4 text-sm font-medium text-slate-600">
            Please proceed to the counter.
          </p>
        </>
      ) : (
        <>
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-3xl">
            ✅
          </div>
          <h2 className="text-lg font-bold text-slate-900">
            You&apos;re in line!
          </h2>
          <div className="mt-4 rounded-xl bg-slate-50 py-5">
            <p className="text-xs uppercase tracking-wide text-slate-400">
              Your number
            </p>
            <p className="text-4xl font-extrabold tabular-nums tracking-tight text-emerald-600">
              #{ticket.number}
            </p>
            <p className="mt-2 text-sm text-slate-500">
              {ticket.position <= 1
                ? 'You are next!'
                : `${ticket.position - 1} ahead of you`}
            </p>
          </div>
          <p className="mt-4 text-xs text-slate-400">
            You can safely close this page — reopen the link anytime to check
            your place in line.
          </p>
        </>
      )}

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      {/* Notify + leave controls (hidden once called, where you just go up). */}
      <div className="mt-5 space-y-2">
        {!called && notifPerm === 'default' && (
          <button
            onClick={onEnableNotifications}
            className="w-full rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-100"
          >
            🔔 Notify me when it&apos;s my turn
          </button>
        )}
        {!called && notifPerm === 'granted' && (
          <p className="text-xs text-emerald-600">
            Notifications on — we&apos;ll alert you when you&apos;re called.
          </p>
        )}
        {!called && notifPerm === 'denied' && (
          <p className="text-xs text-slate-400">
            Notifications are blocked. Keep this page open and we&apos;ll chime
            when you&apos;re called.
          </p>
        )}
        {!closed && !cancelled && (
          <button
            onClick={onCancel}
            disabled={busy}
            className="w-full rounded-lg border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
          >
            {busy ? 'Leaving…' : 'Leave the queue'}
          </button>
        )}
      </div>
    </div>
  );
}

function QueueHeader({ queue }: { queue: PublicQueue }) {
  const statusLabel =
    queue.status === 'open'
      ? 'Open now'
      : queue.status === 'after_hours'
        ? 'Closed · outside hours'
        : 'Closed';
  const statusColor =
    queue.status === 'open'
      ? 'bg-emerald-50 text-emerald-700'
      : queue.status === 'after_hours'
        ? 'bg-amber-50 text-amber-700'
        : 'bg-red-50 text-red-700';
  return (
    <div className="text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={queue.businessImageUrl ?? '/logo.png'}
        alt={queue.businessName}
        className="mx-auto h-16 w-16 rounded-xl object-cover"
      />
      <h1 className="mt-3 text-xl font-bold text-slate-900">
        {queue.businessName}
      </h1>
      <p className="mt-1 text-sm text-slate-500">{queue.queueName}</p>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusColor}`}
        >
          {statusLabel}
        </span>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
          {queue.waiting} waiting
        </span>
        {queue.estimatedWaitMinutes !== null &&
          queue.estimatedWaitMinutes > 0 && (
            <span className="rounded-full bg-[var(--accent)]/10 px-2.5 py-0.5 text-xs font-semibold text-[var(--accent)]">
              ~{queue.estimatedWaitMinutes} min wait
            </span>
          )}
      </div>
    </div>
  );
}
