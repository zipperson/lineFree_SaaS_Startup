'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import {
  callNext,
  completeTicket,
  getQueueDetail,
  listQueues,
  serveTicket,
} from '@/lib/queue-api';
import { useQueueSocket } from '@/lib/use-queue-socket';
import type {
  QueueDetail,
  QueueSummary,
  TicketWithCustomer,
} from '@/lib/types';

export default function QueuesPage() {
  const [queues, setQueues] = useState<QueueSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<QueueDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { state, status } = useQueueSocket(selectedId);

  // Load the queue list once; auto-select the first queue.
  useEffect(() => {
    listQueues()
      .then((qs) => {
        setQueues(qs);
        if (qs.length > 0) setSelectedId((cur) => cur ?? qs[0].id);
      })
      .catch((e) =>
        setError(e instanceof ApiError ? e.message : 'Failed to load queues'),
      );
  }, []);

  // Load detail (initial snapshot) whenever the selection changes.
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

  // Merge live socket state over the REST snapshot for ticket display.
  const liveTickets: TicketWithCustomer[] = state
    ? // Socket payload lacks createdAt/customer detail; map onto detail's
      // customer info where possible, else fall back to a minimal shape.
      state.tickets.map((t) => {
        const match = detail?.tickets.find((d) => d.id === t.id);
        return (
          match ?? {
            id: t.id,
            number: t.number,
            position: t.position,
            status: t.status,
            createdAt: '',
            customer: { id: t.customerId, name: null, phone: '' },
          }
        );
      })
    : (detail?.tickets ?? []);

  const waiting = liveTickets
    .filter((t) => t.status === 'WAITING')
    .sort((a, b) => a.position - b.position);
  const active = liveTickets.filter(
    (t) => t.status === 'CALLED' || t.status === 'SERVING',
  );

  async function doAction(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      // The socket broadcast will refresh the list; also refetch as a fallback.
      if (selectedId) loadDetail(selectedId);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
            Queues
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Live view.{' '}
            <span
              className={
                status === 'connected'
                  ? 'text-green-600 dark:text-green-400'
                  : 'text-amber-600 dark:text-amber-400'
              }
            >
              {status === 'connected' ? '● live' : '○ ' + status}
            </span>
          </p>
        </div>
      </div>

      {error && (
        <p className="mt-4 rounded-md bg-red-50 dark:bg-red-950 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="mt-6 grid gap-6 md:grid-cols-[220px_1fr]">
        {/* Queue list */}
        <aside className="space-y-1">
          {queues.map((q) => (
            <button
              key={q.id}
              onClick={() => setSelectedId(q.id)}
              className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm ${
                selectedId === q.id
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
              }`}
            >
              <span>{q.name}</span>
              <span
                className={`ml-2 rounded-full px-2 py-0.5 text-xs ${
                  selectedId === q.id
                    ? 'bg-white/20'
                    : 'bg-zinc-200 dark:bg-zinc-700'
                }`}
              >
                {q._count.tickets}
              </span>
            </button>
          ))}
          {queues.length === 0 && (
            <p className="text-sm text-zinc-500">No queues.</p>
          )}
        </aside>

        {/* Queue detail */}
        <section>
          {!detail ? (
            <p className="text-sm text-zinc-500">Select a queue.</p>
          ) : (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-medium text-zinc-900 dark:text-zinc-50">
                  {detail.queue.name}
                </h2>
                <button
                  onClick={() =>
                    selectedId && doAction(() => callNext(selectedId))
                  }
                  disabled={busy || waiting.length === 0}
                  className="rounded-md bg-zinc-900 dark:bg-zinc-100 px-4 py-2 text-sm font-medium text-white dark:text-zinc-900 hover:opacity-90 disabled:opacity-40"
                >
                  Call next
                </button>
              </div>

              {/* Now serving / called */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
                  Serving / Called
                </h3>
                <div className="mt-2 space-y-2">
                  {active.length === 0 && (
                    <p className="text-sm text-zinc-500">No one being served.</p>
                  )}
                  {active.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-4 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-900 dark:bg-zinc-100 text-sm font-semibold text-white dark:text-zinc-900">
                          {t.number}
                        </span>
                        <div>
                          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-50">
                            {t.customer.name || t.customer.phone || 'Customer'}
                          </p>
                          <p className="text-xs text-zinc-500">{t.status}</p>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        {t.status === 'CALLED' && (
                          <button
                            onClick={() => doAction(() => serveTicket(t.id))}
                            disabled={busy}
                            className="rounded-md border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40"
                          >
                            Serve
                          </button>
                        )}
                        <button
                          onClick={() => doAction(() => completeTicket(t.id))}
                          disabled={busy}
                          className="rounded-md bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-40"
                        >
                          Complete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Waiting */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
                  Waiting ({waiting.length})
                </h3>
                <div className="mt-2 space-y-2">
                  {waiting.length === 0 && (
                    <p className="text-sm text-zinc-500">Queue is empty.</p>
                  )}
                  {waiting.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center gap-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-4 py-3"
                    >
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800 text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                        {t.position}
                      </span>
                      <div>
                        <p className="text-sm font-medium text-zinc-900 dark:text-zinc-50">
                          {t.customer.name || t.customer.phone || 'Customer'}
                        </p>
                        <p className="text-xs text-zinc-500">
                          Ticket #{t.number}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
