'use client';

import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { apiFetch, ApiError } from '@/lib/api';

type State = 'verifying' | 'ok' | 'error' | 'missing';

function VerifyEmailInner() {
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const [state, setState] = useState<State>(token ? 'verifying' : 'missing');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!token) return;
    apiFetch('/auth/verify-email', {
      method: 'POST',
      body: { token },
      auth: false,
    })
      .then(() => setState('ok'))
      .catch((err) => {
        setState('error');
        setMessage(
          err instanceof ApiError ? err.message : 'Verification failed.',
        );
      });
  }, [token]);

  return (
    <div className="flex min-h-screen flex-1 items-center justify-center bg-[var(--background)] px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <Image
          src="/logo.png"
          alt="LineFree"
          width={56}
          height={56}
          className="mx-auto h-14 w-14 rounded-xl object-contain"
          priority
        />
        <h1 className="mt-4 text-2xl font-bold text-slate-900">
          Email verification
        </h1>

        {state === 'verifying' && (
          <p className="mt-4 text-sm text-slate-500">Verifying your email…</p>
        )}
        {state === 'missing' && (
          <p className="mt-4 rounded-lg bg-red-50 px-3 py-3 text-sm text-red-700">
            This link is missing its token.
          </p>
        )}
        {state === 'ok' && (
          <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-3 text-sm text-emerald-700">
            Your email is verified. You&apos;re all set.
          </p>
        )}
        {state === 'error' && (
          <p className="mt-4 rounded-lg bg-red-50 px-3 py-3 text-sm text-red-700">
            {message}
          </p>
        )}

        <a
          href="/dashboard"
          className="mt-6 inline-block text-sm font-semibold text-[var(--accent)] hover:underline"
        >
          Go to dashboard
        </a>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <VerifyEmailInner />
    </Suspense>
  );
}
