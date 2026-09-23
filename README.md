# LineFree

A SaaS platform for small businesses in the Philippines: digital queuing and
time-slot reservations. Customers skip the physical wait; businesses manage
customer flow from a dashboard.

## Live

- API (NestJS + PostgreSQL, Railway): https://linefreesaasstartup-production.up.railway.app
- Business dashboard (Next.js, Vercel): https://line-free-saa-s-startup.vercel.app
- Customer app (Flutter): run locally, points at the API above.

See **[docs/DEMO_RUNBOOK.md](docs/DEMO_RUNBOOK.md)** for credentials and the demo script.

## Structure

- `apps/api` — NestJS API. Auth (staff email/password + customer phone/mock-OTP),
  queues & tickets, reservations, real-time WebSocket gateway, analytics, FCM
  (optional). Prisma + PostgreSQL.
- `apps/web` — Next.js business dashboard: live queue management, reservations,
  analytics.
- `apps/mobile` — Flutter customer app: browse businesses, join queues (live
  ticket), book time slots.
- `docs/` — API contract (`docs/api/auth-contract.md`), deploy guides
  (`docs/architecture/`), and the demo runbook.

## Quick start (local)

```
# API  (needs PostgreSQL; configure apps/api/.env)
cd apps/api && npm install && npm run db:migrate && npm run db:seed && npm run start:dev

# Dashboard  (http://localhost:3000)
cd apps/web && npm install && npm run dev

# Customer app  (web target for a quick look)
cd apps/mobile && flutter run -d chrome --dart-define=API_URL=http://localhost:3001
```

Demo logins (password `password123`): `owner@clinic.test`, `owner@ace.test`.
Customer OTP is mocked — any phone, code `123456`.

## Scope

MVP covers queuing + reservations. Payments and the AI assistant are intentionally
out of scope for this milestone.
