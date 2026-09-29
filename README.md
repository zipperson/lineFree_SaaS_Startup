

# LineFree — In-Depth Rundown

## What it is

LineFree is a multi-tenant SaaS for small businesses in the Philippines to manage **walk-in queues** and **time-slot reservations**. It has three surfaces backed by one API:

- **API** — NestJS (TypeScript), Prisma 7 + PostgreSQL, Socket.IO for real-time. Deployed on Railway.
- **Web dashboard** — Next.js 16 (App Router), for business staff/owners. Deployed on Vercel.
- **Mobile app** — Flutter, for customers.

The core mental model is a tenancy tree: a `Business` owns everything under it (staff, services, queues, tickets, bookable resources, reservations, complaints, hours, activity logs). Every staff request is scoped to `businessId`, so businesses never see each other's data.

---

## The two account types

Authentication produces a JWT whose payload distinguishes account types, and guards enforce access from there.

**Staff** (dashboard) — email + password.
- `POST /auth/staff/login` → bcrypt-compares against `Staff.passwordHash`, returns a JWT with `{ sub, type: 'staff', businessId, role, email }`.
- `role` is `OWNER` or `STAFF`. Owners can do everything staff can, plus owner-only areas (Business Profile edits, Complaints, Activity Log).

**Customer** (mobile) — phone + OTP.
- `POST /auth/customer/ -otp` then `POST /auth/customer/verify-otp`. OTP is mocked in the MVP (any phone, code `123456`). First successful verify **upserts** the customer (signup = first login). JWT payload is `{ sub, type: 'customer', phone }`.

Both share `GET /auth/me` (returns the decoded token) behind `JwtAuthGuard`.

### How authorization is enforced

Two layers run on protected routes (`@UseGuards(JwtAuthGuard, RolesGuard)`):
1. **`JwtAuthGuard`** validates the token and attaches the payload to `req.user`.
2. **`RolesGuard`** reads decorator metadata:
   - `@StaffOnly()` / `@CustomerOnly()` → restrict by account *type*.
   - `@Roles('OWNER')` → restrict to owners (implies staff).
   - No metadata → open to any authenticated account.

Controllers then narrow the union type with `isStaff(user)` / `isCustomer(user)` so `user.businessId` / `user.sub` are type-safe, and pass `businessId` into every service call for tenant scoping.

---

## Data model (Prisma)

Key models and how they relate:

- **Business** → has many Staff, Service, Queue, Resource, Ticket, Reservation, Complaint, BusinessHours, ActivityLog.
- **Staff** — `email` (unique), `passwordHash`, `name`, `role`.
- **Customer** — `phone` (unique), `name?`, `fcmToken?`.
- **Service** — a queueable/bookable offering: `name`, `description?`, `durationMinutes`, `price`, `active` (soft-delete flag).
- **Queue** — a live line, optionally tied to a `Service`. Has many **Ticket**s.
- **Ticket** — `number` (human-facing, unique per queue), `position` (0 when not waiting; ≥1 while waiting, 1 = next), `status` (`WAITING | CALLED | SERVING | DONE | CANCELLED | NO_SHOW`), timestamps (`calledAt`, `servedAt`, `doneAt`), optional `serviceId`.
- **Resource** — a bookable thing (e.g. "Court 1"): `slotMinutes` (the reservation duration), `capacity`, `price`, `active`, plus weekly **OpeningHours** rows.
- **OpeningHours** — per-resource weekly schedule: `dayOfWeek` (0=Sun), `openMinute`, `closeMinute` (minutes-from-midnight). `@@unique([resourceId, dayOfWeek])`.
- **Reservation** — `startTime`/`endTime`, `status` (`PENDING | BOOKED | CANCELLED | COMPLETED | DENIED`), optional `customerId` (null for staff walk-in bookings) with `guestName`, optional `notes`. `@@unique([resourceId, startTime])` — the database-level double-booking guard.
- **BusinessHours** — business-wide weekly hours (separate from per-resource hours).
- **Complaint** — `subject`, `message`, `status` (`OPEN | RESOLVED`), `resolvedAt?`, optional `customerId`.
- **ActivityLog** — append-only audit trail: `action`, `message`, `actor?`, `createdAt`.

