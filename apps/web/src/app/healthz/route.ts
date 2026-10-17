// Lightweight liveness probe for Railway's healthcheck. No DB or API calls —
// it only confirms the Next.js server process is up and serving. Kept dynamic
// so it isn't statically cached.
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({ status: 'ok', service: 'web' });
}
