LineFree — Production Readiness Plan
Problem statement
Take LineFree from a working demo to a production system that paying businesses can rely on. This means: (1) replace mocked auth delivery with real providers and add Google sign-in, (2) consolidate hosting onto Railway (drop Vercel), (3) establish demo/prod branches that differ only by config, and (4) close the security, reliability, and operational gaps found in a code audit.

Requirements (confirmed)
Google = Sign in with Google (OAuth), client-side ID token verified server-side at POST /auth/google.
Google login for both customers and staff.
SMS via Semaphore (random codes, real send); mock kept for dev/demo.
Real transactional email for staff verify/reset.
Demo + prod branches in the same repo, differing by env/config only.
Railway hosts everything (API + Postgres + Next.js web); remove Vercel.
Background (verified current state)
Auth is production-shaped already: JWT access + rotating opaque refresh + server-side revocation (TokenService), hashed at rest. Only delivery (SMS/email) is mocked, via clean abstract OtpService/MailService with Mock* impls bound in auth.module.ts.
Customer = phone-only (no email/password); Staff = email+password; RefreshToken already spans both account types. No OAuth/identity table.
Deploy: API + Postgres on Railway (
railway.json
, Nixpacks, /health, migrations via prestart:prod). Web currently on Vercel. No CI.
Firebase present for FCM push only (not auth).
Audit findings folded into this plan
CRITICAL: 
fcm.json
 (a live Firebase private key) is committed; .gitignore only covers .env*.
CRITICAL: WebSocket gateway CORS is origin: true (open); REST CORS is restricted — gateway bypasses it.
CRITICAL: socket subscribeQueue authenticates but doesn't authorize — any customer can subscribe to any queue (cross-tenant data leak incl. customerIds).
HIGH: JWT_SECRET/ADMIN_TOKEN fall back to known defaults instead of failing fast in prod.
HIGH: admin guard uses non-constant-time !== on a single static god-token.
HIGH: rate limiting is in-memory (breaks across replicas/restarts); no global throttling; this matters once SMS costs real money.
HIGH: no error monitoring/structured logging; no CI; unverified DB backups.
MED: committed generated Prisma client; UTC-wall-clock + hardcoded PH offset; single process does everything; APK sideloading; payments model chosen but unbuilt.
Design decisions
Config over code for demo/prod. Both branches run identical source; they differ only in Railway env vars + which project/DB/secrets they point at. AUTH_OTP_PROVIDER / AUTH_MAIL_PROVIDER (mock|semaphore / mock|resend) select adapters at module init. main is integration; feature → main → fast-forward into demo and prod.
Single repo, branches not forks — avoids drift; secrets never live in git anyway.
Railway, one project per environment, 3 services each (Postgres + api + web). next start is a long-running service; NEXT_PUBLIC_* are build-time, set before build.
Google = client-side ID token → server verify (google-auth-library), then issue our own JWT pair. No server redirect URIs.
Identity model: AuthIdentity table (provider+providerId → account) + Customer.email?, so one account can hold phone + Google and add providers later. Linking rule: Google email matching a Staff → link/login staff; otherwise upsert a Customer.
Fail fast on missing secrets in production; keep known-default fallbacks only outside prod.
Prisma schema changes
prisma

model Customer {
  // ...existing...
  email String? @unique   // nullable: phone-only customers have none
}

model AuthIdentity {
  id          String   @id @default(cuid())
  provider    String   // 'phone' | 'google'
  providerId  String   // phone number, or Google 'sub'
  email       String?
  accountType String   // 'customer' | 'staff'
  subjectId   String   // Customer.id or Staff.id
  createdAt   DateTime @default(now())
  @@unique([provider, providerId])
  @@index([accountType, subjectId])
}
One migration add_auth_identity; existing phone/email flows unaffected.

New environment variables (added to .env.example)
Providers: AUTH_OTP_PROVIDER, AUTH_MAIL_PROVIDER
SMS: SEMAPHORE_API_KEY, SEMAPHORE_SENDER_NAME
Email: RESEND_API_KEY, MAIL_FROM
Google: GOOGLE_CLIENT_IDS (API, comma-sep web+android+ios); NEXT_PUBLIC_GOOGLE_CLIENT_ID (web)
Abuse: OTP_REQUEST_MAX_PER_HOUR; REDIS_URL (shared rate limiting)
Monitoring: SENTRY_DSN (api + web)
Task breakdown
Grouped into three phases. Each task is independently shippable, ends with a working increment, and is verified before moving on. Verification commands: API nest build + boot; web tsc --noEmit + next build; mobile flutter analyze + flutter build apk --debug. Auth exercised against mock providers locally (no spend).