A recurring design choice: **soft deletes** (`active: false`) for services/resources so historical tickets/reservations keep referencing them; and **time is treated as UTC wall-clock** for slots to keep math timezone-stable for the MVP.

---

## Feature 1: Live Queues

**Customer side (mobile):**
- Browses businesses (`GET /businesses`), opens one, and joins a queue: `POST /queue/join { queueId, serviceId? }`. They can pick which service they're queueing for.
- Gets a ticket and watches their position update live over WebSocket.
- Can cancel: `POST /tickets/:id/cancel`.

**Staff side (dashboard — Live Queue Manager):**
- `GET /queues` (list with waiting counts), `GET /queues/:id` (full detail with customers + services).
- Actions: `POST /queues/:id/call-next` (calls the front of the line → `CALLED`), `POST /tickets/:id/serve` (`CALLED → SERVING`), `POST /tickets/:id/complete` (`→ DONE`), `POST /tickets/:id/no-show` (`CALLED/SERVING → NO_SHOW`).
- Staff can add a walk-in: `POST /queues/:id/add-walk-in { name?, phone?, serviceId? }`. With a phone it upserts a customer; without, it creates an anonymous walk-in customer, then reuses the join logic.

**The queue workflow internals** (`QueueService`):
- `joinQueue` runs in a **transaction**: validates the queue is active, prevents a customer holding two active tickets in the same queue, computes the next `number` (monotonic) and `position` (waiting count + 1), creates the ticket, then emits `QUEUE_UPDATED` *after commit*.
- Any operation that removes someone from the line (`callNext`, `cancel`, etc.) calls `recomputePositions` to renumber all `WAITING` tickets 1..N by creation order.
- Push notifications fire on domain events: "you're next" to whoever is now position 1, "it's your turn" to a called customer.

---

## Feature 2: Reservations (the PENDING approval flow)

This is the most involved workflow. Resources have opening hours and a slot length; the API computes available slots and enforces booking rules.

**Slot computation** (`getAvailableSlots`): for a resource + date, it looks up that day's opening hours, walks from `openMinute` to `closeMinute` in `slotMinutes` steps, and marks each slot unavailable if a `PENDING` or `BOOKED` reservation already holds that start time.

**Customer books** (`POST /reservations { resourceId, startTime, notes? }`):
- Validates the time is a real, slot-aligned, in-hours slot.
- Creates the reservation as **`PENDING`** (not auto-confirmed). A pending request *holds* the slot so nobody else can grab it.
- The `@@unique([resourceId, startTime])` constraint is the race guard — concurrent bookings of the same slot resolve to exactly one winner; the loser gets a clean "already booked" error.

**Staff approves/denies** (Live Reservation Manager):
- `POST /business/reservations/:id/accept` → `PENDING → BOOKED`, pushes "reservation confirmed" to the customer.
- `POST /business/reservations/:id/deny` → `PENDING → DENIED`, pushes "not accepted", frees the slot.
- `POST /business/reservations/:id/cancel` → `PENDING/BOOKED → CANCELLED` (staff cancelling a confirmed booking notifies the customer).
- `POST /business/reservations/:id/complete` → `BOOKED → COMPLETED`.
- `POST /business/reservations { resourceId, startTime, customerName }` → staff walk-in/phone booking, created directly as `BOOKED` with `customerId: null` + `guestName`.

Customers see their own via `GET /my/reservations` (excludes cancelled/denied) and can cancel while `PENDING` or `BOOKED`. The confirmation push deliberately fires on **accept**, not on create, matching the approval semantics.

---

## Feature 3: Catalog (Services + Resources CRUD)

Staff-only, business-scoped, under `/catalog`:
- Services: `GET/POST /catalog/services`, `PATCH/DELETE /catalog/services/:id`.
- Resources: `GET/POST /catalog/resources`, `PATCH/DELETE /catalog/resources/:id`.

Notable behavior: deletes are **soft** (`active: false`); resource updates that include `openingHours` **replace the entire weekly schedule** atomically (deleteMany + createMany in a transaction, keeping one row per day and dropping invalid ranges). Ownership is asserted on every mutation (404 if missing, 403 if it belongs to another business). Nested `openingHours` uses `@ValidateNested` + `@Type` so the global `ValidationPipe` (`whitelist: true`) doesn't strip it.

---

## Feature 4: Business Profile & hours (owner)

