// Minimal, dependency-free client error reporting to Sentry, mirroring the
// API's approach. Enabled only when NEXT_PUBLIC_SENTRY_DSN is set; otherwise a
// no-op (errors still surface in the browser console). Swap for @sentry/nextjs
// later if richer features are needed — call sites stay the same.

const DSN = process.env.NEXT_PUBLIC_SENTRY_DSN;

function parseDsn(dsn: string): { endpoint: string; publicKey: string } | null {
  try {
    const u = new URL(dsn);
    const projectId = u.pathname.replace(/^\/+/, '');
    if (!u.username || !projectId) return null;
    return {
      endpoint: `${u.protocol}//${u.host}/api/${projectId}/store/`,
      publicKey: u.username,
    };
  } catch {
    return null;
  }
}

const parsed = DSN ? parseDsn(DSN) : null;

/** Report a client-side error to Sentry (fire-and-forget). No-op if unset. */
export function reportError(
  err: unknown,
  context: Record<string, string> = {},
): void {
  if (!parsed || typeof window === 'undefined') return;
  const error = err instanceof Error ? err : new Error(String(err));
  const event = {
    event_id: crypto.randomUUID().replace(/-/g, ''),
    timestamp: new Date().toISOString(),
    platform: 'javascript',
    level: 'error',
    environment: process.env.NODE_ENV ?? 'development',
    tags: { ...context, url: window.location.pathname },
    exception: {
      values: [{ type: error.name, value: error.message }],
    },
  };
  void fetch(parsed.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Sentry-Auth': `Sentry sentry_version=7, sentry_client=linefree-web/1.0, sentry_key=${parsed.publicKey}`,
    },
    body: JSON.stringify(event),
    keepalive: true,
  }).catch(() => {
    /* monitoring must never throw */
  });
}
