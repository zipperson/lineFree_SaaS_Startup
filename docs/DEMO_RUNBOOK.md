# LineFree — Demo Runbook

Everything you need to run and present the MVP.

## What's live online

| Piece | URL | Notes |
|-------|-----|-------|
| API (NestJS + PostgreSQL) | https://linefreesaasstartup-production.up.railway.app | Railway. `/health` returns status. |
| Business dashboard (Next.js) | https://line-free-saa-s-startup.vercel.app | Vercel. Talks to the Railway API. |
| Customer app (Flutter) | run locally (web or device) | Defaults to the Railway API. |

## Demo credentials (seeded)

Business staff (dashboard) — password `password123`:
- `owner@clinic.test` / `staff@clinic.test` — Sunrise Medical Clinic (has "Consultation Queue")
- `owner@ace.test` / `staff@ace.test` — Ace Pickleball Courts (has Court 1 & Court 2)

Customer (mobile) — any phone number, OTP is mocked:
- Enter any phone (e.g. `+639170000001`) and the fixed code **`123456`**.

## Running the customer app for the demo

The Flutter app points at the live Railway API by default, so no backend needed locally.

Web (simplest for screen-share):
```
cd apps/mobile
flutter run -d chrome
```

On a device/emulator (debug build, no release APK needed):
```
cd apps/mobile
flutter run
```

Point the app at a LOCAL API instead of Railway (optional):
```
flutter run -d chrome --dart-define=API_URL=http://localhost:3001
# Android emulator uses 10.0.2.2 for the host machine:
flutter run --dart-define=API_URL=http://10.0.2.2:3001
```

to run it as a windowsapplication go to 
```
cd apps/mobile
flutter run -d windows
```

## The hero demo (2 screens side by side)

Open the **dashboard** (log in as `owner@clinic.test`) and the **customer app** together.

1. Dashboard → **Queues** → select "Consultation Queue". Note the live indicator (● live).
2. Customer app → sign in (`+639170000001` / `123456`) → tap **Sunrise Medical Clinic** → tap **Consultation Queue** → **you get a ticket with a live position**.
3. Back on the dashboard, the customer appears in the waiting list **instantly** (WebSocket).
4. Dashboard → **Call next**. On the customer's phone, the ticket flips to **"It's your turn!"** in real time.
5. Dashboard → **Complete**. 

Reservations:
6. Customer app → a business with courts (Ace Pickleball) → tap **Court 1** → pick a date → tap an open slot → **Reservation confirmed**.
7. Dashboard (log in as `owner@ace.test`) → **Reservations** → the booking shows up.
8. Dashboard → **Reservations** also shows live count cards + charts (served/day, peak hours).

## Running the whole stack locally (optional)

API:
```
cd apps/api
npm install
npm run db:migrate      # first time
npm run db:seed         # first time (skips if data exists; SEED_RESET=1 to force)
npm run start:dev       # http://localhost:3001
```
Requires PostgreSQL with `DATABASE_URL` in `apps/api/.env`.

Dashboard:
```
cd apps/web
npm install
npm run dev             # http://localhost:3000 (uses .env.local -> localhost:3001)
```

## Known follow-ups (deliberately deferred)

- **Push notifications (FCM):** the API already fires the right events and no-ops
  cleanly without Firebase configured. Enabling real push needs a Firebase project:
  add `firebase_core` + `firebase_messaging` to the Flutter app with
  `google-services.json` (Android) / `GoogleService-Info.plist` (iOS), register the
  device token on login via `POST /me/fcm-token`, and set `FCM_SERVICE_ACCOUNT_PATH`
  on the API. In-app live updates (WebSocket) already cover the demo without push.
- **Release APK:** `flutter build apk` currently fails on this machine due to an
  Android SDK/licenses toolchain issue (sdkmanager crash), unrelated to the app code
  (the app builds for web). Fix by updating Android command-line tools / accepting
  licenses in Android Studio's SDK Manager, then `flutter build apk --release`.
  For the demo, run on web or a device with `flutter run`.
- **Payments** and the **AI assistant** are out of MVP scope by design.

## Payments (future)

Out of scope for the MVP. When added, follow the plan's provider-agnostic flow
(PayMongo/Xendit), server-side verification via webhooks, and never trust the client.


