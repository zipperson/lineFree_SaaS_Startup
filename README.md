# LineFree

**Skip the line, not the service.** LineFree is a multi-tenant SaaS that lets
local businesses run **virtual queues** and **time-slot reservations** — customers
join from their phone and get called when it's their turn, while owners manage
everything from a live dashboard with ML-powered insights.

Built for Philippine SMEs (clinics, salons, restaurants, sports venues,
transport terminals), it spans three surfaces on one API: a **business web
dashboard**, a **customer mobile app**, and a **no-install customer web app**.

> This is a full, working product — not a mockup. Every feature below is
> implemented and runnable locally with the steps further down.

---

## Highlights

- **Virtual queuing + reservations** with real-time updates (WebSocket) and a
  pending-approval booking flow with database-level double-booking protection.
- **Self-serve onboarding** — a business signs up and instantly gets a
  shareable public link (`/b/<slug>`) to drop on Google Maps or Facebook.
- **Machine-learning demand forecasting** — a seasonal (day-of-week × hour)
  model trained on each business's own history, plus plain-language daily
  insights and expected-wait prediction. ([deep dive](docs/forecast.md))
- **AI assistant** — an OpenAI-backed agent that lets customers find businesses
  and join/book conversationally, with a human-in-the-loop confirm step.
- **Subscription plan tiers** (Free / Low / Medium / High) gating features and
  capacity, settable by an admin.
- **Push notifications** across FCM (mobile) and Web Push (browser), with a
  socket/polling fallback so "it's your turn" always lands.
- **Anti-abuse** — no-show cooldowns, OTP rate limiting + cooldown, and a
  customer reliability score shown to staff.
- **Analytics** — live counts, served-per-day, peak hours, service breakdown,
  CSV export, and an owner "today at a glance" briefing.
- **Production-shaped**: JWT auth with rotating refresh tokens, env-gated error
  monitoring (Sentry), CI, and a demo/prod environment split on Railway.

---

## Tech stack

| Layer | Stack |
| --- | --- |
| **API** | NestJS (TypeScript, ESM), Prisma 7 + PostgreSQL, Socket.IO, Firebase Admin (FCM), `web-push`, OpenAI |
| **Web** | Next.js 16 (App Router, React 19), Tailwind CSS v4, Motion (framer-motion) |
| **Mobile** | Flutter (Dart), FCM push |
| **Infra** | Railway (API + Postgres + web), GitHub Actions CI, env-gated Sentry |
| **Testing** | Vitest (API), `tsc`/`next build` typecheck, `flutter analyze` |

Monorepo layout:

```
apps/
  api/      NestJS API + Prisma schema/migrations/seed
  web/      Next.js dashboard + customer web (/go, /b/[slug], /q/[token])
  mobile/   Flutter customer app
docs/       architecture, deploy runbooks, forecast + Sentry guides
.github/    CI workflow
```

---

## Architecture at a glance

- **Tenancy tree.** A `Business` owns everything beneath it (staff, services,
  queues, tickets, resources, reservations, complaints, hours, activity logs).
  Every staff request is scoped to `businessId`; tenants never see each other's
  data.
- **Two account types.** *Staff* (email + password, roles `OWNER`/`MANAGER`/
  `STAFF`) and *Customer* (phone + OTP; first verify = signup). A JWT payload
  distinguishes them; `JwtAuthGuard` + `RolesGuard` + `@StaffOnly()`/
  `@CustomerOnly()`/`@Roles()` decorators enforce access.
- **Real-time + fallback.** Queues push live over a JWT-authenticated WebSocket;
  reservations/complaints poll every few seconds (pausing when the tab is
  hidden) so mobile-driven changes still surface.
- **Customer surfaces.** `/q/[token]` (scan-to-join a specific queue),
  `/b/[slug]` (a business's public page), and `/go` (the full app: discover →
  join/book → my activity), all phone+OTP gated and sharing one session.

More depth: [`docs/forecast.md`](docs/forecast.md),
[`docs/sentry.md`](docs/sentry.md),
[`docs/architecture/`](docs/architecture), [`docs/prod.md`](docs/prod.md).

