'use client';

import { useEffect } from 'react';
import { reportError } from '@/lib/report-error';

/**
 * Global error boundary for the App Router. Reports the error to Sentry (when
 * configured) and shows a friendly recover screen. Next.js renders this when a
 * route segment throws during rendering.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportError(error, { digest: error.digest ?? '' });
  }, [error]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-2xl">
        ⚠️
      </div>
      <h1 className="text-lg font-bold text-slate-900">Something went wrong</h1>
      <p className="mt-2 max-w-sm text-sm text-slate-500">
        An unexpected error occurred. Our team has been notified. You can try
        again.
      </p>
      <button
        onClick={reset}
        className="mt-5 rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
      >
        Try again
      </button>
    </div>
  );
}
