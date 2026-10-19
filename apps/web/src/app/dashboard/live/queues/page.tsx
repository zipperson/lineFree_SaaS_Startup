'use client';

import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ApiError } from '@/lib/api';
import {
  addWalkIn,
  callNext,
  callTicket,
  completeTicket,
  createQueue,
  deleteQueue,
  getQueueDetail,
  listQueues,
  noShowTicket,
  serveTicket,
  updateQueue,
} from '@/lib/queue-api';
import { useQueueSocket } from '@/lib/use-queue-socket';
import { useBusinessName } from '@/lib/use-business';
import { usePoll } from '@/lib/use-poll';
import { useToast } from '@/lib/toast';
import { listServices } from '@/lib/catalog-api';
import {
  Card,
  GhostButton,
  PageHeader,
  PrimaryButton,
  StatusPill,
} from '@/components/ui';
import { QueueQrModal } from '@/components/queue-qr-modal';
import { Modal } from '@/components/modal';
import { AnimatePresence, motion } from 'motion/react';
import type {
  QueueDetail,
  QueueSummary,
  Service,
  TicketWithCustomer,
} from '@/lib/types';

function minutesSince(iso: string): number {
  if (!iso) return 0;
  const diff = Date.now() - new Date(iso).getTime();
  return Math.max(0, Math.floor(diff / 60000));
}

