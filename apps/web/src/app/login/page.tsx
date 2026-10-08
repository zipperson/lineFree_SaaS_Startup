'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const { account, loading, login } = useAuth();
  const [email, setEmail] = useState('owner@clinic.test');
  const [password, setPassword] = useState('password123');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && account) router.replace('/dashboard');
  }, [loading, account, router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      router.replace('/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Login failed. Try again.');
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
            Welcome back to LineFree
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage your walk-ins, appointments, and reservations effortlessly.
          </p>
        </div>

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
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Password <span className="text-red-500">*</span>
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
            />
          </div>

          <div className="flex items-center justify-between text-sm">
            <label className="flex items-center gap-2 text-slate-600">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[var(--accent)] focus:ring-[var(--accent)]"
              />
              Remember this device
            </label>
            <a
              href="/forgot-password"
              className="font-medium text-[var(--accent)] hover:underline"
            >
              Forgot Password?
            </a>
          </div>

          {error && (
            <p className="text-sm text-red-600" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white
           cursor-pointer transition duration-200
           hover:opacity-90 hover:shadow-md
           disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? 'Signing in…' : 'Sign In'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-500">
          Don&apos;t have a business account?{' '}
          <a
            href="/signup"
            className="font-semibold text-emerald-600 hover:underline"
          >
            Create one now
          </a>
        </p>
        <p className="mt-4 text-center text-xs text-slate-400">
          Demo: owner@clinic.test / password123
        </p>
        <p className="mt-4 text-center text-xs text-slate-400">
          By using LineFree, you agree to the{' '}
          <a href="/legal/terms" className="font-semibold text-[var(--accent)] hover:underline">
            Terms
          </a>{' '}
          and{' '}
          <a href="/legal/privacy" className="font-semibold text-[var(--accent)] hover:underline">
            Privacy Policy
          </a>
          . See{' '}
          <a href="/legal/data" className="font-semibold text-[var(--accent)] hover:underline">
            how your data is stored
          </a>
          .
        </p>
      </div>
    </div>
  );
}
