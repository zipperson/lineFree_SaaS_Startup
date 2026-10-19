'use client';

import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Modal } from '@/components/modal';
import { Reveal } from '@/components/ui';

// Shared press feedback: respond instantly on touch-down with a small,
// critically-damped scale (no overshoot). Apple-style directness.
const TAP = { scale: 0.97 };
const TAP_SPRING = { type: 'spring' as const, bounce: 0, duration: 0.25 };
import { useCustomer } from '@/lib/use-customer';
import { useResendCountdown } from '@/lib/use-resend-countdown';
import { enableWebPush } from '@/lib/web-push';
import {
  cancelReservation,
  cancelTicket,
  createReservation,
  joinQueue,
  listBusinesses,
  myReservations,
  myTickets,
  PublicApiError,
  resourceSlots,
  type DiscoveryBusiness,
  type MyReservation,
  type MyTicket,
  type Slot,
} from '@/lib/public-join-api';

type Tab = 'discover' | 'activity';

export default function CustomerWebApp() {
  const { token, ready, isLoggedIn, sendOtp, verify, logout } = useCustomer();

  if (!ready) {
    return (
      <Shell>
        <p className="py-20 text-center text-slate-400">Loading…</p>
      </Shell>
    );
  }
  if (!isLoggedIn) {
    return <LoginGate sendOtp={sendOtp} verify={verify} />;
  }
  return <AppHome token={token!} onLogout={logout} initialTab={readTabParam()} />;
}

// Allow deep-linking straight to "My Activity" (e.g. from a /b/[slug] link)
// via ?tab=activity. Read from the URL on the client to avoid needing a
// Suspense boundary for useSearchParams.
function readTabParam(): Tab {
  if (typeof window === 'undefined') return 'discover';
  return new URLSearchParams(window.location.search).get('tab') === 'activity'
    ? 'activity'
    : 'discover';
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto min-h-screen w-full max-w-md bg-slate-50 px-4 py-6">
      {children}
    </div>
  );
}