PHASE A — Security & hygiene hardening (do first, before anything else)
Task A1 — Rotate and remove the committed Firebase key. Remove 
fcm.json
 from the repo; add apps/api/secrets/ (and *.json under it) to .gitignore. Rotate the service-account key in Google Cloud (the committed one is compromised). Move the key to Railway env (FCM_SERVICE_ACCOUNT_JSON). Purge from git history if feasible. Demo: push still works (FCM no-ops without the key). Test: git status clean of the secret; API boots.

Task A2 — Lock down the WebSocket gateway. Drive QueueGateway CORS from CORS_ORIGINS (same source as REST). Add authorization to subscribeQueue: staff may subscribe only to their business's queues; customers only to a queue they hold a ticket in. Reject otherwise. Test: a cross-tenant subscribe is denied; same-tenant still gets queueState.

Task A3 — Fail fast on missing secrets; harden admin token. In production (NODE_ENV=production), throw at boot if JWT_SECRET or ADMIN_TOKEN is unset/equals a known default. Replace the admin-token !== with crypto.timingSafeEqual. Keep dev fallbacks only outside prod. Test: boot with missing JWT_SECRET + NODE_ENV=production → process exits with a clear error; dev unaffected.

Task A4 — Stop committing the generated Prisma client. Gitignore apps/api/src/generated/prisma; confirm the build's prisma generate produces it. Removes merge-conflict noise across the demo/prod branches. Test: clean build regenerates the client; API builds.

PHASE B — Platform: branches, Railway web, CI, observability, backups
Task B1 — Branch + env scaffolding. Create demo and prod branches off main. Add all new env keys (above) to 
.env.example
 and 
.env.example
. Document per-branch env in docs/. Demo: unchanged behavior. Test: build passes on each branch.

Task B2 — Host the web app on Railway (remove Vercel). Add 
railway.json
 (Nixpacks build npm run build, start npm run start), add a trivial 
route.ts
, update 
deploy-railway.md
 for a web service (root apps/web, build-time NEXT_PUBLIC_*, CORS flip from Vercel origin to the Railway web domain), remove Vercel references. Test: apps/web npm run build && npm run start locally serves; health route 200s.

Task B3 — CI pipeline (GitHub Actions). On PRs to main/demo/prod: API build + vitest, web tsc+build, flutter analyze. Block deploys on failure. Test: pipeline green on a no-op PR.

Task B4 — Error monitoring + structured logging. Add Sentry to API (Nest interceptor/filter) and web; structured JSON logs in prod. Wire SENTRY_DSN per environment. Test: a thrown test error surfaces in Sentry from a local run with a dev DSN.

Task B5 — Database durability. Enable + verify automated backups and point-in-time recovery on the prod Railway Postgres; document a tested restore and a migration-rollback procedure (bad migration can wedge prestart:prod). Test: a restore drill on a throwaway copy succeeds. (Account-side; I document, you execute.)

PHASE C — Real auth providers + Google sign-in
Task C1 — SMS hardening + Semaphore adapter. Fix MockOtpService to use real random codes (TokenService.randomOtp()) and only expose devCode when non-prod AND provider=mock. Add SemaphoreOtpService (same DB lifecycle, real send, clean failure). Add shared rate limiting on request-otp (per-phone + per-IP via REDIS_URL; OTP_REQUEST_MAX_PER_HOUR), and add a global @nestjs/throttler guard (login/signup/reset/AI). Select OTP provider by AUTH_OTP_PROVIDER in auth.module.ts. Demo: mock still returns a code. Prod: real SMS. Test: limiter unit test; mock path intact.

Task C2 — Real email adapter (Resend). Add ResendMailService (verification + reset) using RESEND_API_KEY/MAIL_FROM; select by AUTH_MAIL_PROVIDER. Replace Math.random() verify/reset tokens with TokenService-grade randomness. Demo: mock logs link. Test: build + mock path intact.

Task C3 — AuthIdentity schema + migration + Customer.email. Add the models/migration above; regenerate client; add an IdentityService (findBySocial, linkIdentity). Existing flows unaffected; seed still runs. Test: migrate + phone/email login unchanged.

