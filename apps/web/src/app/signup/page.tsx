'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api';

const inputCls =
  'mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20';

export default function SignupPage() {
  const router = useRouter();
  const { account, loading, signup } = useAuth();
  const [businessName, setBusinessName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && account) router.replace('/dashboard');
  }, [loading, account, router]);

  function validate(): string | null {
    if (!businessName.trim()) return 'Business name is required.';
    if (!ownerName.trim()) return 'Your name is required.';
    if (!email.trim()) return 'Email is required.';
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      return 'Password must be at least 8 characters and include a letter and a number.';
    }
    if (password !== confirm) return 'Passwords do not match.';
    return null;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const v = validate();
    if (v) {
      setError(v);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await signup({
        businessName: businessName.trim(),
        ownerName: ownerName.trim(),
        email: email.trim(),
        password,
      });
      router.replace('/dashboard');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Could not create account.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-1 items-center justify-center bg-[var(--background)] px-4 py-10">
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
            Create your business account
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Set up LineFree for your business in under a minute.
          </p>
        </div>

        <form onSubmit={onSubmit} className="mt-8 space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Business Name <span className="text-red-500">*</span>
            </label>
            <input
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              required
              placeholder="e.g. Nirvana Salon"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Your Name <span className="text-red-500">*</span>
            </label>
            <input
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              required
              placeholder="e.g. Maria Santos"
              className={inputCls}
            />
          </div>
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
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Password <span className="text-red-500">*</span>
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              placeholder="At least 8 chars, with a letter and a number"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Confirm Password <span className="text-red-500">*</span>
            </label>
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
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
            {submitting ? 'Creating account…' : 'Create Account'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-500">
          Already have an account?{' '}
          <a href="/login" className="font-semibold text-[var(--accent)] hover:underline">
            Sign in
          </a>
        </p>
        <p className="mt-4 text-center text-xs text-slate-400">
          By creating an account you agree to the{' '}
          <a href="/legal/terms" className="font-semibold text-[var(--accent)] hover:underline">
            Terms
          </a>{' '}
          and{' '}
          <a href="/legal/privacy" className="font-semibold text-[var(--accent)] hover:underline">
            Privacy Policy
          </a>
          .
        </p>
      </div>
    </div>
  );
}