// ─── Login (phone + OTP) ───────────────────────────────────────────────────
function LoginGate({
  sendOtp,
  verify,
}: {
  sendOtp: (phone: string) => Promise<{ devCode?: string }>;
  verify: (phone: string, code: string, name?: string) => Promise<string>;
}) {
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resend = useResendCountdown();

  async function submitPhone(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await sendOtp(phone.trim());
      setDevCode(res.devCode ?? null);
      setStep('otp');
      resend.start();
    } catch (err) {
      setError(err instanceof PublicApiError ? err.message : 'Could not send code.');
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    if (!resend.canResend || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await sendOtp(phone.trim());
      setDevCode(res.devCode ?? null);
      resend.start();
    } catch (err) {
      setError(
        err instanceof PublicApiError ? err.message : 'Could not resend code.',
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
      await verify(phone.trim(), code.trim(), name.trim() || undefined);
    } catch (err) {
      setError(err instanceof PublicApiError ? err.message : 'Invalid or expired code.');
      setBusy(false);
    }
  }

  return (
    <Shell>
      <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
          LineFree
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Join queues and book reservations near you.
        </p>

        {step === 'phone' ? (
          <form onSubmit={submitPhone} className="mt-6 space-y-3">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name (optional)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
            />
            <input
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
              placeholder="e.g. +639171234567"
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
            />
            {error && <p className="text-sm text-red-600">{error}</p>}
            <motion.button
              type="submit"
              disabled={busy}
              whileTap={busy ? undefined : TAP}
              transition={TAP_SPRING}
              className="w-full rounded-lg bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {busy ? 'Sending…' : 'Continue'}
            </motion.button>
          </form>
        ) : (
          <form onSubmit={submitOtp} className="mt-6 space-y-3">
            <p className="text-sm text-slate-600">Enter the code sent to {phone}.</p>
            <input
              inputMode="numeric"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
              placeholder="123456"
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-center text-lg tracking-widest outline-none focus:border-[var(--accent)]"
            />
            {devCode && (
              <p className="text-center text-xs text-slate-400">Demo code: {devCode}</p>
            )}
            {error && <p className="text-sm text-red-600">{error}</p>}
            <motion.button
              type="submit"
              disabled={busy}
              whileTap={busy ? undefined : TAP}
              transition={TAP_SPRING}
              className="w-full rounded-lg bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {busy ? 'Verifying…' : 'Verify & continue'}
            </motion.button>
            <button
              type="button"
              onClick={resendCode}
              disabled={!resend.canResend || busy}
              className="w-full text-center text-sm font-medium text-[var(--accent)] disabled:text-slate-400"
            >
              {resend.canResend
                ? 'Resend code'
                : `Resend code in ${resend.seconds}s`}
            </button>
            <button
              type="button"
              onClick={() => setStep('phone')}
              className="w-full text-center text-sm text-slate-500"
            >
              Use a different number
            </button>
          </form>
        )}
      </div>
    </Shell>
  );
}

// ─── Signed-in app: Discover + My Activity ──────────────────────────────────
function AppHome({
  token,
  onLogout,
  initialTab = 'discover',
}: {
  token: string;
  onLogout: () => void;
  initialTab?: Tab;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [selected, setSelected] = useState<DiscoveryBusiness | null>(null);

  // Opportunistically set up web push once signed in.
  useEffect(() => {
    void enableWebPush(token);
  }, [token]);

  return (
    <Shell>
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
          LineFree
        </h1>
        <button onClick={onLogout} className="text-sm font-medium text-slate-500">
          Sign out
        </button>
      </div>

      <div className="mt-4 flex gap-2">
        {(['discover', 'activity'] as const).map((t) => {
          const activeTab = tab === t;
          return (
            <motion.button
              key={t}
              onClick={() => setTab(t)}
              whileTap={TAP}
              transition={TAP_SPRING}
              className={`relative rounded-full px-4 py-1.5 text-sm font-semibold capitalize ${
                activeTab ? 'text-white' : 'border border-slate-200 bg-white text-slate-600'
              }`}
            >
              {activeTab && (
                <motion.span
                  layoutId="go-tab-pill"
                  className="absolute inset-0 rounded-full bg-[var(--accent)]"
                  transition={{ type: 'spring', bounce: 0.2, duration: 0.4 }}
                />
              )}
              <span className="relative z-10">
                {t === 'activity' ? 'My Activity' : 'Discover'}
              </span>
            </motion.button>
          );
        })}
      </div>

      <div className="mt-5">
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ type: 'spring', bounce: 0, duration: 0.3 }}
          >
            {tab === 'discover' ? (
              <Discover token={token} onOpen={setSelected} />
            ) : (
              <Activity token={token} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <BusinessDetail
        business={selected}
        token={token}
        onClose={() => setSelected(null)}
      />
    </Shell>
  );
}

function statusChip(status: DiscoveryBusiness['status']) {
  if (status === 'open')
    return { label: 'Open now', cls: 'bg-emerald-50 text-emerald-700' };
  if (status === 'after_hours')
    return { label: 'Closed · hours', cls: 'bg-amber-50 text-amber-700' };
  return { label: 'Closed', cls: 'bg-red-50 text-red-700' };
}

function Discover({
  token,
  onOpen,
}: {
  token: string;
  onOpen: (b: DiscoveryBusiness) => void;
}) {
  const [all, setAll] = useState<DiscoveryBusiness[]>([]);
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listBusinesses(token)
      .then(setAll)
      .catch((e) =>
        setError(e instanceof PublicApiError ? e.message : 'Could not load.'),
      )
      .finally(() => setLoading(false));
  }, [token]);

  const items = all.filter(
    (b) =>
      q.trim() === '' ||
      b.name.toLowerCase().includes(q.toLowerCase()) ||
      b.category.toLowerCase().includes(q.toLowerCase()),
  );

  if (loading) return <p className="py-16 text-center text-slate-400">Loading…</p>;
  if (error) return <p className="py-16 text-center text-red-600">{error}</p>;

  return (
    <div>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search businesses…"
        className="mb-4 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
      />
      <div className="space-y-3">
        {items.map((b, i) => {
          const chip = statusChip(b.status);
          return (
            <Reveal key={b.id} index={i}>
            <motion.button
              onClick={() => onOpen(b)}
              whileTap={TAP}
              transition={TAP_SPRING}
              className="block w-full overflow-hidden rounded-2xl border border-slate-200 bg-white text-left"
            >
              <div className="relative aspect-[16/9] w-full bg-slate-100">
                {b.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={b.imageUrl}
                    alt={b.name}
                    className="h-full w-full object-cover"
                  />
                )}
                <span
                  className={`absolute bottom-2 left-2 rounded-full px-2.5 py-0.5 text-xs font-semibold ${chip.cls}`}
                >
                  {chip.label}
                </span>
              </div>
              <div className="p-3">
                <p className="font-bold text-slate-900">{b.name}</p>
                <p className="text-sm text-slate-500">
                  ★ {b.rating.toFixed(1)} · {b.category}
                </p>
                {b.address && (
                  <p className="mt-0.5 truncate text-xs text-slate-400">{b.address}</p>
                )}
              </div>
            </motion.button>
            </Reveal>
          );
        })}
        {items.length === 0 && (
          <p className="py-10 text-center text-sm text-slate-400">
            No businesses match your search.
          </p>
        )}
      </div>
    </div>
  );
}