export default function LiveQueuesPage() {
  const businessName = useBusinessName();
  const router = useRouter();
  const toast = useToast();
  const [queues, setQueues] = useState<QueueSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<QueueDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showWalkIn, setShowWalkIn] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [showManage, setShowManage] = useState(false);
  const [services, setServices] = useState<Service[]>([]);
  const [sort, setSort] = useState<{
    key: 'number' | 'customer' | 'service' | 'wait' | 'status';
    dir: 'asc' | 'desc';
  }>({ key: 'wait', dir: 'desc' });

  const { state } = useQueueSocket(selectedId);

  useEffect(() => {
    listServices()
      .then(setServices)
      .catch(() => {
        /* services are optional for the walk-in form */
      });
  }, []);

  const loadQueues = useCallback(() => {
    listQueues()
      .then((qs) => {
        setQueues(qs);
        if (qs.length > 0) setSelectedId((cur) => cur ?? qs[0].id);
      })
      .catch((e) =>
        setError(e instanceof ApiError ? e.message : 'Failed to load queues'),
      );
  }, []);

  useEffect(() => {
    loadQueues();
  }, [loadQueues]);

  const loadDetail = useCallback((id: string) => {
    getQueueDetail(id)
      .then(setDetail)
      .catch((e) =>
        setError(e instanceof ApiError ? e.message : 'Failed to load queue'),
      );
  }, []);

  useEffect(() => {
    if (selectedId) {
      setDetail(null);
      loadDetail(selectedId);
    }
  }, [selectedId, loadDetail]);

  // Re-fetch detail (for customer names) when the socket signals a change.
  useEffect(() => {
    if (state && selectedId) loadDetail(selectedId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.at]);

  // Fallback polling in case the socket misses an event (e.g. a customer joins
  // a queue the staff isn't currently viewing). Keeps counts + detail fresh.
  usePoll(
    useCallback(() => {
      loadQueues();
      if (selectedId) loadDetail(selectedId);
    }, [loadQueues, loadDetail, selectedId]),
    5000,
  );

  const tickets = detail?.tickets ?? [];
  const waiting = tickets
    .filter((t) => t.status === 'WAITING')
    .sort((a, b) => a.position - b.position);
  const active = tickets.filter(
    (t) => t.status === 'CALLED' || t.status === 'SERVING',
  );
  const nextUp = waiting[0];
  const avgWait =
    waiting.length > 0
      ? Math.round(
          waiting.reduce((s, t) => s + minutesSince(t.createdAt), 0) /
            waiting.length,
        )
      : 0;

  // Active + waiting rows, sorted by the chosen column/direction.
  const rows = [...active, ...waiting];
  const serviceNameOf = (t: TicketWithCustomer) =>
    t.service?.name ?? detail?.queue.service?.name ?? '';
  const sortedRows = [...rows].sort((a, b) => {
    const mul = sort.dir === 'asc' ? 1 : -1;
    switch (sort.key) {
      case 'number':
        return (a.number - b.number) * mul;
      case 'customer':
        return (
          (a.customer.name || a.customer.phone).localeCompare(
            b.customer.name || b.customer.phone,
          ) * mul
        );
      case 'service':
        return serviceNameOf(a).localeCompare(serviceNameOf(b)) * mul;
      case 'status':
        return a.status.localeCompare(b.status) * mul;
      case 'wait':
      default:
        // Older createdAt = longer wait.
        return (
          (new Date(a.createdAt).getTime() -
            new Date(b.createdAt).getTime()) *
          mul
        );
    }
  });

  function toggleSort(key: typeof sort.key) {
    setSort((cur) =>
      cur.key === key
        ? { key, dir: cur.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'asc' },
    );
  }

  async function act(fn: () => Promise<unknown>, successMessage?: string) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      if (selectedId) loadDetail(selectedId);
      if (successMessage) toast.success(successMessage);
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Action failed';
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Live Queue Manager"
        subtitle="Manage walk-in tickets, monitor customer wait times, and call tickets in real-time."
        businessName={businessName ?? undefined}
      />

      {/* Queue selector + manage */}
      <div className="flex flex-wrap items-center gap-2">
        {queues.length > 1 &&
          queues.map((q) => (
            <button
              key={q.id}
              onClick={() => setSelectedId(q.id)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ${
                selectedId === q.id
                  ? 'bg-[var(--accent)] text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {q.name}
              {q.active === false ? ' (paused)' : ''}
            </button>
          ))}
        <button
          onClick={() => setShowManage(true)}
          className="rounded-full border border-dashed border-slate-300 px-4 py-1.5 text-sm font-medium text-slate-500 hover:bg-slate-50"
        >
          ⚙ Manage queues
        </button>
      </div>

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {/* Hero row: Next up + stat cards */}
      <div className="grid gap-4 md:grid-cols-[1fr_220px_220px]">
        <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Next up in line
            </p>
            {nextUp ? (
              <>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  Ticket #Q-{nextUp.number}
                </p>
                <p className="truncate text-sm text-slate-500">
                  {nextUp.customer.name || nextUp.customer.phone} ·{' '}
                  {detail?.queue.service?.name ?? detail?.queue.name}
                </p>
              </>
            ) : (
              <p className="mt-1 text-sm text-slate-500">No one waiting.</p>
            )}
          </div>
          <PrimaryButton
            disabled={busy || waiting.length === 0}
            onClick={() =>
              selectedId &&
              nextUp &&
              act(
                () => callNext(selectedId),
                `Called ticket #Q-${nextUp.number}`,
              )
            }
            className="w-full shrink-0 sm:w-auto"
          >
            Call Next Ticket
          </PrimaryButton>
        </Card>

        <StatCard label="Waiting Now" value={`${waiting.length} customers`} />
        <StatCard label="Avg. Wait Time" value={`${avgWait} minutes`} />
      </div>

      {/* Active tickets table */}
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">
            Active Tickets ({active.length + waiting.length})
          </h2>
          <div className="flex gap-2">
            <GhostButton
              disabled={!selectedId}
              onClick={() => setShowQr(true)}
            >
              Show QR
            </GhostButton>
            <PrimaryButton onClick={() => setShowWalkIn(true)}>
              + Add Walk-In
            </PrimaryButton>
          </div>
        </div>

        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs font-semibold uppercase tracking-wide text-slate-400">
                <SortTh
                  label="Ticket No."
                  active={sort.key === 'number'}
                  dir={sort.dir}
                  onClick={() => toggleSort('number')}
                />
                <SortTh
                  label="Customer Name"
                  active={sort.key === 'customer'}
                  dir={sort.dir}
                  onClick={() => toggleSort('customer')}
                />
                <SortTh
                  label="Service Requested"
                  active={sort.key === 'service'}
                  dir={sort.dir}
                  onClick={() => toggleSort('service')}
                />
                <SortTh
                  label="Wait Time"
                  active={sort.key === 'wait'}
                  dir={sort.dir}
                  onClick={() => toggleSort('wait')}
                />
                <SortTh
                  label="Status"
                  active={sort.key === 'status'}
                  dir={sort.dir}
                  onClick={() => toggleSort('status')}
                />
                <th className="pb-2 text-right">Quick Actions</th>
              </tr>
            </thead>
            <tbody>
              <AnimatePresence initial={false}>
              {sortedRows.map((t) => (
                <TicketRow
                  key={t.id}
                  ticket={t}
                  serviceName={
                    t.service?.name ?? detail?.queue.service?.name ?? '—'
                  }
                  busy={busy}
                  onOpen={() => router.push(`/dashboard/live/tickets/${t.id}`)}
                  onCallNow={() =>
                    act(
                      () => callTicket(t.id),
                      `Called ticket #Q-${t.number}`,
                    )
                  }
                  onServe={() =>
                    act(
                      () => serveTicket(t.id),
                      `Now serving ticket #Q-${t.number}`,
                    )
                  }
                  onComplete={() =>
                    act(
                      () => completeTicket(t.id),
                      `Completed ticket #Q-${t.number}`,
                    )
                  }
                  onNoShow={() =>
                    act(
                      () => noShowTicket(t.id),
                      `Ticket #Q-${t.number} marked ${t.status === 'WAITING' ? 'cancelled' : 'no-show'}`,
                    )
                  }
                />
              ))}
              </AnimatePresence>
              {active.length + waiting.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Queue is empty.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <AddWalkInModal
        open={showWalkIn && selectedId !== null}
        services={services}
        onClose={() => setShowWalkIn(false)}
        onAdd={async (name, phone, serviceId) => {
          if (!selectedId) return;
          await act(
            () => addWalkIn(selectedId, { name, phone, serviceId }),
            'Walk-in added to the queue',
          );
          setShowWalkIn(false);
        }}
      />

      <QueueQrModal
        open={showQr}
        queueId={selectedId}
        queueName={detail?.queue.name ?? 'Queue'}
        onClose={() => setShowQr(false)}
      />

      <ManageQueuesModal
        open={showManage}
        queues={queues}
        services={services}
        onClose={() => setShowManage(false)}
        onChanged={loadQueues}
        onError={(m) => {
          setError(m);
          toast.error(m);
        }}
        onSuccess={(m) => toast.success(m)}
      />
    </div>
  );
}

// Create / rename / pause / delete queues. Create is subject to the plan's
// maxQueues cap (enforced server-side; the error surfaces here).
function ManageQueuesModal({
  open,
  queues,
  services,
  onClose,
  onChanged,
  onError,
  onSuccess,
}: {
  open: boolean;
  queues: QueueSummary[];
  services: Service[];
  onClose: () => void;
  onChanged: () => void;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}) {
  const [newName, setNewName] = useState('');
  const [newService, setNewService] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try {
      await fn();
      onChanged();
      onSuccess(ok);
    } catch (e) {
      onError(e instanceof ApiError ? e.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} className="max-w-md p-6">
      <h3 className="text-lg font-semibold text-slate-900">Manage Queues</h3>
      <p className="mt-1 text-sm text-slate-500">
        Create queues, pause them, or remove ones you no longer use.
      </p>

      {/* Create */}
      <div className="mt-4 rounded-xl border border-slate-200 p-3">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
          New queue
        </p>
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="e.g. Haircut Queue"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
        />
        <select
          value={newService}
          onChange={(e) => setNewService(e.target.value)}
          className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
        >
          <option value="">No specific service</option>
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <div className="mt-2 flex justify-end">
          <PrimaryButton
            disabled={busy || !newName.trim()}
            onClick={() =>
              run(async () => {
                await createQueue({
                  name: newName.trim(),
                  serviceId: newService || undefined,
                });
                setNewName('');
                setNewService('');
              }, 'Queue created')
            }
          >
            + Create queue
          </PrimaryButton>
        </div>
      </div>

      {/* Existing */}
      <div className="mt-4 space-y-2">
        {queues.map((q) => (
          <div
            key={q.id}
            className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-800">
                {q.name}
              </p>
              <p className="text-xs text-slate-400">
                {q.active === false ? 'Paused' : 'Active'}
              </p>
            </div>
            <div className="flex shrink-0 gap-1">
              <button
                disabled={busy}
                onClick={() =>
                  run(
                    () => updateQueue(q.id, { active: q.active === false }),
                    q.active === false ? 'Queue resumed' : 'Queue paused',
                  )
                }
                className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                {q.active === false ? 'Resume' : 'Pause'}
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  const name = window.prompt('Rename queue', q.name);
                  if (name && name.trim() && name.trim() !== q.name) {
                    void run(
                      () => updateQueue(q.id, { name: name.trim() }),
                      'Queue renamed',
                    );
                  }
                }}
                className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Rename
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      `Delete "${q.name}"? This can't be undone.`,
                    )
                  ) {
                    void run(() => deleteQueue(q.id), 'Queue deleted');
                  }
                }}
                className="rounded-md border border-red-200 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
        {queues.length === 0 && (
          <p className="py-4 text-center text-sm text-slate-400">
            No queues yet. Create your first above.
          </p>
        )}
      </div>

      <div className="mt-5 flex justify-end">
        <GhostButton onClick={onClose}>Done</GhostButton>
      </div>
    </Modal>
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

/** Sortable table header cell with an asc/desc indicator. */
function SortTh({
  label,
  active,
  dir,
  onClick,
}: {
  label: string;
  active: boolean;
  dir: 'asc' | 'desc';
  onClick: () => void;
}) {
  return (
    <th className="pb-2">
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1 uppercase tracking-wide transition hover:text-slate-700 ${
          active ? 'text-slate-700' : ''
        }`}
        aria-label={`Sort by ${label}`}
      >
        {label}
        <span className="text-[10px] leading-none">
          {active ? (dir === 'asc' ? '▲' : '▼') : '↕'}
        </span>
      </button>
    </th>
  );
}

function TicketRow({
  ticket,
  serviceName,
  busy,
  onOpen,
  onCallNow,
  onServe,
  onComplete,
  onNoShow,
}: {
  ticket: TicketWithCustomer;
  serviceName: string;
  busy: boolean;
  onOpen: () => void;
  onCallNow: () => void;
  onServe: () => void;
  onComplete: () => void;
  onNoShow: () => void;
}) {
  const isWaiting = ticket.status === 'WAITING';
  const isCalled = ticket.status === 'CALLED';
  const isServing = ticket.status === 'SERVING';
  // Clicking the row (anywhere but the action buttons) opens the detail view.
  const stop = (e: MouseEvent) => e.stopPropagation();
  return (
    <motion.tr
      layout
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="cursor-pointer border-b border-slate-50 hover:bg-slate-50"
      onClick={onOpen}
      title="View ticket details"
    >
      <td className="py-3 font-semibold text-slate-900">#Q-{ticket.number}</td>
      <td className="py-3 text-slate-700">
        {ticket.customer.name || ticket.customer.phone}
      </td>
      <td className="py-3 text-slate-500">{serviceName}</td>
      <td className="py-3 text-slate-500">{minutesSince(ticket.createdAt)} mins</td>
      <td className="py-3">
        <StatusPill status={ticket.status} />
      </td>
      <td className="py-3" onClick={stop}>
        <div className="flex justify-end gap-2">
          {isWaiting && (
            <PrimaryButton disabled={busy} onClick={onCallNow}>
              Call Now
            </PrimaryButton>
          )}
          {isCalled && (
            <>
              <GhostButton tone="danger" disabled={busy} onClick={onNoShow}>
                No Show
              </GhostButton>
              <PrimaryButton disabled={busy} onClick={onServe}>
                Serve
              </PrimaryButton>
            </>
          )}
          {isServing && (
            <PrimaryButton disabled={busy} onClick={onComplete}>
              Complete
            </PrimaryButton>
          )}
        </div>
      </td>
    </motion.tr>
  );
}

function AddWalkInModal({
  open,
  services,
  onClose,
  onAdd,
}: {
  open: boolean;
  services: Service[];
  onClose: () => void;
  onAdd: (
    name?: string,
    phone?: string,
    serviceId?: string,
  ) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [saving, setSaving] = useState(false);

  return (
    <Modal open={open} onClose={onClose} className="max-w-sm p-6">
      <div>
        <h3 className="text-lg font-semibold text-slate-900">Add Walk-In</h3>
        <p className="mt-1 text-sm text-slate-500">
          Add a customer to the queue manually.
        </p>
        <div className="mt-4 space-y-3">
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Name
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. John Doe"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Service Requested (optional)
            </label>
            <select
              value={serviceId}
              onChange={(e) => setServiceId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
            >
              <option value="">No specific service</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Phone (optional)
            </label>
            <input
              value={phone}
              inputMode="numeric"
              onChange={(e) =>
                setPhone(e.target.value.replace(/[^0-9+]/g, ''))
              }
              placeholder="+63…"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
            />
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <GhostButton onClick={onClose}>Cancel</GhostButton>
          <PrimaryButton
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              await onAdd(
                name || undefined,
                phone || undefined,
                serviceId || undefined,
              );
              setSaving(false);
            }}
          >
            {saving ? 'Adding…' : 'Add to Queue'}
          </PrimaryButton>
        </div>
      </div>
    </Modal>
  );
}
