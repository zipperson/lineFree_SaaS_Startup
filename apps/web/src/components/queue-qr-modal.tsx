'use client';

import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { getJoinToken, rotateJoinToken } from '@/lib/queue-api';
import { ApiError } from '@/lib/api';
import { Modal } from './modal';

// Public web origin the QR should point at. Falls back to the current origin
// (the dashboard and customer page are the same Next.js app).
function webOrigin(): string {
  const env = process.env.NEXT_PUBLIC_WEB_URL;
  if (env && env.trim()) return env.replace(/\/+$/, '');
  if (typeof window !== 'undefined') return window.location.origin;
  return '';
}

interface Props {
  open: boolean;
  queueId: string | null;
  queueName: string;
  onClose: () => void;
}

/**
 * Modal that renders a scannable QR for a queue. A customer scans it with their
 * phone camera (no app) and lands on /q/<token> to join via phone+OTP.
 */
export function QueueQrModal({ open, queueId, queueName, onClose }: Props) {
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const joinUrl = token ? `${webOrigin()}/q/${token}` : '';

  const load = useCallback(() => {
    if (!queueId) return;
    setError(null);
    setToken(null);
    getJoinToken(queueId)
      .then((r) => setToken(r.token))
      .catch((e) =>
        setError(e instanceof ApiError ? e.message : 'Could not load QR code.'),
      );
  }, [queueId]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  async function rotate() {
    if (!queueId) return;
    setBusy(true);
    setError(null);
    try {
      const r = await rotateJoinToken(queueId);
      setToken(r.token);
      setCopied(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not rotate the code.');
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    if (!joinUrl) return;
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard may be blocked; ignore */
    }
  }

  function print() {
    window.print();
  }

  return (
    <Modal open={open} onClose={onClose} className="qr-print-area max-w-sm p-6">
      <div>
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Scan to join</h2>
            <p className="text-sm text-slate-500">{queueName}</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="qr-no-print rounded-lg p-1 text-slate-400 transition-transform duration-100 hover:bg-slate-100 hover:text-slate-600 active:scale-90"
          >
            ✕
          </button>
        </div>

        {error && (
          <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <div className="flex flex-col items-center">
          {token ? (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <QRCodeSVG value={joinUrl} size={220} level="M" marginSize={2} />
            </div>
          ) : (
            <div className="flex h-[252px] w-[252px] items-center justify-center text-sm text-slate-400">
              Generating…
            </div>
          )}
          <p className="mt-3 break-all text-center text-xs text-slate-400">
            {joinUrl}
          </p>
        </div>

        <div className="qr-no-print mt-5 flex flex-wrap gap-2">
          <button
            onClick={copyLink}
            disabled={!token}
            className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition-transform duration-100 hover:bg-slate-50 active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100"
          >
            {copied ? 'Copied!' : 'Copy link'}
          </button>
          <button
            onClick={print}
            disabled={!token}
            className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition-transform duration-100 hover:bg-slate-50 active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100"
          >
            Print
          </button>
          <button
            onClick={rotate}
            disabled={busy || !token}
            className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition-transform duration-100 hover:bg-slate-50 active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100"
            title="Generates a new code; previously printed QR codes stop working"
          >
            {busy ? 'Rotating…' : 'Rotate'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