Task C4 — POST /auth/google (verify + issue our tokens). Add google-auth-library; verify ID token against GOOGLE_CLIENT_IDS; resolve/link account per the rule (existing google identity → that account; email matches staff → link staff; else upsert customer + create google identity); issue the normal token pair; return accountType. Test: unit-test the resolve/link branches with a stubbed verifier.

Task C5 — Web Google button. Add Google Identity Services to staff login/signup and the public /q/[token] customer page; POST credential to /auth/google; store tokens (lf_token staff / lf_customer_token customer) and route by accountType. Env NEXT_PUBLIC_GOOGLE_CLIENT_ID. Test: tsc + next build.

Task C6 — Mobile Google sign-in. Add google_sign_in; "Continue with Google" → ID token → POST /auth/google → store via existing AuthService. Phone+OTP needs no mobile change (server flips the provider). Test: flutter analyze + debug APK.

Task C7 — Verify + document + wire branches/Railway. End-to-end run of every flow against mock providers locally; document Google Cloud / Semaphore / Resend provisioning + per-branch env; create the demo/prod Railway projects (Postgres + api + web each) pointed at their branches. Test: all three apps build; flows pass on mock config.

Branch & deploy model

main  → integration (mock providers)
 ├─ demo → Railway "demo" project (Postgres+api+web); *_PROVIDER=mock, devCode on, Google optional, zero external cost
 └─ prod → Railway "prod" project (Postgres+api+web); real SEMAPHORE/RESEND/GOOGLE keys, NODE_ENV=production (no devCode), strong JWT_SECRET, locked CORS_ORIGINS
Feature → main → fast-forward into demo/prod. Code identical across all three; only env differs. If a true code difference is ever needed, use a runtime APP_MODE flag, not a divergent branch.

