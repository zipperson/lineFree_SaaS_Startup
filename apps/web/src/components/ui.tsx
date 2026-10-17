'use client';

import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { useBusinessStatus } from '@/lib/use-business';

/**
 * Reveal — fades + lifts content into place when it mounts (i.e. when API
 * data arrives), instead of popping in. Apple-style: a critically-damped
 * spring (no distracting overshoot for content that simply appeared), moving
 * only `transform`/`opacity` so it stays on the compositor. Reduced-motion is
 * honored globally by <MotionConfig reducedMotion="user"> in the root layout,
 * which collapses this to a plain cross-fade.
 *
 * Use `index` to stagger a list so rows cascade in rather than arriving as one
 * block — a small input (one API resolve) becomes a lively output.
 */
export function Reveal({
  children,
  index = 0,
  className = '',
  y = 8,
}: {
  children: ReactNode;
  /** Position in a list; multiplies the entrance delay for a stagger. */
  index?: number;
  className?: string;
  /** How far (px) the content lifts from. Keep small for subtlety. */
  y?: number;
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        type: 'spring',
        bounce: 0,
        duration: 0.45,
        // Cap the cascade so long lists don't feel sluggish at the tail.
        delay: Math.min(index * 0.05, 0.4),
      }}
    >
      {children}
    </motion.div>
  );
}

/**
 * A soft shimmering placeholder block shown while data loads, so the layout
 * holds its shape and the real content can cross-fade in over it.
 */
export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-lg bg-slate-100 dark:bg-slate-700/40 ${className}`}
    />
  );
}

/** Page header: bold title + subtitle on the left, actions (bell, business pill) on the right. */
export function PageHeader({
  title,
  subtitle,
  businessName,
  actions,
}: {
  title: string;
  subtitle?: string;
  businessName?: string;
  // Optional extra controls rendered on the right, before the bell + pill.
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <h1 className="text-xl font-bold leading-tight tracking-tight text-slate-900 sm:text-2xl">
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:justify-end">
        {actions}
        <button
          type="button"
          aria-label="Notifications"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition-transform duration-100 hover:bg-slate-50 active:scale-90"
        >
          <BellIcon />
        </button>
        {businessName && <BusinessStatusPill name={businessName} />}
      </div>
    </div>
  );
}

/**
 * The business pill in the header. Its dot reflects live status:
 *   green  = open now
 *   orange = open today but outside hours (after-hours)
 *   red    = closed (manually closed, or no hours today)
 */
function BusinessStatusPill({ name }: { name: string }) {
  const status = useBusinessStatus();
  const dot =
    status === 'open'
      ? 'bg-emerald-400'
      : status === 'after_hours'
        ? 'bg-amber-400'
        : status === 'closed'
          ? 'bg-red-400'
          : 'bg-slate-300';
  const label =
    status === 'open'
      ? 'Open now'
      : status === 'after_hours'
        ? 'After hours'
        : status === 'closed'
          ? 'Closed'
          : '';
  return (
    <span
      className="inline-flex min-w-0 items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700"
      title={label ? `${name} — ${label}` : name}
    >
      <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
      <span className="truncate">{name}</span>
    </span>
  );
}

/** White rounded card container. */
export function Card({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm ${className}`}
    >
      {children}
    </div>
  );
}

type PillTone = 'waiting' | 'progress' | 'completed' | 'danger' | 'neutral' | 'info';

const PILL_STYLES: Record<PillTone, string> = {
  waiting: 'text-blue-600',
  info: 'text-blue-600',
  progress: 'bg-amber-100 text-amber-700',
  completed: 'bg-emerald-100 text-emerald-700',
  danger: 'bg-red-100 text-red-700',
  neutral: 'bg-slate-100 text-slate-600',
};

/** Maps a ticket/reservation status to a styled pill. */
export function StatusPill({ status }: { status: string }) {
  const tone = statusToTone(status);
  const label = prettyStatus(status);
  // "waiting"/"info" render as plain colored text (no bg) to match Figma.
  const plain = tone === 'waiting' || tone === 'info';
  return (
    <span
      className={`inline-flex items-center rounded-full text-xs font-semibold ${
        plain ? '' : 'px-2.5 py-0.5'
      } ${PILL_STYLES[tone]}`}
    >
      {label}
    </span>
  );
}

function statusToTone(status: string): PillTone {
  switch (status) {
    case 'WAITING':
      return 'waiting';
    case 'CALLED':
      return 'info';
    case 'SERVING':
      return 'progress';
    case 'DONE':
    case 'COMPLETED':
    case 'BOOKED':
    case 'RESOLVED':
      return 'completed';
    case 'PENDING':
    case 'OPEN':
      return 'progress';
    case 'NO_SHOW':
    case 'CANCELLED':
    case 'DENIED':
      return 'danger';
    default:
      return 'neutral';
  }
}

function prettyStatus(status: string): string {
  const map: Record<string, string> = {
    WAITING: 'Waiting',
    CALLED: 'Called',
    SERVING: 'In-Progress',
    DONE: 'Completed',
    COMPLETED: 'Completed',
    BOOKED: 'Confirmed',
    PENDING: 'Pending',
    NO_SHOW: 'No Show',
    CANCELLED: 'Cancelled',
    DENIED: 'Denied',
    OPEN: 'Open',
    RESOLVED: 'Resolved',
  };
  return map[status] ?? status;
}

// Shared button sizing so every action button (Accept, Reject, Complete,
// Cancel, Call Now, Serve, …) renders at the same height and a consistent
// min-width, keeping table/row action groups visually uniform.
// `full` makes the button stretch (used for form submits / full-width CTAs).
const BTN_BASE =
  'inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-transform duration-100 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100';
const BTN_MINW = 'min-w-[88px]';

/** Primary violet button. */
export function PrimaryButton({
  children,
  onClick,
  disabled,
  type = 'button',
  full = false,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  type?: 'button' | 'submit';
  full?: boolean;
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`${BTN_BASE} ${full ? 'w-full' : BTN_MINW} bg-[var(--accent)] text-white hover:opacity-90 ${className}`}
    >
      {children}
    </button>
  );
}

/** Neutral/secondary outlined button. Same height/min-width as PrimaryButton. */
export function GhostButton({
  children,
  onClick,
  disabled,
  tone = 'neutral',
  type = 'button',
  full = false,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  tone?: 'neutral' | 'danger';
  type?: 'button' | 'submit';
  full?: boolean;
  className?: string;
}) {
  const toneCls =
    tone === 'danger'
      ? 'border-red-200 text-red-600 hover:bg-red-50'
      : 'border-slate-200 text-slate-700 hover:bg-slate-50';
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`${BTN_BASE} ${full ? 'w-full' : BTN_MINW} border bg-white font-medium ${toneCls} ${className}`}
    >
      {children}
    </button>
  );
}

/** Small icon button for row actions (edit / delete). */
export function IconButton({
  label,
  onClick,
  disabled,
  tone = 'neutral',
  children,
}: {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  tone?: 'neutral' | 'danger';
  children: ReactNode;
}) {
  const toneCls =
    tone === 'danger'
      ? 'text-red-500 hover:bg-red-50'
      : 'text-slate-500 hover:bg-slate-100';
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`flex h-8 w-8 items-center justify-center rounded-lg transition-transform duration-100 active:scale-90 disabled:opacity-40 disabled:active:scale-100 ${toneCls}`}
    >
      {children}
    </button>
  );
}

export function PencilIcon() {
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
      <path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
      <path d="m15 5 4 4" />
    </svg>
  );
}

export function TrashIcon() {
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
      <path d="M3 6h18" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}