---

start api reset
cd apps/api
$env:SEED_RESET=1; node node_modules/tsx/dist/cli.mjs prisma/seed.ts
node dist/main.js
Start-Sleep -Seconds 6

start without resetting
cd apps/api
node node_modules/@nestjs/cli/bin/nest.js build
node dist/main.js
cd apps\api

railway link
SEED_RESET=1 npm run db:reset -- --force
SEED_RESET=1 
npm run db:seed

flutter install
flutter build apk --release

Dev: flutter run --dart-define=API_URL=http://10.0.2.2:3001
Demo: flutter build apk --release --dart-define=API_URL=https://linefreesaasstartup-production-9fad.up.railway.app/
Prod: flutter build apk --release --dart-define=API_URL=https://<prod-api>


npm run release debug
npm run start:prod normal

These are two completely different systems that are easy to conflate — let me be precise about each, grounded in the actual code. Let me read the AI service's core loop since I want to describe its tool-calling accurately.Now I have both systems accurately. Here's how each works.

---

# 1. The ML forecasting (`forecast.service.ts`)

This is a **statistical model you own**, trained on each business's own data. No external service, no API key, no LLM. It answers: *"how busy will this business be at each hour today, and how long will people wait?"*

### How it learns (the "training")

**Step 1 — gather history.** Pull every ticket from the last ~8 weeks. Each ticket's `createdAt` is a "demand arrived at this moment" event.

**Step 2 — bucket by the two patterns that drive queues:** day-of-week and hour-of-day, in Philippine time. A Monday-2pm ticket and a Saturday-2pm ticket land in different cells of a 7×24 grid. This captures **seasonality** — businesses are busy at recurring times, not randomly.

**Step 3 — weight recent weeks more (this is the actual "learning").** Each ticket's contribution decays with age:

```
weight = 0.5 ^ (weeksAgo / 3)
```

A 3-week half-life means last week dominates, but a month still counts. So if a shop just got busier or changed hours, the forecast adapts instead of being anchored to stale data. This is the **exponential-smoothing / Holt-Winters** family — a legitimate, textbook time-series technique.

**Step 4 — turn weighted totals into an expectation.** For today's weekday, divide the weighted ticket count in each hour-cell by the weighted number of that-weekday days observed. *"Across ~4 recent Mondays there were ~8 tickets at 10am → expect ~2 at 10am today."* Repeat for 24 hours → the demand curve, a peak hour, and an expected daily total.

**Step 5 — classify** each hour quiet / normal / busy *relative to that business's own average* (so "busy" means busy for them).

**Step 6 — predict wait time** separately: an **EWMA** (exponentially-weighted moving average, α 0.3) over recently served tickets' realized waits (`calledAt − createdAt`), recent customers weighted most.

**Step 7 — confidence** from sample size: high (≥200 tickets + ≥3 weeks of that weekday), medium (≥50), else low — so it's honest when data is thin.

### Daily insights (`insights.service.ts`)
Takes the forecast output + 7-day/14-day summary stats and writes **plain-language sentences**: "Busiest around 2 PM today," "No-show rate 12%, down from 18% last week." Every sentence is deterministic and traces to a number — nothing is generated by a language model.

**One-liner:** *It learns each business's weekly rhythm from its own ticket history, weighting recent weeks more, to forecast per-hour demand and wait times.* Fast, free, explainable, runs server-side.

---

# 2. The AI assistant (`ai.service.ts`)

This is a **conversational agent built on OpenAI** (`gpt-4o-mini`), that lets a *customer* do things by chatting — "find a barbershop near me and join the queue." Completely separate from forecasting.

### How a message flows

1. **Guard first.** If `OPENAI_API_KEY` is unset → "not configured" (what you hit on Railway). Then a per-customer **rate-limit** check, a **daily action limit** check, and a **prompt-injection filter** that refuses jailbreak attempts *before* spending an OpenAI call.