External provisioning (you execute; verify current docs — these change)
Google Cloud: project, OAuth consent screen, 3 client IDs (Web, Android w/ SHA-1, iOS).
Semaphore: account, API key, registered PH sender name (A2P approval lead time).
Resend: account, API key, verified sending domain (SPF/DKIM DNS).
Railway: demo + prod projects, 3 services each, env groups, generated domains.
DB backups: enable + test restore on prod Postgres.
App stores: Play/App Store accounts for real distribution (replaces APK sideloading).
Payments (roadmap, not in this plan's build)
Per-business gateway (PayMongo/Xendit): each business connects their own account; money never flows through your servers; verify via idempotent server-side webhooks; your SaaS subscription billed separately.

Suggested order
Phase A (A1 → A4) first — A1 today. Then Phase B (platform). Then Phase C (auth). SMS/email unmocking (C1–C2) can ship before Google (C3–C6) if you want value sooner.

What I can and can't do
I can implement and verify Phases A, B2–B4, and all of C against mock providers locally.
I cannot create your Google/Semaphore/Resend/Railway accounts, keys, SHA-1, or DNS — I'll wire the adapters + write exact runbooks; you plug in secrets. Prod-against-real-providers is therefore testable only by you.
Accuracy caveats: A1–A4, A2's leak, and the Prisma-client finding are concrete code facts; B3–B5 (CI/Sentry/backups) are inferred from absence — confirm your Railway backup settings and CI state directly.<!--  -->


---

# Addendum — Self-Serve Registration & Per-Business Public Links

Goal: a business owner registers on the LineFree website, immediately gets a working dashboard **and** a single shareable public link they can paste into their Google Maps listing / Facebook page so customers can queue or reserve online.

## What already exists (verified in code)
- `POST /auth/business/signup` creates `Business` + primary `Branch` + `OWNER` staff in one transaction and returns a token pair — the owner is logged into the dashboard immediately. (`auth.service.ts` businessSignup)
- There is NO email-verification gate on login or the dashboard — **automatic access is already working**.
- Manual admin verification already exists: `AdminTokenGuard` (`x-admin-token` header vs `ADMIN_TOKEN`), `GET /admin/businesses/pending`, `POST /admin/businesses/:id/verify` → `BusinessService.setVerified`. (`business/admin.controller.ts`)
- Mock SMS (`MockOtpService`, fixed code `123456`, `devCode` in non-prod) is bound via `OtpService`. **This plan does not touch it** — it stays the dev/demo provider until Semaphore (Task C1).

## The real gaps
1. **No per-business public link.** Customers only reach a business via opaque per-queue QR tokens (`/q/[token]`) or the authenticated `/go` discovery list. No human-readable, shareable per-business link exists.
2. Discovery requires `Business.verified === true` (an **admin** flag) AND an `OWNER` with `emailVerified === true`.

## Confirmed decisions
- **`verified` stays a manual admin flag.** Email verification does NOT auto-promote a business into discovery. Owners are verified via the existing `admin/businesses` backoffice.
- **Slug is frozen.** Generated once at signup from the business name; renaming the business does NOT change the slug, so links already posted on Maps/Facebook never break.
- **The direct `/b/[slug]` link works immediately** (the moment the business exists), so owners can test and share right away. The business only appears in the `/go` + mobile **discovery search** after an admin sets `verified`.
- Customer auth on the public page stays phone+OTP (mock), reusing the existing `lf_customer_token` flow and existing join/reserve endpoints.

## Prisma change
```prisma
model Business {
  // ...existing...
  slug String @unique   // frozen URL-safe public handle, e.g. "juans-barbershop"
}
```
Migration `add_business_slug`; backfill existing/seed rows with slugs from their names.

## Task breakdown (each shippable + verified: API nest build/boot; web tsc --noEmit + next build)

### R1 — Business slug (schema + generation)
Add `slug` to `Business`; migration + regenerate client. Add `slugify(name)` + collision-safe allocator (`-2`, `-3`, …). Generate the slug inside the signup transaction; **never regenerate on update**. Backfill seed data. Verify: two same-named businesses get distinct slugs; renaming leaves slug unchanged.

### R2 — Public per-business endpoint
`GET /public/businesses/:slug` (unauthenticated, like `/public/queues/:token`) → resolve by slug, return the existing discovery card shape (name, logo, category, status, queues, resources, hours). 404 on unknown slug. Reuse `BrowseService` select. Verify: curl returns a business by slug with no auth, regardless of `verified`.

### R3 — Public business page `/b/[slug]`
New Next.js route mirroring `/go`'s BusinessDetail + join/reserve, standalone (no discovery list), driven by slug. Phone+OTP (reuse `useCustomer` + `lf_customer_token`) gates the join/reserve action like `/q/[token]`. Apply the same reveal + press-feedback polish already on `/go`. Verify: `/b/<slug>` renders; a logged-in customer can join a queue and request a reservation.

### R4 — Surface the link to the owner
In dashboard Business Profile, show the public link `${APP_URL}/b/<slug>` with Copy + Open, a "Share on your Google Maps listing or Facebook page" hint, and reuse the QR modal so owners can print a QR that points at `/b/<slug>`. Verify: link shows, copy works, QR encodes the slug URL.

### R5 — "Not yet discoverable" affordance (NO auto-promote)
While `Business.verified` is false, show a dashboard banner: "Your share link is live. You'll also appear in customer search once LineFree verifies your business." Expose `verified` (+ `emailVerified`) on `/auth/me` / the staff payload (currently absent). `verified` is flipped ONLY via the existing admin endpoint. Verify: banner reflects `verified`; after admin verify, business appears in `/go`.

### R6 — Verify + document
End-to-end on mock providers: register → dashboard loads → `/b/[slug]` works → admin verifies → business appears in `/go`. Document the owner "share your link" flow + the admin verify step in the runbook. Verify: all three apps build; full flow passes locally.

## Suggested order
R1 → R2 → R3 → R4 → R5 → R6. R1–R4 deliver the shareable link; R5 wires the (admin-gated) discovery messaging; all run on existing mock SMS.

---

# Roadmap — Subscription Plans (30-day free trial, then pay-to-continue)

NOT built in this plan; recorded so the schema added above doesn't need rework later.

## Intended model
- Every business starts on a **30-day free trial** automatically at signup.
- After the trial, the business must be on a **paid, active subscription** to keep using LineFree (staff dashboard + customer-facing queue/reserve). Otherwise the account enters a **read-only / locked** state until they pay.
- Billing is for the **LineFree SaaS subscription itself** (your revenue), distinct from the per-business payment gateways in prod.md's Payments roadmap (which are for the businesses' own customer charges).

## Forward-compatible schema sketch (add when building, not now)
```prisma
enum SubscriptionStatus { TRIALING ACTIVE PAST_DUE CANCELED }

model Business {
  // ...existing (incl. slug)...
  subscriptionStatus SubscriptionStatus @default(TRIALING)
  trialEndsAt        DateTime?   // set to now()+30d at signup
  // later: currentPeriodEnd, planId, external billing customer/subscription ids
}
```
At signup set `trialEndsAt = now() + 30 days`, `subscriptionStatus = TRIALING`. A scheduled job (or lazy check on login) flips `TRIALING`/`ACTIVE` → `PAST_DUE` when the period lapses.

