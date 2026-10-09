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