---

## Running it locally

### Prerequisites
- **Node.js ≥ 20** (24 recommended) and npm
- **PostgreSQL** running locally (or a connection string to one)
- **Flutter** (only if you want to run the mobile app)
- Everything AI/push/monitoring is **optional** — the app runs fully without
  OpenAI, Firebase, Web Push, or Sentry keys (those features degrade to no-ops).
  To turn any of them on, see
  [Enabling the optional integrations](#enabling-the-optional-integrations).

### 1. API + database

```bash
cd apps/api
cp .env.example .env          # then edit DATABASE_URL to point at your Postgres
npm install
npm run db:deploy             # apply migrations
npm run db:seed               # seed demo businesses, queues, courts, test accounts
npm run start:dev             # http://localhost:3001
```

Health check: `curl http://localhost:3001/health` → `{"status":"ok","database":"up"}`.

Minimum `.env` to boot: `DATABASE_URL`, `JWT_SECRET`, `ADMIN_TOKEN`. OTP is
mocked in dev — the 6-digit code is returned in the API response and logged, so
no SMS provider is needed. (Everything else in `.env.example` is optional.)

### 2. Web dashboard + customer web

```bash
cd apps/web
cp .env.example .env          # NEXT_PUBLIC_API_URL defaults to http://localhost:3001
npm install
npm run dev                   # http://localhost:3000
```

- Dashboard: `http://localhost:3000` (redirects to `/dashboard`)
- Customer web app: `http://localhost:3000/go`
- A business's public page: `http://localhost:3000/b/<slug>`

### 3. Mobile app (optional)

```bash
cd apps/mobile
flutter pub get
# Android emulator → the host API is 10.0.2.2:
flutter run --dart-define=API_URL=http://10.0.2.2:3001
```

### Demo logins (from the seed)
- **Owner:** `owner@clinic.test` / `password123`
- **Customer:** any phone number, OTP code shown in the API response (dev).

---

## Useful commands (`apps/api`)

| Command | Does |
| --- | --- |
| `npm run start:dev` | API with hot reload |
| `npm run build` | `prisma generate && nest build` |
| `npm run db:deploy` | apply migrations |
| `npm run db:seed` | seed demo data (set `SEED_RESET=1` to wipe + reseed) |
| `npm run db:migrate` | create a new migration (dev) |
| `npm test` | run the Vitest suite |
| `npm run lint` | oxlint |

Web: `npm run dev` / `npm run build` / `npm run start`. Mobile: `flutter run` /
`flutter analyze` / `flutter build apk --release --dart-define=API_URL=...`.

---

## Feature tour

<details>
<summary><b>Live queues</b></summary>

Customers join a queue (`POST /queue/join`), get a live-updating position, and a
"~N min wait" estimate computed from the queue's recent throughput. Staff run the
line from the Live Queue Manager: call next, serve, complete, no-show, add
walk-ins, create/rename/pause/delete queues, and show a scannable QR. Joining is
blocked when the business is closed, when a queue is full (plan cap), or during a
customer's no-show cooldown.
</details>

<details>
<summary><b>Reservations (pending-approval flow)</b></summary>

Resources have weekly opening hours and a slot length; the API computes
available slots and creates bookings as `PENDING` (holding the slot via a
`@@unique([resourceId, startTime])` race guard). Staff accept → `BOOKED` (push
sent), deny, cancel, or complete. Staff can also make direct walk-in bookings. A
timetable view gives owners a day-at-a-glance overview with conflict detection.
</details>

<details>
<summary><b>Self-serve registration & public links</b></summary>

A business signs up and is immediately usable; it gets a frozen, URL-safe
**slug** and a public page at `/b/<slug>` to share anywhere. Appearing in in-app
customer *search* additionally requires an admin to verify the business (a manual
trust gate) and the owner to verify their email.
</details>

<details>
<summary><b>ML forecasting & daily insights</b></summary>

A recency-weighted day-of-week × hour seasonal model predicts per-hour demand,
peak hour, and expected daily volume; an EWMA predicts wait time. The insights
layer turns this into plain-language guidance on the Statistics page. Full
explanation: <a href="docs/forecast.md">docs/forecast.md</a>.
</details>

<details>
<summary><b>AI assistant</b></summary>

An OpenAI-backed agent (gpt-4o-mini) that reads live data for the customer
(find businesses, check waits) and drafts actions (join/reserve) that only run
after the customer taps Confirm. Guarded by rate limits, a daily action cap, and
prompt-injection filtering. Requires `OPENAI_API_KEY`; degrades to a friendly
"unavailable" message without it.
</details>

<details>
<summary><b>Plans, analytics & monitoring</b></summary>

Four admin-settable plan tiers gate features (statistics, forecast, insights)
and capacity (queues, tickets-per-queue, reservations). Analytics cover live
counts, served-per-day, peak hours, service breakdown, and CSV export. Errors are
reported to Sentry when configured (<a href="docs/sentry.md">docs/sentry.md</a>).
</details>

---

## Enabling the optional integrations

AI, push, and error monitoring are off by default and enabled purely with
**environment variables** — no code changes. Each service checks its key at
startup and no-ops (logging a "disabled" line) when it's unset. Set these in
`apps/api/.env` locally, or in the Railway service's **Variables** tab when
deployed.

| Integration | Env var(s) | Read by | How to get the key |
| --- | --- | --- | --- |
| **AI assistant** (OpenAI) | `OPENAI_API_KEY` · optional `OPENAI_MODEL`, `AI_ACTION_LIMIT` | `apps/api/src/ai/ai.service.ts` | Create a key at platform.openai.com |
| **Mobile push** (Firebase/FCM) | `FCM_SERVICE_ACCOUNT_JSON` (Railway) **or** `FCM_SERVICE_ACCOUNT_PATH` (local file) | `apps/api/src/notification/notification.service.ts` | Firebase project → service-account JSON |
| **Browser push** (Web Push) | `WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY`, `WEB_PUSH_SUBJECT` | `apps/api/src/notification/web-push.service.ts` | `npx web-push generate-vapid-keys` |
| **Error monitoring — API** (Sentry) | `SENTRY_DSN` | `apps/api/src/common/sentry.ts` | Sentry project DSN |
| **Error monitoring — web** (Sentry) | `NEXT_PUBLIC_SENTRY_DSN` | `apps/web/src/lib/report-error.ts` | Sentry project DSN |

Notes:
- **Firebase on Railway:** paste the *entire* service-account JSON as one line
  into `FCM_SERVICE_ACCOUNT_JSON` (Railway's filesystem is ephemeral, so a file
  path won't persist). Locally, point `FCM_SERVICE_ACCOUNT_PATH` at the file.
- **`NEXT_PUBLIC_SENTRY_DSN` is build-time** — set it before building the web app
  and redeploy to apply a change (a restart isn't enough).
- Never commit keys — `.env` and `secrets/` are gitignored.

Step-by-step guides: [`docs/SETUP_AI_FCM.md`](docs/SETUP_AI_FCM.md) (OpenAI +
Firebase) and [`docs/sentry.md`](docs/sentry.md) (Sentry). Every variable is also
documented inline in [`apps/api/.env.example`](apps/api/.env.example) and
[`apps/web/.env.example`](apps/web/.env.example).

---

## Deployment

API + Postgres + web all run on **Railway**, split into **demo** and **prod**
environments that share one codebase and differ only by env vars (the `demo` and
`prod` git branches track each environment). Runbooks:
[`docs/architecture/deploy-railway.md`](docs/architecture/deploy-railway.md) and
[`docs/architecture/deploy-railway-web-and-envs.md`](docs/architecture/deploy-railway-web-and-envs.md).

---

## Status & roadmap

Shipped and working: everything in the feature tour above. On the roadmap
(documented in [`docs/prod.md`](docs/prod.md)): real SMS (Semaphore) and email
(Resend) delivery, Google sign-in, and subscription billing (a 30-day free trial
→ pay-to-continue, with the plan flag already in place).
