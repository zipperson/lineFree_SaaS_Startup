'use client';

import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';

export default function DashboardHome() {
  const { account } = useAuth();

  return (
    <div>
      <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
        Welcome back
      </h1>
      <p className="mt-1 text-sm text-zinc-500">
        Signed in as {account?.email}. Manage your live queues and reservations
        from here.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <Link
          href="/dashboard/queues"
          className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 hover:border-zinc-400 dark:hover:border-zinc-600"
        >
          <h2 className="font-medium text-zinc-900 dark:text-zinc-50">
            Live queues
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            See who is waiting and call the next customer in real time.
          </p>
        </Link>
        <Link
          href="/dashboard/reservations"
          className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 hover:border-zinc-400 dark:hover:border-zinc-600"
        >
          <h2 className="font-medium text-zinc-900 dark:text-zinc-50">
            Reservations
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            Review today&apos;s bookings and basic analytics.
          </p>
        </Link>
      </div>
    </div>
  );
}
