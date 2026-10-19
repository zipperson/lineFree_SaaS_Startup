'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { Modal } from '@/components/modal';
import { Reveal } from '@/components/ui';
import { useCustomer } from '@/lib/use-customer';
import { useResendCountdown } from '@/lib/use-resend-countdown';
import { enableWebPush } from '@/lib/web-push';
import {
  createReservation,
  getBusinessBySlug,
  joinQueue,
  PublicApiError,
  resourceSlots,
  type DiscoveryBusiness,
  type DiscoveryResource,
  type Slot,
} from '@/lib/public-join-api';

// Instant, critically-damped press feedback (apple-style directness).
const TAP = { scale: 0.97 };
const TAP_SPRING = { type: 'spring' as const, bounce: 0, duration: 0.25 };

/**
 * Public per-business landing page (/b/[slug]) — the single link an owner
 * shares on Google Maps / Facebook. Resolves the business by its frozen slug
 * with NO auth so it renders immediately; joining a queue or booking a
 * reservation then requires a phone+OTP session (reused from the rest of the
 * customer web surface via `useCustomer`).
 */
export default function BusinessLandingPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const [business, setBusiness] = useState<DiscoveryBusiness | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    getBusinessBySlug(slug)
      .then(setBusiness)
      .catch((e) =>
        setError(
          e instanceof PublicApiError
            ? e.message
            : 'Could not load this business.',
        ),
      )
      .finally(() => setLoaded(true));
  }, [slug]);

  if (!loaded) {
    return (
      <Shell>
        <p className="py-24 text-center text-slate-400">Loading…</p>
      </Shell>
    );
  }

  if (!business) {
    return (
      <Shell>
        <div className="py-20 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-2xl">
            ⚠️
          </div>
          <h1 className="text-lg font-bold text-slate-900">Business not found</h1>
          <p className="mt-2 text-sm text-slate-500">
            {error ?? 'This link may be incorrect or no longer active.'}
          </p>
        </div>
      </Shell>
    );
  }

  return <BusinessLanding business={business} />;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto min-h-screen w-full max-w-md bg-slate-50 px-4 py-6">
      {children}
    </div>
  );
}

function statusChip(status: DiscoveryBusiness['status']) {
  if (status === 'open')
    return { label: 'Open now', cls: 'bg-emerald-50 text-emerald-700' };
  if (status === 'after_hours')
    return { label: 'Closed · hours', cls: 'bg-amber-50 text-amber-700' };
  return { label: 'Closed', cls: 'bg-red-50 text-red-700' };
}

interface ResourceSel {
  resourceId: string;
  name: string;
}