- `GET /business/profile` (any staff) → `{ id, name, description, address, phone, logoUrl, hours }`.
- `PATCH /business/profile` (**owner only**) → partial update; omitted fields stay unchanged.
- `PATCH /business/hours` (**owner only**) → replaces the business-wide weekly hours.

There are two distinct notions of hours: **business hours** (shown to customers, edited in Business Profile) vs **per-resource opening hours** (which gate bookability, edited in the Reservations Manager).

---

## Feature 5: Complaints

- Customer: `POST /complaints { businessId, subject, message }` (→ `OPEN`), `GET /my/complaints`.
- Owner: `GET /business/complaints` (open first, then newest), `POST /business/complaints/:id/resolve` (→ `RESOLVED` + `resolvedAt`).

If a customer account is later removed, the complaint is kept with `customerId` nulled (shown as "Anonymous").

---

## Feature 6: Analytics & Activity Log

**Analytics** (staff-only, `/analytics`, business-scoped):
- `GET /analytics/live` — waiting now, serving now, served today, reservations today.
- `GET /analytics/served-per-day?days=N` — continuous DONE-per-day series.
- `GET /analytics/peak-hours?days=N` — 24-hour histogram of ticket volume.
- `GET /analytics/summary?days=N` — served/no-show/cancelled counts, completion rate, avg wait (`calledAt − createdAt` over served tickets), and per-service breakdown. All computed from real rows, no fabricated numbers.

**Activity Log** (**owner only**, `GET /activity/logs?limit=N`): an append-only audit trail. A global `ActivityService.record(businessId, action, message, actor)` is injected into the reservation, catalog, queue, and complaint services and fired on notable events (reservation accept/deny/cancel/complete/create, walk-in added, service/resource create/update/delete, complaint submit/resolve). It's fire-and-forget — a logging failure is caught and never breaks the triggering action.

---

## Real-time & the "reflects without refresh" model

Two mechanisms keep the dashboard current:

1. **WebSocket (queues)** — `QueueGateway` authenticates the socket via JWT on connect, lets clients `subscribeQueue`/`unsubscribeQueue` to a room per queue, sends an immediate snapshot on subscribe, and broadcasts a fresh `queueState` whenever `QUEUE_UPDATED` fires (via NestJS's event emitter, decoupled from the service). The dashboard re-fetches the rich detail on each socket tick.

2. **Polling fallback (`usePoll`)** — reservations, complaints, and the queue list poll every 5–8s. The hook pauses while the tab is hidden and refreshes immediately on return, so mobile-driven changes (a booking, a complaint) surface without a manual refresh even where there's no socket. This was added because reservations/complaints had no live path.

---

## End-to-end request lifecycle (putting it together)

A representative flow — a customer books, staff confirms:

1. Mobile → `POST /auth/customer/verify-otp` → JWT stored locally.
2. Mobile → `GET /businesses` → picks a resource → `GET /resources/:id/slots?date=…`.
3. Mobile → `POST /reservations { resourceId, startTime, notes }` → `JwtAuthGuard` + `RolesGuard(@CustomerOnly)` pass → `ReservationService.createReservation` validates the slot, creates it `PENDING` (unique constraint guards the race).
4. Dashboard's Live Reservation Manager (polling) picks it up within ~5s and shows it under Incoming Requests.
5. Staff → `POST /business/reservations/:id/accept` → status `BOOKED`, `ActivityService.record('RESERVATION_ACCEPTED', …)`, push "confirmed" to the customer.
6. Owner can later see the event in Daily Statistics → Activity Log, and it counts toward `/analytics/summary`.

---

## Cross-cutting conventions

- **Global validation**: `ValidationPipe({ whitelist: true, transform: true })` strips unknown fields and coerces types; DTOs use `class-validator`.
- **CORS**: any localhost origin is always allowed (so Flutter web on a random port works in dev), plus configured origins.
- **Tenant isolation** is enforced in services, not just guards — every query filters by `businessId`, and mutations assert ownership before acting.
- **Prisma 7** generates a Rust-free client into the source tree (`src/generated/prisma`); migrations are kept additive so Railway deploys apply them safely without data loss.

If you'd like, I can go a level deeper on any one area — e.g. the exact position-recompute algorithm, the slot-availability edge cases, or how the WebSocket auth handshake works — or produce a written architecture doc/diagram you can keep in the repo.