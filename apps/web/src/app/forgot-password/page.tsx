'use client';

import Image from 'next/image';
import { useState } from 'react';
import { apiFetch, ApiError } from '@/lib/api';

const inputCls =
  'mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [devLink, setDevLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ sent: true; devLink?: string }>(
        '/auth/password/request-reset',
        { method: 'POST', body: { email: email.trim() }, auth: false },
      );
      setSent(true);
      setDevLink(res.devLink ?? null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-1 items-center justify-center bg-[var(--background)] px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex flex-col items-center text-center">
          <Image
            src="/logo.png"
            alt="LineFree"
            width={56}
            height={56}
            className="h-14 w-14 rounded-xl object-contain"
            priority
          />
          <h1 className="mt-4 text-2xl font-bold text-slate-900">
            Reset your password
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Enter your business email and we&apos;ll send a reset link.
          </p>
        </div>

        {sent ? (
          <div className="mt-8 space-y-4 text-center">
            <p className="rounded-lg bg-emerald-50 px-3 py-3 text-sm text-emerald-700">
              If an account exists for that email, a reset link has been sent.
            </p>
            {devLink && (
              <p className="break-all rounded-lg bg-slate-50 px-3 py-3 text-xs text-slate-500">
                Dev link:{' '}
                <a className="font-semibold text-[var(--accent)]" href={devLink}>
                  {devLink}
                </a>
              </p>
            )}
            <a
              href="/login"
              className="inline-block text-sm font-semibold text-[var(--accent)] hover:underline"
            >
              Back to sign in
            </a>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="mt-8 space-y-5">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Business Email <span className="text-red-500">*</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="e.g. contact@nirvanasalon.com"
                className={inputCls}
              />
            </div>

            {error && (
              <p className="text-sm text-red-600" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full cursor-pointer rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white transition duration-200 hover:opacity-90 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Sending…' : 'Send reset link'}
            </button>
            <p className="text-center text-sm text-slate-500">
              <a href="/login" className="font-semibold text-[var(--accent)] hover:underline">
                Back to sign in
              </a>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