2. **Build the conversation:** a system prompt (defines what LineFree's assistant may do, keeps it on-topic) + the last 8 messages of history + the new user message.

3. **Agent loop with tools (up to 6 turns).** It calls OpenAI with a set of **tools** (functions) the model can invoke. Two kinds:
   - **Read-only tools** (find businesses, check wait times, list the customer's tickets) → **executed immediately** server-side; the result is fed back to the model so it can keep reasoning. This is standard "function calling / tool use."
   - **Action tools** (join a queue, make/cancel a reservation) → **NOT executed.** The model proposes it, and the server returns a `pendingAction` with a specific human-readable summary ("Join the queue at Sunrise Medical Clinic"). The customer must press **Confirm**, which hits `/ai/confirm` to actually execute it.

4. **Guardrails throughout:** action limit checked *before* proposing; the real tool runs only on explicit confirm; all tool execution is server-side against the real database with the customer's own identity (the model never touches the DB directly).

**One-liner:** *A guarded OpenAI agent that can look things up for the customer and draft actions, but only performs an action after the customer confirms it.*

---

## The key distinction (important for your pitch)

| | **Forecasting** | **AI assistant** |
|---|---|---|
| What it is | Your own statistical ML model | OpenAI LLM agent |
| Trained on | The business's ticket history | Pre-trained by OpenAI |
| Needs a key / costs money | No | Yes (per request) |
| Who uses it | Business owner (Statistics page) | Customer (chat) |
| Answers | "How busy will I be? How long is the wait?" | "Help me find a place and join its queue" |
| Explainable | Fully (traces to numbers) | It's a language model |

When a committee or judge asks "where's the machine learning," the honest answer is: **the forecasting is the ML** (a model you built and can walk through math-by-math), and **the AI assistant is applied LLM tooling** (agentic function-calling with a human-in-the-loop confirm step). They're genuinely two different capabilities, and it's worth presenting them as such rather than blurring them into one "AI" claim.


---

## Auto-resetting the demo database every 2 hours

For a public/shared demo you usually want the data wiped back to the clean seed
on a schedule so visitors' test tickets/bookings don't pile up. The seed already
does a full wipe + reseed when `SEED_RESET=1` (see `apps/api/prisma/seed.ts`);
we just need something to run it on a timer. Use a **Railway Cron service** — it
runs inside the project's private network (so the internal `DATABASE_URL`
resolves) and is isolated from the live API process.

### Setup (one time, in the demo Railway project)

1. **New → GitHub Repo →** this repo (a third service in the demo project,
   alongside the API and web services).
2. That service → **Settings**:
   - **Root Directory** = `apps/api`
   - **Branch** = `demo`
   - **Custom Start Command** = `npm run db:reseed`
     (`prisma migrate deploy && tsx prisma/seed.ts`)
3. **Settings → Cron Schedule** = `0 */2 * * *` (every 2 hours, on the hour).
   > Railway runs the service on the schedule, lets it finish, and stops it —
   > a cron service is expected to run-and-exit, which `db:reseed` does.
4. **Variables** on this service:
   - `DATABASE_URL` = reference the **demo** Postgres (`${{Postgres.DATABASE_URL}}`)
   - `SEED_RESET` = `1`  ← this is what makes the seed wipe instead of skip
5. Deploy. Check the logs for `Seeding database...` → `Seeded join tokens…`.

### Important notes

- ⚠️ **Only do this on the DEMO project.** `SEED_RESET=1` wipes ALL business,
  customer, ticket, and reservation data. Never add this cron (or
  `SEED_RESET=1`) to the prod project.
- The reseed also re-applies the demo plan/verification (seeded businesses come
  back on the HIGH plan, verified), so forecasts/insights keep working after
  each reset.
- Pick a schedule that won't interrupt a live pitch — e.g. avoid resets during a
  scheduled demo window, or trigger a manual reseed right before presenting
  (Railway lets you run the cron service on demand too).
- Cron timing is wall-clock UTC. `0 */2 * * *` fires at 00:00, 02:00, 04:00 …
  UTC. Adjust the expression if you want it aligned to local time.

### Alternatives (not recommended here)

- **In-process scheduler** in the API (`@nestjs/schedule`): runs the destructive
  wipe inside the live server process and fires relative to boot, not wall-clock
  — riskier. Avoid for a destructive job.
- **External cron → admin endpoint**: adds a DB-wiping HTTP endpoint (attack
  surface) and GitHub Actions cron is loose on timing. The Railway Cron service
  is cleaner.
