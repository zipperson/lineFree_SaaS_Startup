'use client';

import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Modal } from './modal';

// Public web origin the share link should point at. Mirrors QueueQrModal:
// prefer NEXT_PUBLIC_WEB_URL, else the current origin (dashboard + customer
// page are the same Next.js app).
function webOrigin(): string {
  const env = process.env.NEXT_PUBLIC_WEB_URL;
  if (env && env.trim()) return env.replace(/\/+$/, '');
  if (typeof window !== 'undefined') return window.location.origin;
  return '';
}

/**
 * The owner's shareable public link card: `${origin}/b/<slug>`. Lets them copy
 * it, open it, or show a printable QR to put at Google Maps / Facebook / the
 * counter. The slug is frozen, so this link never changes.
 */
export function BusinessLinkCard({
  slug,
  verified,
}: {
  slug: string;
  verified?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);

  const url = `${webOrigin()}/b/${slug}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard may be blocked; ignore */
    }
  }

  return (
    <>
      <div className="rounded-xl border border-[var(--accent)]/20 bg-[var(--accent)]/5 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
          Your public link
        </p>
        <p className="mt-1 text-sm text-slate-600">
          Share this on your Google Maps listing or Facebook page so customers
          can queue and reserve online.
        </p>
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
          <span className="min-w-0 flex-1 truncate font-mono text-sm text-slate-700">
            {url}
          </span>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            onClick={copy}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white transition-transform duration-100 hover:opacity-90 active:scale-[0.97]"
          >
            {copied ? 'Copied!' : 'Copy link'}
          </button>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-transform duration-100 hover:bg-slate-50 active:scale-[0.97]"
          >
            Open
          </a>
          <button
            onClick={() => setShowQr(true)}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-transform duration-100 hover:bg-slate-50 active:scale-[0.97]"
          >
            Show QR
          </button>
        </div>

        {/* Discovery status. The share link always works; appearing in the
            in-app customer search additionally requires LineFree verification
            (an admin step). */}
        <div className="mt-3 border-t border-[var(--accent)]/15 pt-3">
          {verified ? (
            <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Verified — your business also appears in customer search.
            </p>
          ) : (
            <p className="flex items-start gap-1.5 text-xs text-slate-500">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
              <span>
                Your share link is live now. You&apos;ll also appear in the
                in-app customer search once LineFree verifies your business.
              </span>
            </p>
          )}
        </div>
      </div>

      <Modal
        open={showQr}
        onClose={() => setShowQr(false)}
        className="qr-print-area max-w-sm p-6"
      >
        <div>
          <div className="mb-4 flex items-start justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Scan to visit</h2>
              <p className="text-sm text-slate-500">Your LineFree page</p>
            </div>
            <button
              onClick={() => setShowQr(false)}
              aria-label="Close"
              className="qr-no-print rounded-lg p-1 text-slate-400 transition-transform duration-100 hover:bg-slate-100 hover:text-slate-600 active:scale-90"
            >
              ✕
            </button>
          </div>
          <div className="flex flex-col items-center">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <QRCodeSVG value={url} size={220} level="M" marginSize={2} />
            </div>
            <p className="mt-3 break-all text-center text-xs text-slate-400">
              {url}
            </p>
          </div>
          <div className="qr-no-print mt-5 flex gap-2">
            <button
              onClick={copy}
              className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition-transform duration-100 hover:bg-slate-50 active:scale-[0.97]"
            >
              {copied ? 'Copied!' : 'Copy link'}
            </button>
            <button
              onClick={() => window.print()}
              className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition-transform duration-100 hover:bg-slate-50 active:scale-[0.97]"
            >
              Print
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
