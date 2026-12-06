<div align="center">

<img src="docs/screenshots/logo.png" alt="LineFree logo" width="120" />

# LineFree

### Skip the line, not the service.

A multi-tenant SaaS for virtual queues and time-slot reservations. Customers join from their phone and get called when it's their turn. Owners run the floor from a live dashboard with machine-learning demand forecasts.

[![CI](https://github.com/zipperson/lineFree_SaaS_Startup/actions/workflows/ci.yml/badge.svg)](https://github.com/zipperson/lineFree_SaaS_Startup/actions/workflows/ci.yml)
![NestJS](https://img.shields.io/badge/API-NestJS-E0234E?logo=nestjs&logoColor=white)
![Next.js](https://img.shields.io/badge/Web-Next.js%2016-000000?logo=nextdotjs&logoColor=white)
![Flutter](https://img.shields.io/badge/Mobile-Flutter-02569B?logo=flutter&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/DB-PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/ORM-Prisma%207-2D3748?logo=prisma&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)

</div>

<p align="center">
  <img src="docs/screenshots/02-dashboard-live.png" alt="LineFree live dashboard" width="900" />
</p>

---

## Why LineFree

Waiting in line is a daily friction for Filipino SMEs and their customers: clinics, salons, restaurants, sports venues, transport terminals. LineFree replaces the physical line with a virtual one. A customer scans a QR code or opens a link, joins from their phone, and is notified when it's their turn. The business gets a real-time view of who's waiting, who's next, and how the day is going, plus forecasts of how busy it will be.

It is a complete, working product with three surfaces on one API:

| Surface | For | Tech |
| --- | --- | --- |
| **Business dashboard** | Owners and staff | Next.js 16 |
| **Customer web app** (no install) | Customers | Next.js 16 |
| **Customer mobile app** | Customers | Flutter |

---

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/01-login.png" alt="Business sign-in" /><br /><sub><b>Business sign-in.</b> Email and password for owners and staff.</sub></td>
    <td width="50%"><img src="docs/screenshots/02-dashboard-live.png" alt="Live dashboard with daily briefing" /><br /><sub><b>Live dashboard.</b> Daily briefing, queue and reservation overview in one place.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/03-live-queue.png" alt="Live queue manager" /><br /><sub><b>Live queue manager.</b> Call next, serve, complete, no-show, add walk-ins, manage queues.</sub></td>
    <td width="50%"><img src="docs/screenshots/04-services-manager.png" alt="Services manager" /><br /><sub><b>Services manager.</b> Everything customers can queue for or book.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/05-complaints.png" alt="Complaints" /><br /><sub><b>Complaints.</b> Review, reply to, and resolve customer feedback.</sub></td>
    <td width="50%"><img src="docs/screenshots/06-statistics.png" alt="Daily statistics with AI insights and forecast" /><br /><sub><b>Daily statistics.</b> Served, wait time, no-shows, completion, plus the AI insights and forecast card and CSV export.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/07-ticket-monitor.png" alt="Ticket monitor display" /><br /><sub><b>Ticket monitor.</b> A full-screen "now serving" display for the waiting room.</sub></td>
    <td width="50%"><img src="docs/screenshots/08-scan-to-join-qr.png" alt="Scan to join QR code" /><br /><sub><b>Scan to join.</b> A printable QR per queue that customers scan to join.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/10-business-profile-link.png" alt="Business profile with public link and QR" /><br /><sub><b>Business profile.</b> A public page and QR code for every business, ready to share.</sub></td>
    <td width="50%"><img src="docs/screenshots/11-csv-export.png" alt="CSV export opened in Excel" /><br /><sub><b>CSV export.</b> Ticket history with created, called, and completed times and wait minutes.</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/09-customer-queue-join.png" alt="Customer join page with wait estimate" width="360" /><br />
  <sub><b>Customer join page.</b> Open status, people waiting, and an estimated wait, with no app install.</sub>
</p>

---

## Features

**Queues and reservations**
- Real-time virtual queues over a JWT-authenticated WebSocket, with live position updates.
- Customer-facing wait estimate on the join screen, computed from the queue's recent throughput.
- Reservations with a pending-approval flow. A pending request holds its slot, and a database unique constraint prevents double-booking races.
- Reservation timetable view with conflict detection and a double-confirm when accepting overlapping requests.
- Owner queue management: create, rename, pause, and delete queues.

**Growth and onboarding**
- Self-serve business signup that provisions a business, its primary branch, and the owner account in one transaction.
- Every business gets a frozen, URL-safe public page at `/b/<slug>` plus a QR code to share anywhere.
- Scan-to-join QR codes per queue (`/q/<token>`), rotatable to invalidate printed codes.
- Admin verification gate controlling who appears in in-app customer search.

**Intelligence**
- **Demand forecasting.** A recency-weighted day-of-week by hour seasonal model, trained on each business's own ticket history, predicts hourly demand, peak hour, and expected daily volume. An EWMA predicts wait time. See [docs/forecast.md](docs/forecast.md).
- **Daily insights.** Plain-language takeaways ("busiest around 2 PM", "no-show rate down from 18%") derived from the model and recent stats.
- **AI assistant.** An OpenAI-backed agent that finds businesses and drafts join/book actions, which only execute after the customer taps Confirm.
- Owner daily briefing, customer reliability score for staff, and CSV export.

**Trust and safety**
- Anti-abuse: no-show cooldowns, OTP request cooldown and hourly caps, per-IP limits.
- Subscription tiers (Free, Low, Medium, High) gating features and capacity, set by an admin.
- JWT access tokens with rotating, server-revocable refresh tokens, tenant isolation enforced in every service query.

**Notifications and operations**
- FCM push (mobile) and Web Push (browser), with socket/polling fallback so "it's your turn" always lands. Stale tokens are pruned automatically.
- Env-gated Sentry error reporting and structured JSON error logs. See [docs/sentry.md](docs/sentry.md).
- CI on every push, and demo/prod environments on Railway that share one codebase.

---

## Tech stack

| Layer | Stack |
| --- | --- |
| **API** | NestJS (TypeScript, ESM), Prisma 7, PostgreSQL, Socket.IO, Firebase Admin, `web-push`, OpenAI |
| **Web** | Next.js 16 (App Router), React 19, Tailwind CSS v4, Motion |
| **Mobile** | Flutter (Dart), Firebase Cloud Messaging |
| **Infra** | Railway (API, Postgres, web), GitHub Actions CI |
| **Quality** | Vitest, `tsc`, `next build`, `flutter analyze`, oxlint |

```
apps/
  api/      NestJS API, Prisma schema, migrations, seed
  web/      Next.js dashboard and customer web (/go, /b/[slug], /q/[token])
  mobile/   Flutter customer app
docs/       architecture, deploy runbooks, forecast and Sentry guides
.github/    CI workflow
```

---

## Architecture

- **Tenancy tree.** A `Business` owns everything beneath it (staff, services, queues, tickets, resources, reservations, complaints, hours, activity logs). Every staff request is scoped to `businessId`, so tenants never see each other's data.
- **Two account types.** Staff sign in with email and password (roles `OWNER`, `MANAGER`, `STAFF`). Customers sign in with phone and OTP, where the first verification is the signup. `JwtAuthGuard`, `RolesGuard`, and `@StaffOnly()` / `@CustomerOnly()` / `@Roles()` enforce access.
- **Real-time with a fallback.** Queues push live over WebSocket. Reservations and complaints poll every few seconds, pausing when the tab is hidden.
- **Customer surfaces share one session.** `/q/[token]`, `/b/[slug]`, and `/go` all use the same phone+OTP session.

Deeper reading: [docs/forecast.md](docs/forecast.md), [docs/sentry.md](docs/sentry.md), [docs/architecture](docs/architecture), [docs/prod.md](docs/prod.md).

---

## Run it locally

### Prerequisites
- Node.js 20 or newer (24 recommended) and npm
- PostgreSQL running locally
- Flutter, only if you want the mobile app

OpenAI, Firebase, Web Push, and Sentry are optional. The app runs fully without them and those features no-op. See [Optional integrations](#optional-integrations).

### 1. API and database

```bash
cd apps/api
cp .env.example .env     # set DATABASE_URL, JWT_SECRET, ADMIN_TOKEN
npm install
npm run db:deploy        # apply migrations
npm run db:seed          # demo businesses, queues, courts, accounts
npm run start:dev        # http://localhost:3001
```

Check it: `curl http://localhost:3001/health` should return `{"status":"ok","database":"up"}`.

### 2. Web app

```bash
cd apps/web
cp .env.example .env     # NEXT_PUBLIC_API_URL defaults to http://localhost:3001
npm install
npm run dev              # http://localhost:3000
```

| URL | What it is |
| --- | --- |
| `http://localhost:3000` | Business dashboard (redirects to `/dashboard`) |
| `http://localhost:3000/go` | Customer web app |
| `http://localhost:3000/b/sunrise-medical-clinic` | A business's public page |

### 3. Mobile app (optional)

```bash
cd apps/mobile
flutter pub get
flutter run --dart-define=API_URL=http://10.0.2.2:3001   # Android emulator
```

### Demo logins (from the seed)

| Role | Credentials |
| --- | --- |
| Business owner | `owner@clinic.test` / `password123` |
| Business staff | `staff@clinic.test` / `password123` |
| Customer | Any phone number. In dev the OTP is returned by the API and shown on screen. |

The seeded businesses are on the High plan, so statistics, forecasts, and insights are all visible.

### Commands (`apps/api`)

| Command | Does |
| --- | --- |
| `npm run start:dev` | API with hot reload |
| `npm run build` | `prisma generate && nest build` |
| `npm run db:deploy` | Apply migrations |
| `npm run db:seed` | Seed demo data (`SEED_RESET=1` wipes and reseeds) |
| `npm run db:migrate` | Create a new migration |
| `npm test` | Run the Vitest suite |
| `npm run lint` | oxlint |

---

## Optional integrations

All off by default and enabled with environment variables only (no code changes). Set them in `apps/api/.env` locally, or in the Railway service's Variables tab when deployed.

| Integration | Env var(s) | Get the key |
| --- | --- | --- |
| AI assistant (OpenAI) | `OPENAI_API_KEY`, optional `OPENAI_MODEL`, `AI_ACTION_LIMIT` | platform.openai.com |
| Mobile push (FCM) | `FCM_SERVICE_ACCOUNT_JSON` (Railway) or `FCM_SERVICE_ACCOUNT_PATH` (local) | Firebase service-account JSON |
| Browser push | `WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY`, `WEB_PUSH_SUBJECT` | `npx web-push generate-vapid-keys` |
| Sentry (API) | `SENTRY_DSN` | Sentry project DSN |
| Sentry (web) | `NEXT_PUBLIC_SENTRY_DSN` (build-time) | Sentry project DSN |

On Railway, paste the entire Firebase JSON on one line into `FCM_SERVICE_ACCOUNT_JSON`, since the filesystem is ephemeral. Never commit keys: `.env` and `secrets/` are gitignored. Step-by-step: [docs/SETUP_AI_FCM.md](docs/SETUP_AI_FCM.md) and [docs/sentry.md](docs/sentry.md).

---

## Deployment

API, Postgres, and web run on Railway, split into demo and prod environments that share one codebase and differ only by environment variables. The `demo` and `prod` git branches track each environment. See [docs/architecture/deploy-railway.md](docs/architecture/deploy-railway.md) and [docs/architecture/deploy-railway-web-and-envs.md](docs/architecture/deploy-railway-web-and-envs.md). A Railway Cron service can reset the demo database on a schedule ([docs/DEMO_RUNBOOK.md](docs/DEMO_RUNBOOK.md)).

---

## Roadmap

Real SMS delivery (Semaphore) and transactional email, Google sign-in, and subscription billing (30-day free trial, then pay-to-continue; the plan flag is already in place). Details in [docs/prod.md](docs/prod.md).
