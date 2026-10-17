'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { useOwnerGuard } from '@/lib/use-owner-guard';
import {
  listBusinessComplaints,
  replyToComplaint,
  resolveComplaint,
} from '@/lib/complaint-api';
import { useBusinessName } from '@/lib/use-business';
import { usePoll } from '@/lib/use-poll';
import {
  Card,
  GhostButton,
  PageHeader,
  PrimaryButton,
  Reveal,
  StatusPill,
} from '@/components/ui';
import type { Complaint } from '@/lib/types';

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function customerLabel(c: Complaint): string {
  if (!c.customer) return 'Anonymous';
  return c.customer.name || c.customer.phone;
}

export default function ComplaintsPage() {
  const isOwner = useOwnerGuard();
  const businessName = useBusinessName();
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(() => {
    listBusinessComplaints()
      .then(setComplaints)
      .catch((e) =>
        setError(
          e instanceof ApiError ? e.message : 'Failed to load complaints',
        ),
      );
  }, []);

  useEffect(() => {
    if (isOwner) load();
  }, [isOwner, load]);

  // Poll so complaints submitted from the mobile app appear without a refresh.
  usePoll(
    useCallback(() => {
      if (isOwner) load();
    }, [isOwner, load]),
    8000,
  );

  if (!isOwner) return null;

  async function resolve(c: Complaint) {
    setBusyId(c.id);
    setError(null);
    try {
      await resolveComplaint(c.id);
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to resolve');
    } finally {
      setBusyId(null);
    }
  }

  const open = complaints.filter((c) => c.status === 'OPEN');
  const resolved = complaints.filter((c) => c.status === 'RESOLVED');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Complaints"
        subtitle="Review and resolve feedback submitted by your customers."
        businessName={businessName ?? undefined}
      />

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <Reveal index={0} className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Open" value={String(open.length)} />
        <StatCard label="Resolved" value={String(resolved.length)} />
        <StatCard label="Total" value={String(complaints.length)} />
      </Reveal>

      <Reveal index={1}>
      <Card>
        <h2 className="mb-4 text-lg font-semibold text-slate-900">
          All Complaints ({complaints.length})
        </h2>
        {complaints.length === 0 ? (
          <p className="py-8 text-center text-slate-400">
            No complaints yet.
          </p>
        ) : (
          <div className="space-y-3">
            {complaints.map((c, i) => (
              <Reveal key={c.id} index={i}>
                <ComplaintRow
                  complaint={c}
                  busy={busyId === c.id}
                  onResolve={() => resolve(c)}
                  onReplied={load}
                  setError={setError}
                />
              </Reveal>
            ))}
          </div>
        )}
      </Card>
      </Reveal>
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

function ComplaintRow({
  complaint: c,
  busy,
  onResolve,
  onReplied,
  setError,
}: {
  complaint: Complaint;
  busy: boolean;
  onResolve: () => void;
  onReplied: () => void;
  setError: (m: string | null) => void;
}) {
  const [replying, setReplying] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  async function send() {
    if (!draft.trim()) return;
    setSending(true);
    setError(null);
    try {
      await replyToComplaint(c.id, draft.trim());
      setReplying(false);
      setDraft('');
      onReplied();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to send reply');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="rounded-xl border border-slate-100 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold text-slate-900">{c.subject}</h3>
            <StatusPill status={c.status} />
          </div>
          <p className="mt-1 text-sm text-slate-600">{c.message}</p>
          <p className="mt-2 text-xs text-slate-400">
            {customerLabel(c)} · {fmtDate(c.createdAt)}
            {c.resolvedAt ? ` · resolved ${fmtDate(c.resolvedAt)}` : ''}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          {!c.reply && !replying && (
            <GhostButton disabled={busy} onClick={() => setReplying(true)}>
              Reply
            </GhostButton>
          )}
          {c.status === 'OPEN' && (
            <PrimaryButton disabled={busy} onClick={onResolve}>
              {busy ? 'Resolving…' : 'Mark Resolved'}
            </PrimaryButton>
          )}
        </div>
      </div>

      {/* Existing reply */}
      {c.reply && (
        <div className="mt-3 rounded-lg border border-[var(--accent)]/20 bg-[var(--accent)]/5 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
            Your reply
            {c.repliedAt ? ` · ${fmtDate(c.repliedAt)}` : ''}
          </p>
          <p className="mt-1 text-sm text-slate-700">{c.reply}</p>
          <button
            onClick={() => {
              setDraft(c.reply ?? '');
              setReplying(true);
            }}
            className="mt-2 text-xs font-semibold text-[var(--accent)] hover:underline"
          >
            Edit reply
          </button>
        </div>
      )}

      {/* Reply composer */}
      {replying && (
        <div className="mt-3">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={3}
            autoFocus
            placeholder="Write a reply to the customer…"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
          />
          <div className="mt-2 flex justify-end gap-2">
            <GhostButton
              disabled={sending}
              onClick={() => {
                setReplying(false);
                setDraft('');
              }}
            >
              Cancel
            </GhostButton>
            <PrimaryButton disabled={sending || !draft.trim()} onClick={send}>
              {sending ? 'Sending…' : 'Send Reply'}
            </PrimaryButton>
          </div>
        </div>
      )}
    </div>
  );
}