function BusinessLanding({ business }: { business: DiscoveryBusiness }) {
  // Customer session (phone+OTP). Reused across the customer web surface.
  const { token, ready, isLoggedIn, sendOtp, verify } = useCustomer();

  const [booking, setBooking] = useState<ResourceSel | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  // Whether `msg` is a success (join/reserve done) vs an error — gates the
  // "View in My Activity" CTA so it never shows under a failure message.
  const [msgOk, setMsgOk] = useState(false);
  const [busy, setBusy] = useState(false);
  // A pending action captured before login, replayed once authenticated.
  const [pending, setPending] = useState<
    | { kind: 'join'; queueId: string }
    | { kind: 'reserve'; resourceId: string; name: string }
    | null
  >(null);
  const [showLogin, setShowLogin] = useState(false);

  const open = business.status === 'open';
  const chip = statusChip(business.status);

  // Opportunistically set up web push once we have a session.
  useEffect(() => {
    if (token) void enableWebPush(token);
  }, [token]);

  const doJoin = useCallback(
    async (queueId: string, customerToken: string) => {
      setBusy(true);
      setMsg(null);
      try {
        const t = await joinQueue(queueId, customerToken);
        setMsg(`You're in line — ticket #${t.number}.`);
        setMsgOk(true);
      } catch (e) {
        setMsg(e instanceof PublicApiError ? e.message : 'Could not join.');
        setMsgOk(false);
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  // Gate an action behind login: if already signed in, run it now; otherwise
  // stash it and open the login sheet to replay after verification.
  function requireAuth(action: typeof pending) {
    if (isLoggedIn && token) {
      if (action?.kind === 'join') void doJoin(action.queueId, token);
      else if (action?.kind === 'reserve')
        setBooking({ resourceId: action.resourceId, name: action.name });
      return;
    }
    setPending(action);
    setShowLogin(true);
  }

  // Called by the login sheet once a token is obtained.
  function onAuthed(customerToken: string) {
    setShowLogin(false);
    const action = pending;
    setPending(null);
    if (action?.kind === 'join') void doJoin(action.queueId, customerToken);
    else if (action?.kind === 'reserve')
      setBooking({ resourceId: action.resourceId, name: action.name });
  }

  return (
    <Shell>
      {/* Top bar: brand + session entry point. Signed-in customers get a link
          to the full app's "My Activity" (all their queues/reservations across
          businesses, persistent); signed-out visitors get a Sign in button. */}
      <div className="mb-3 flex items-center justify-between">
        <a
          href="/go"
          className="text-sm font-extrabold tracking-tight text-slate-900"
        >
          LineFree
        </a>
        {ready &&
          (isLoggedIn ? (
            <a
              href="/go?tab=activity"
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[var(--accent)]"
            >
              My Activity →
            </a>
          ) : (
            <motion.button
              onClick={() => {
                setPending(null);
                setShowLogin(true);
              }}
              whileTap={TAP}
              transition={TAP_SPRING}
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600"
            >
              Sign in
            </motion.button>
          ))}
      </div>

      <Reveal index={0}>
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="relative aspect-[16/9] w-full bg-slate-100">
            {business.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={business.imageUrl}
                alt={business.name}
                className="h-full w-full object-cover"
              />
            )}
            <span
              className={`absolute bottom-2 left-2 rounded-full px-2.5 py-0.5 text-xs font-semibold ${chip.cls}`}
            >
              {chip.label}
            </span>
          </div>
          <div className="p-4">
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
              {business.name}
            </h1>
            <p className="text-sm text-slate-500">
              ★ {business.rating.toFixed(1)} · {business.category}
            </p>
            {business.address && (
              <p className="mt-0.5 text-xs text-slate-400">{business.address}</p>
            )}
            {business.description && (
              <p className="mt-2 text-sm text-slate-600">
                {business.description}
              </p>
            )}
          </div>
        </div>
      </Reveal>

      {msg && (
        <Reveal index={1}>
          <div
            className={`mt-4 rounded-lg px-3 py-2.5 text-sm font-medium ${
              msgOk ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
            }`}
          >
            <p>{msg}</p>
            {msgOk && (
              <a
                href="/go?tab=activity"
                className="mt-1 inline-block font-semibold text-[var(--accent)] underline-offset-2 hover:underline"
              >
                View in My Activity →
              </a>
            )}
          </div>
        </Reveal>
      )}

      {!open && (
        <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-700">
          This business is currently closed.
        </p>
      )}

      {/* Queues */}
      {business.queues.length > 0 && (
        <Reveal index={2} className="mt-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
            Join a queue
          </p>
          <div className="space-y-2">
            {business.queues.map((qu) => (
              <motion.button
                key={qu.id}
                disabled={!open || busy}
                onClick={() => requireAuth({ kind: 'join', queueId: qu.id })}
                whileTap={open && !busy ? TAP : undefined}
                transition={TAP_SPRING}
                className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
              >
                <span>{qu.name}</span>
                <span className="text-[var(--accent)]">Join →</span>
              </motion.button>
            ))}
          </div>
        </Reveal>
      )}

      {/* Bookable resources */}
      {business.resources.length > 0 && (
        <Reveal index={3} className="mt-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
            Book a reservation
          </p>
          <div className="space-y-2">
            {business.resources.map((res: DiscoveryResource) => (
              <motion.button
                key={res.id}
                disabled={!open}
                onClick={() =>
                  requireAuth({
                    kind: 'reserve',
                    resourceId: res.id,
                    name: res.name,
                  })
                }
                whileTap={open ? TAP : undefined}
                transition={TAP_SPRING}
                className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
              >
                <span>{res.name}</span>
                <span className="text-[var(--accent)]">Reserve →</span>
              </motion.button>
            ))}
          </div>
        </Reveal>
      )}

      {business.queues.length === 0 && business.resources.length === 0 && (
        <p className="mt-8 text-center text-sm text-slate-400">
          This business hasn&apos;t set up any queues or reservations yet.
        </p>
      )}

      <p className="mt-8 text-center text-xs text-slate-300">
        Powered by LineFree
      </p>

      {/* Login sheet (phone + OTP), shown only when an action needs auth. */}
      <LoginSheet
        open={showLogin}
        onClose={() => {
          setShowLogin(false);
          setPending(null);
        }}
        sendOtp={sendOtp}
        verify={verify}
        onAuthed={onAuthed}
      />

      {/* Booking sheet for a chosen resource. */}
      {booking && token && (
        <BookingSheet
          resourceId={booking.resourceId}
          resourceName={booking.name}
          token={token}
          onClose={() => setBooking(null)}
          onBooked={() => {
            setBooking(null);
            setMsg('Reservation requested — awaiting confirmation.');
            setMsgOk(true);
          }}
        />
      )}
    </Shell>
  );
}

// ─── Login sheet (phone + OTP) ──────────────────────────────────────────────
function LoginSheet({
  open,
  onClose,
  sendOtp,
  verify,
  onAuthed,
}: {
  open: boolean;
  onClose: () => void;
  sendOtp: (phone: string) => Promise<{ devCode?: string }>;
  verify: (phone: string, code: string, name?: string) => Promise<string>;
  onAuthed: (token: string) => void;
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
      setError(
        err instanceof PublicApiError ? err.message : 'Could not send code.',
      );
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
      const token = await verify(phone.trim(), code.trim(), name.trim() || undefined);
      onAuthed(token);
    } catch (err) {
      setError(
        err instanceof PublicApiError ? err.message : 'Invalid or expired code.',
      );
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} className="max-w-md p-5">
      <h2 className="text-lg font-bold text-slate-900">
        {step === 'phone' ? 'Verify your number' : 'Enter your code'}
      </h2>
      <p className="mt-1 text-sm text-slate-500">
        {step === 'phone'
          ? 'We text a quick code to confirm it’s you before you join or book.'
          : `Enter the code sent to ${phone}.`}
      </p>

      {step === 'phone' ? (
        <form onSubmit={submitPhone} className="mt-4 space-y-3">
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
        <form onSubmit={submitOtp} className="mt-4 space-y-3">
          <input
            inputMode="numeric"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
            placeholder="123456"
            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-center text-lg tracking-widest outline-none focus:border-[var(--accent)]"
          />
          {devCode && (
            <p className="text-center text-xs text-slate-400">
              Demo code: {devCode}
            </p>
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
    </Modal>
  );
}

// ─── Booking sheet (slot picker) ────────────────────────────────────────────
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
        <AnimatePresence mode="wait">
          <motion.div
            key={date}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ type: 'spring', bounce: 0, duration: 0.25 }}
            className="mt-4 grid grid-cols-3 gap-2"
          >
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
          </motion.div>
        </AnimatePresence>
      )}
    </Modal>
  );
}
