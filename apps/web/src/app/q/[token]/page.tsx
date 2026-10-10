'use client';

import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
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

type Step = 'loading' | 'landing' | 'phone' | 'otp' | 'joined' | 'invalid';

const ACTIVE_TICKET_STATUSES = ['WAITING', 'CALLED', 'SERVING'];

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
  // when they get called — even across page reopens.
  useEffect(() => {
    if (step !== 'joined' || !ticket) return;
    const customerToken = getCustomerToken();
    if (!customerToken) return;
    if (['DONE', 'CANCELLED', 'NO_SHOW'].includes(ticket.status)) return;

    const timer = setInterval(async () => {
      try {
        const tickets = await myTickets(customerToken);
        const mine = tickets.find((t) => t.id === ticket.id);
        if (mine) {
          setTicket({
            id: mine.id,
            number: mine.number,
            position: mine.position,
            status: mine.status,
          });
        }
      } catch {
        /* transient network error — keep the last known state */
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [step, ticket]);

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
    } catch (e) {
      setError(
        e instanceof PublicApiError ? e.message : 'Could not send the code.',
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
              </form>
            )}

            {step === 'joined' && ticket && (
              <JoinedView ticket={ticket} />
            )}
          </>
        )}
      </div>
    </div>
  );
}

function JoinedView({ ticket }: { ticket: JoinedTicket }) {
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

  if (called) {
    return (
      <div className="mt-6 text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-3xl">
          🔔
        </div>
        <h2 className="text-xl font-extrabold text-emerald-700">
          It&apos;s your turn!
        </h2>
        <div className="mt-4 rounded-xl bg-emerald-50 py-5">
          <p className="text-xs uppercase tracking-wide text-emerald-500">
            Now calling
          </p>
          <p className="text-5xl font-extrabold text-emerald-600">
            #{ticket.number}
          </p>
        </div>
        <p className="mt-4 text-sm font-medium text-slate-600">
          Please proceed to the counter.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-6 text-center">
      <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-3xl">
        ✅
      </div>
      <h2 className="text-lg font-bold text-slate-900">You&apos;re in line!</h2>
      <div className="mt-4 rounded-xl bg-slate-50 py-5">
        <p className="text-xs uppercase tracking-wide text-slate-400">
          Your number
        </p>
        <p className="text-4xl font-extrabold text-emerald-600">
          #{ticket.number}
        </p>
        <p className="mt-2 text-sm text-slate-500">
          {ticket.position <= 1
            ? 'You are next!'
            : `${ticket.position - 1} ahead of you`}
        </p>
      </div>
      <p className="mt-4 text-xs text-slate-400">
        You can safely close this page — reopen the link anytime to check your
        place in line. You&apos;ll see when it&apos;s your turn.
      </p>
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
      <div className="mt-3 flex items-center justify-center gap-2">
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusColor}`}
        >
          {statusLabel}
        </span>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
          {queue.waiting} waiting
        </span>
      </div>
    </div>
  );
}