## Enforcement (future)
- A `SubscriptionGuard` on the staff dashboard/API: `TRIALING` (within window) and `ACTIVE` → full access; expired/`PAST_DUE` → read-only + a "renew" screen.
- Customer-facing public pages (`/b/[slug]`, `/q/[token]`, `/go`) can optionally refuse new joins/reservations for a lapsed business (decide: hard-block vs grace period).
- Billing provider (e.g. Stripe or a local gateway) via idempotent server-side webhooks drives `subscriptionStatus`; never trust the client.

## Interaction with discovery + links
- Trial businesses can already use the dashboard and share their `/b/[slug]` link.
- Discovery (`verified`) and subscription (`subscriptionStatus`) are **independent gates**: admin-verified controls *appearing in search*; subscription controls *whether the account is usable at all*. Both must pass for a fully live, discoverable, paying business.


---

# SHIPPED — Self-Serve Registration & Per-Business Links (R1–R6)

Status: built and verified end-to-end against mock providers (OTP code `123456`, mock mail). Commits: R1 `5cc54c1`, R2 `1b9b7a0`, R3 `7d55019`, R4 `0128dcf`, R5 `0885aae`.

## What shipped
- **R1 — `Business.slug`** (`@unique`, frozen). Generated once at signup from the name, collision-safe (`-2`, `-3`, …), never regenerated on rename. Helper `apps/api/src/common/slug.ts` (`slugifyName`, `allocateUniqueSlug`). Migration `20261017000000_add_business_slug` (nullable add → SQL backfill → NOT NULL + unique). Seed backfilled.
- **R2 — `GET /public/businesses/:slug`** (unauthenticated, `PublicBusinessController`). Returns the discovery card shape (queues, resources, hours, computed status) regardless of `verified`. 404 on unknown slug.
- **R3 — `/b/[slug]` web page.** Standalone public landing: resolves by slug with no auth and renders immediately; **Join a queue** / **Reserve** actions are gated behind phone+OTP (reuses `useCustomer` + `lf_customer_token`), with the pre-login action replayed after verification. Apple-style polish (reveal, press feedback, springy sheets).
- **R4 — Share link in the dashboard.** `BusinessLinkCard` on Business Profile shows `${origin}/b/<slug>` with Copy / Open / Show-QR (printable). `slug` added to `GET /business/profile`.
- **R5 — Discovery status on the card.** The card shows whether the business is in customer search yet. `verified` added to `GET /business/profile` (fetched fresh, not from the JWT, so it updates the moment an admin verifies — no re-login).

## The two independent gates (by design)
- **Share link** (`/b/<slug>`): works the instant the business exists. Owners can post it on Google Maps / Facebook immediately.
- **In-app discovery** (`/go` + mobile search): requires BOTH
  1. `Business.verified === true` — **admin only**, via the existing backoffice (`POST /admin/businesses/:id/verify`, `x-admin-token`). Email verification does NOT auto-promote.
  2. an `OWNER` with `emailVerified === true`.

## Owner flow (happy path)
1. Register at `/signup` → dashboard loads immediately (already logged in).
2. Business Profile shows the public link + QR → owner shares it on Maps/Facebook. The link already works.
3. Owner verifies their email (mock link in dev logs / `devLink`).
4. LineFree admin verifies the business → it now also appears in in-app customer search.

## Admin verify step
- List pending: `GET /admin/businesses/pending` with header `x-admin-token: $ADMIN_TOKEN`.
- Verify: `POST /admin/businesses/:id/verify` body `{ "verified": true }`, same header.
- `ADMIN_TOKEN` is env-configured (dev: `dev-admin-token`).

## E2E verification (R6)
A scripted run against the live API confirmed all 15 checks: signup → slug + OWNER tokens; profile returns slug + `verified:false`; public slug resolves 200 (unverified) / unknown 404; customer OTP login; unverified business absent from discovery; admin verify sets `verified:true`; owner email verified; business then present in `/go` discovery. Test business + customer cleaned up afterward.

## Not done here (still open)
- Owner-customizable slug (today the 2nd same-named business gets `-2`).
- Everything in the Subscription Plans roadmap (30-day trial → pay-to-continue) above.
- Real SMS/email/Google/Railway from the main prod.md phases.