// ─── Business detail: join a queue or reserve ───────────────────────────────
function BusinessDetail({
  business,
  token,
  onClose,
}: {
  business: DiscoveryBusiness | null;
  token: string;
  onClose: () => void;
}) {
  const [booking, setBooking] = useState<DiscoveryResourceSel | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const open = business?.status === 'open';

  async function join(queueId: string) {
    if (!business) return;
    setBusy(true);
    setMsg(null);
    try {
      const t = await joinQueue(queueId, token);
      setMsg(`You're in line — ticket #${t.number}.`);
    } catch (e) {
      setMsg(e instanceof PublicApiError ? e.message : 'Could not join.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={business !== null} onClose={onClose} className="max-w-md p-0">
      {business && (
        <div>
          <div className="relative aspect-[16/9] w-full bg-slate-100">
            {business.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={business.imageUrl}
                alt={business.name}
                className="h-full w-full rounded-t-2xl object-cover"
              />
            )}
          </div>
          <div className="p-5">
            <h2 className="text-lg font-bold text-slate-900">{business.name}</h2>
            <p className="text-sm text-slate-500">
              ★ {business.rating.toFixed(1)} · {business.category}
            </p>
            {business.description && (
              <p className="mt-2 text-sm text-slate-600">{business.description}</p>
            )}

            {msg && (
              <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
                {msg}
              </p>
            )}

            {!open && (
              <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-700">
                This business is currently closed.
              </p>
            )}

            {/* Queues */}
            {business.queues.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Join a queue
                </p>
                <div className="space-y-2">
                  {business.queues.map((qu) => (
                    <motion.button
                      key={qu.id}
                      disabled={!open || busy}
                      onClick={() => join(qu.id)}
                      whileTap={open && !busy ? TAP : undefined}
                      transition={TAP_SPRING}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
                    >
                      <span>{qu.name}</span>
                      <span className="text-[var(--accent)]">Join →</span>
                    </motion.button>
                  ))}
                </div>
              </div>
            )}

            {/* Resources */}
            {business.resources.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Book a reservation
                </p>
                <div className="space-y-2">
                  {business.resources.map((res) => (
                    <motion.button
                      key={res.id}
                      disabled={!open}
                      onClick={() =>
                        setBooking({ resourceId: res.id, name: res.name })
                      }
                      whileTap={open ? TAP : undefined}
                      transition={TAP_SPRING}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
                    >
                      <span>{res.name}</span>
                      <span className="text-[var(--accent)]">Reserve →</span>
                    </motion.button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {booking && (
            <BookingSheet
              resourceId={booking.resourceId}
              resourceName={booking.name}
              token={token}
              onClose={() => setBooking(null)}
              onBooked={() => {
                setBooking(null);
                setMsg('Reservation requested — awaiting confirmation.');
              }}
            />
          )}
        </div>
      )}
    </Modal>
  );
}

interface DiscoveryResourceSel {
  resourceId: string;
  name: string;
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}
function fmtSlot(iso: string): string {
  const d = new Date(iso);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${m.toString().padStart(2, '0')} ${ampm}`;
}

function BookingSheet({
  resourceId,
  resourceName,
  token,
  onClose,
  onBooked,
}: {
  resourceId: string;
  resourceName: string;
  token: string;
  onClose: () => void;
  onBooked: () => void;
}) {
  const [date, setDate] = useState(todayStr());
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    resourceSlots(resourceId, date, token)
      .then(setSlots)
      .catch((e) =>
        setError(e instanceof PublicApiError ? e.message : 'Could not load slots.'),
      )
      .finally(() => setLoading(false));
  }, [resourceId, date, token]);

  useEffect(() => {
    load();
  }, [load]);

  async function book(startTime: string) {
    setBusy(true);
    setError(null);
    try {
      await createReservation(resourceId, startTime, token);
      onBooked();
    } catch (e) {
      setError(e instanceof PublicApiError ? e.message : 'Could not book.');
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} className="max-w-md p-5">
      <div>
        <h3 className="text-lg font-bold text-slate-900">Reserve · {resourceName}</h3>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="mt-3 rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-[var(--accent)]"
        />
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        {loading ? (
          <p className="py-8 text-center text-sm text-slate-400">Loading slots…</p>
        ) : (
          <div className="mt-4 grid grid-cols-3 gap-2">
            {slots.map((s) => (
              <motion.button
                key={s.startTime}
                disabled={!s.available || busy}
                onClick={() => book(s.startTime)}
                whileTap={s.available && !busy ? { scale: 0.95 } : undefined}
                transition={TAP_SPRING}
                className={`rounded-lg border px-2 py-2 text-sm font-medium transition ${
                  s.available
                    ? 'border-slate-200 text-slate-800 hover:bg-slate-50'
                    : 'border-slate-100 text-slate-300 line-through'
                }`}
              >
                {fmtSlot(s.startTime)}
              </motion.button>
            ))}
            {slots.length === 0 && (
              <p className="col-span-3 py-8 text-center text-sm text-slate-400">
                No slots available on this day.
              </p>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

// ─── My activity: tickets + reservations ────────────────────────────────────
function Activity({ token }: { token: string }) {
  const [tickets, setTickets] = useState<MyTicket[]>([]);
  const [reservations, setReservations] = useState<MyReservation[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    Promise.all([myTickets(token), myReservations(token)])
      .then(([t, r]) => {
        setTickets(t);
        setReservations(r);
      })
      .catch((e) =>
        setError(e instanceof PublicApiError ? e.message : 'Could not load.'),
      )
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 6000);
    return () => clearInterval(timer);
  }, [load]);

  async function leaveQueue(id: string) {
    await cancelTicket(id, token);
    load();
  }
  async function cancelRes(id: string) {
    await cancelReservation(id, token);
    load();
  }

  if (loading) return <p className="py-16 text-center text-slate-400">Loading…</p>;
  if (error) return <p className="py-16 text-center text-red-600">{error}</p>;

  return (
    <div className="space-y-6">
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
          Active queues ({tickets.length})
        </p>
        {tickets.length === 0 ? (
          <p className="text-sm text-slate-400">You&apos;re not in any queues.</p>
        ) : (
          <div className="space-y-2">
            {tickets.map((t) => {
              const called = t.status === 'CALLED' || t.status === 'SERVING';
              return (
                <div
                  key={t.id}
                  className="rounded-xl border border-slate-200 bg-white p-3"
                >
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-slate-900">
                      {t.business?.name ?? t.queue?.name ?? 'Queue'}
                    </p>
                    <span
                      className={`text-sm font-semibold ${
                        called ? 'text-emerald-600' : 'text-[var(--accent)]'
                      }`}
                    >
                      {called ? "It's your turn" : `#${t.position} in line`}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    {t.queue?.name} · Ticket #{t.number}
                  </p>
                  <button
                    onClick={() => leaveQueue(t.id)}
                    className="mt-2 text-sm font-medium text-red-600"
                  >
                    Leave queue
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
          Reservations ({reservations.length})
        </p>
        {reservations.length === 0 ? (
          <p className="text-sm text-slate-400">No reservations.</p>
        ) : (
          <div className="space-y-2">
            {reservations.map((r) => (
              <div
                key={r.id}
                className="rounded-xl border border-slate-200 bg-white p-3"
              >
                <div className="flex items-center justify-between">
                  <p className="font-bold text-slate-900">
                    {r.business?.name ?? r.resource?.name ?? 'Reservation'}
                  </p>
                  <span className="text-xs font-semibold text-slate-500">
                    {r.status === 'PENDING' ? 'Pending' : 'Confirmed'}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  {r.resource?.name} · {fmtSlot(r.startTime)}
                </p>
                {(r.status === 'PENDING' || r.status === 'BOOKED') && (
                  <button
                    onClick={() => cancelRes(r.id)}
                    className="mt-2 text-sm font-medium text-red-600"
                  >
                    Cancel
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
