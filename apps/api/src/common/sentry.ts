// Minimal, dependency-free error reporting to Sentry.
//
// We deliberately avoid the full @sentry/node SDK here: it's heavy, needs
// build-time wiring, and for this stage a small env-gated poster gives real
// monitoring without the weight or deploy risk. If/when richer features
// (breadcrumbs, tracing, releases, source maps) are needed, swap this for the
// official SDK — the call sites (captureException) stay the same shape.
//
// Enabled only when SENTRY_DSN is set; otherwise every call is a no-op.

import { Logger } from '@nestjs/common';

const logger = new Logger('Sentry');

interface ParsedDsn {
  endpoint: string; // the store/envelope URL
  publicKey: string;
}

function parseDsn(dsn: string): ParsedDsn | null {
  // DSN form: https://<publicKey>@<host>/<projectId>
  try {
    const u = new URL(dsn);
    const publicKey = u.username;
    const projectId = u.pathname.replace(/^\/+/, '');
    if (!publicKey || !projectId) return null;
    const endpoint = `${u.protocol}//${u.host}/api/${projectId}/store/`;
    return { endpoint, publicKey };
  } catch {
    return null;
  }
}

let parsed: ParsedDsn | null = null;
let initialized = false;

export function initSentry(): boolean {
  const dsn = process.env.SENTRY_DSN?.trim();
  initialized = true;
  if (!dsn) {
    logger.warn('Sentry disabled: set SENTRY_DSN to enable error reporting.');
    return false;
  }
  parsed = parseDsn(dsn);
  if (!parsed) {
    logger.error('Sentry disabled: SENTRY_DSN is malformed.');
    return false;
  }
  logger.log('Sentry enabled (DSN configured).');
  return true;
}

/**
 * Report an error to Sentry (fire-and-forget). No-ops when SENTRY_DSN is unset.
 * `context` adds a few searchable tags (route, method, status, etc.).
 */
export function captureException(
  err: unknown,
  context: Record<string, string | number | undefined> = {},
): void {
  if (!initialized) initSentry();
  if (!parsed) return;

  const error = err instanceof Error ? err : new Error(String(err));
  const event = {
    event_id: randomHex(32),
    timestamp: new Date().toISOString(),
    platform: 'node',
    level: 'error',
    environment: process.env.NODE_ENV ?? 'development',
    server_name: 'linefree-api',
    tags: Object.fromEntries(
      Object.entries(context).filter(([, v]) => v !== undefined),
    ),
    exception: {
      values: [
        {
          type: error.name,
          value: error.message,
          stacktrace: { frames: framesFromStack(error.stack) },
        },
      ],
    },
  };

  const auth =
    `Sentry sentry_version=7, sentry_client=linefree-lite/1.0, ` +
    `sentry_key=${parsed.publicKey}`;

  // Fire-and-forget; never let reporting break the request.
  void fetch(parsed.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Sentry-Auth': auth,
    },
    body: JSON.stringify(event),
  }).catch(() => {
    /* swallow — monitoring must never throw */
  });
}

function randomHex(len: number): string {
  let s = '';
  while (s.length < len) s += Math.random().toString(16).slice(2);
  return s.slice(0, len);
}

// Turn a V8 stack string into Sentry frame objects (best-effort, oldest-first).
function framesFromStack(stack?: string) {
  if (!stack) return [];
  return stack
    .split('\n')
    .slice(1)
    .map((line) => line.trim())
    .filter((l) => l.startsWith('at '))
    .map((l) => ({ function: l.slice(3) }))
    .reverse();
}
