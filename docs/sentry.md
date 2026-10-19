# Error Monitoring with Sentry

LineFree reports unexpected errors to [Sentry](https://sentry.io) on both the
API and the web app. It's **fully env-gated**: with no DSN configured it's a
no-op (errors still log locally), so local dev and the demo work untouched.

> Implementation note: this is a small, dependency-free reporter (it POSTs
> events to Sentry's ingest endpoint) rather than the full `@sentry/*` SDK —
> chosen to keep the bundle light and the build risk-free for the demo. It
> captures exceptions with stack frames and tags. If you later want
> breadcrumbs, tracing, releases, or source-map symbolication, swap in the
> official SDK; the call sites stay the same shape. See
> `apps/api/src/common/sentry.ts` and `apps/web/src/lib/report-error.ts`.

---

## What gets reported

**API** (`AllExceptionsFilter`, global):
- Every error is logged as **structured JSON** (status, method, path, message).
- **5xx / unexpected errors are sent to Sentry**, tagged with `route`, `method`,
  `status`, and `environment`.
- Routine **4xx** (validation, auth, plan gates) are logged but **not** reported
  — they're expected and would be noise.

**Web** (`app/error.tsx` global error boundary + `reportError`):
- Render errors caught by the App Router boundary are reported with the route
  path and Next.js error `digest`, then the user sees a friendly "something went
  wrong / try again" screen.

---

## Setup (3 steps)

### 1. Create a Sentry project
In Sentry: **Create Project** → pick **Node.js** for the API (and optionally a
separate **Browser/JavaScript** project for the web). Copy each project's
**DSN** — it looks like:
```
https://<publicKey>@o123456.ingest.sentry.io/4509999
```

### 2. Set the DSN as an environment variable

**Local** — add to the relevant `.env` (both are gitignored):
- `apps/api/.env`:
  ```
  SENTRY_DSN="https://<key>@oXXXX.ingest.sentry.io/<apiProjectId>"
  ```
- `apps/web/.env` (build-time — see note below):
  ```
  NEXT_PUBLIC_SENTRY_DSN="https://<key>@oXXXX.ingest.sentry.io/<webProjectId>"
  ```

**Railway** — set the same variables in each service's **Variables** tab:
- API service → `SENTRY_DSN`
- Web service → `NEXT_PUBLIC_SENTRY_DSN`

> ⚠️ `NEXT_PUBLIC_*` vars are inlined at **build** time. On Railway, set it
> before the build and **redeploy** to pick up a change — a restart isn't
> enough.

### 3. Restart / redeploy
- API: restart the process (`npm run start:prod`). On boot you'll see
  `Sentry enabled (DSN configured).` in the logs (or `Sentry disabled: set
  SENTRY_DSN…` when unset).
- Web: rebuild so the public DSN is baked in.

---

## Verifying it works

**API:** trigger any server error against a running API with the DSN set — e.g.
a route that throws, or temporarily add a test throw — then check the Sentry
**Issues** page for the event (tagged with the route/method). You should also
see the structured JSON error line in the API logs regardless of Sentry.

**Web:** with `NEXT_PUBLIC_SENTRY_DSN` set, cause a client render error on a
page; the global error screen appears and an event lands in the web project's
Sentry Issues.

---

## Reporting a custom error in code

**API** — anywhere you catch something worth surfacing:
```ts
import { captureException } from '../common/sentry.js';

try {
  await risky();
} catch (e) {
  captureException(e, { where: 'billing-webhook', businessId });
  throw e; // rethrow if the request should still fail
}
```

**Web:**
```ts
import { reportError } from '@/lib/report-error';

try {
  await doThing();
} catch (e) {
  reportError(e, { feature: 'checkout' });
}
```

Both are **fire-and-forget** and safe to call when Sentry is disabled (they just
return).

---

## Environment variable reference

| Var | App | Notes |
| --- | --- | --- |
| `SENTRY_DSN` | API | Runtime var. Unset = disabled (errors still logged). |
| `NEXT_PUBLIC_SENTRY_DSN` | Web | **Build-time** var. Unset = disabled. |

Keep DSNs out of git — they live in `.env` (gitignored) locally and in Railway
Variables in deployed environments.
