'use client';
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getQueueDetail, listQueues } from '@/lib/queue-api';
import { usePoll } from '@/lib/use-poll';
import { useAuth } from '@/lib/auth-context';
import { useBusinessName } from '@/lib/use-business';
import type { QueueDetail, QueueSummary } from '@/lib/types';

interface MonitorQueue {
  id: string;
  name: string;
  nowServing: number[]; // ticket numbers currently CALLED/SERVING
  upNext: number[]; // next waiting ticket numbers
  waitingCount: number;
}

/**
 * Public-facing "Ticket Monitor" — a big, glanceable display a business can
 * put on a screen in their lobby so customers can see what number is being
 * served and who's up next. Uses the signed-in staff session; it is meant to
 * be opened full-screen on a shared device at the counter.
 */
export default function TicketMonitorPage() {
  const businessName = useBusinessName();
  const { account, loading } = useAuth();
  const router = useRouter();
  const [queues, setQueues] = useState<MonitorQueue[]>([]);
  const [now, setNow] = useState(() => new Date());

  // The monitor runs on the business's own signed-in session.
  useEffect(() => {
    if (!loading && !account) router.replace('/login');
  }, [loading, account, router]);

  const load = useCallback(async () => {
    let summaries: QueueSummary[] = [];
    try {
      summaries = await listQueues();
    } catch {
      return;
    }
    const details = await Promise.all(
      summaries
        .filter((q) => q.active)
        .map(async (q) => {
          try {
            const d: QueueDetail = await getQueueDetail(q.id);
            const tickets = d.tickets ?? [];
            const serving = tickets
              .filter((t) => t.status === 'CALLED' || t.status === 'SERVING')
              .sort((a, b) => a.number - b.number)
              .map((t) => t.number);
            const waiting = tickets
              .filter((t) => t.status === 'WAITING')
              .sort((a, b) => a.position - b.position);
            return {
              id: q.id,
              name: d.queue.name,
              nowServing: serving,
              upNext: waiting.slice(0, 4).map((t) => t.number),
              waitingCount: waiting.length,
            } as MonitorQueue;
          } catch {
            return {
              id: q.id,
              name: q.name,
              nowServing: [],
              upNext: [],
              waitingCount: 0,
            } as MonitorQueue;
          }
        }),
    );
    setQueues(details);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Refresh queue state frequently; tick the clock every second.
  usePoll(load, 4000);
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const clock = useMemo(
    () =>
      now.toLocaleTimeString(undefined, {
        hour: 'numeric',
        minute: '2-digit',
      }),
    [now],
  );

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-white/10 px-8 py-6">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
            Now Serving
          </p>
          <h1 className="text-2xl font-bold sm:text-3xl">
            {businessName ?? 'LineFree'}
          </h1>
        </div>
        <div className="text-right">
          <p className="text-3xl font-bold tabular-nums sm:text-4xl">{clock}</p>
          <p className="text-xs uppercase tracking-widest text-white/50">
            Live
          </p>
        </div>
      </header>

      {/* Queues grid */}
      <main className="px-6 py-8 sm:px-10">
        {queues.length === 0 ? (
          <div className="flex min-h-[50vh] items-center justify-center text-center text-white/60">
            <div>
              <p className="text-2xl font-semibold">No active queues</p>
              <p className="mt-2 text-sm">
                Open a queue in the dashboard to display it here.
              </p>
            </div>
          </div>
        ) : (
          <div
            className={`grid gap-6 ${
              queues.length === 1
                ? 'grid-cols-1'
                : 'grid-cols-1 lg:grid-cols-2'
            }`}
          >
            {queues.map((q) => (
              <section
                key={q.id}
                className="rounded-3xl border border-white/10 bg-white/[0.03] p-8"
              >
                <div className="flex items-baseline justify-between">
                  <h2 className="text-xl font-semibold text-white/90 sm:text-2xl">
                    {q.name}
                  </h2>
                  <span className="text-sm text-white/50">
                    {q.waitingCount} waiting
                  </span>
                </div>

                {/* Now serving — the big numbers */}
                <div className="mt-6">
                  {q.nowServing.length > 0 ? (
                    <div className="flex flex-wrap gap-5">
                      {q.nowServing.map((n) => (
                        <div
                          key={n}
                          className="flex min-w-[9rem] flex-1 flex-col items-center rounded-2xl bg-[var(--accent)] px-6 py-8 shadow-lg"
                        >
                          <span className="text-sm font-medium uppercase tracking-widest text-white/80">
                            Serving
                          </span>
                          <span className="mt-1 text-6xl font-black tabular-nums sm:text-7xl">
                            Q-{n}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-white/15 px-6 py-10 text-center text-white/50">
                      <span className="text-2xl font-semibold">
                        No one is being served
                      </span>
                    </div>
                  )}
                </div>

                {/* Up next */}
                <div className="mt-6">
                  <p className="text-xs font-semibold uppercase tracking-widest text-white/40">
                    Up next
                  </p>
                  {q.upNext.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-3">
                      {q.upNext.map((n, i) => (
                        <span
                          key={n}
                          className={`rounded-xl px-5 py-3 text-3xl font-bold tabular-nums ${
                            i === 0
                              ? 'bg-white/15 text-white'
                              : 'bg-white/5 text-white/70'
                          }`}
                        >
                          Q-{n}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-3 text-lg text-white/40">
                      Nobody waiting.
                    </p>
                  )}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>

      <footer className="px-8 py-5 text-center text-xs text-white/30">
        Powered by LineFree · updates automatically
      </footer>
    </div>
  );
}
