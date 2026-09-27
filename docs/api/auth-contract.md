# Auth API Contract (frozen at B2)

Base URL (local): `http://localhost:3001`

All request/response bodies are JSON. Authenticated requests send the JWT as
`Authorization: Bearer <accessToken>`.

There are two account types, both authenticated by the same JWT scheme but with
different login flows and token payloads:

- **staff** — business owner/staff (web dashboard)
- **customer** — mobile app users

---

## Business staff login

`POST /auth/staff/login`

Request:
```json
{ "email": "owner@clinic.test", "password": "password123" }
```

Response `201`:
```json
{
  "accessToken": "<jwt>",
  "account": {
    "id": "cuid",
    "type": "staff",
    "name": "Dr. Elena Cruz",
    "role": "OWNER",          // OWNER | STAFF
    "businessId": "cuid",
    "email": "owner@clinic.test"
  }
}
```

Errors: `401` invalid email or password.

Seeded logins (password `password123`):
`owner@clinic.test`, `staff@clinic.test` (Sunrise Medical Clinic) ·
`owner@ace.test`, `staff@ace.test` (Ace Pickleball Courts).

---

## Customer OTP login (mocked)

Step 1 — request a code:

`POST /auth/customer/request-otp`
```json
{ "phone": "+639170000009" }
```
Response `201`: `{ "sent": true }`

Step 2 — verify (signup on first verify):

`POST /auth/customer/verify-otp`
```json
{ "phone": "+639170000009", "code": "123456", "name": "Optional Name" }
```
Response `201`:
```json
{
  "accessToken": "<jwt>",
  "account": {
    "id": "cuid",
    "type": "customer",
    "name": "Optional Name",
    "phone": "+639170000009"
  }
}
```

Errors: `401` invalid or expired code.

MVP note: OTP is MOCKED. Any phone accepts the fixed code `123456`
(configurable via `MOCK_OTP_CODE`). Phone format: 7–15 digits, optional leading `+`.

---

## Current account

`GET /auth/me` (requires Bearer token)

Returns the decoded JWT payload:
- staff: `{ "sub", "type": "staff", "businessId", "role", "email" }`
- customer: `{ "sub", "type": "customer", "phone" }`

Errors: `401` missing/invalid/expired token.

---

## Authorization model (for later endpoints)

- Any valid token: access with `JwtAuthGuard`.
- Staff-only routes: guarded by account type `staff`.
- Owner-only routes: guarded by role `OWNER`.
- A `customer` token is rejected (`403`) on staff/role-restricted routes.

Token lifetime: `JWT_EXPIRES_IN` (default `7d`).

---

# Queue & Ticket API (B3)

All routes require a Bearer token. Staff routes require a `staff` account and are
scoped to the caller's `businessId`; customer routes require a `customer` account
and act on the caller's own tickets.

Ticket status: `WAITING | CALLED | SERVING | DONE | CANCELLED`.
Position: `>= 1` while WAITING (1 = next); `0` otherwise.

## Staff

- `GET /queues` — list the business's queues with waiting counts.
- `GET /queues/:id` — queue detail + active tickets (waiting/called/serving) with customer info.
- `POST /queues/:id/call-next` — call the next waiting ticket. `400` if none waiting.
  Returns the ticket now `CALLED`.
- `POST /tickets/:id/serve` — mark a `CALLED` ticket as `SERVING`. `400` otherwise.
- `POST /tickets/:id/complete` — mark a `CALLED`/`SERVING` ticket `DONE`.

## Customer

- `POST /queue/join` — body `{ "queueId": "..." }`. Creates a WAITING ticket.
  Response includes `{ id, number, position, status }`. `400` if already holding an
  active ticket in that queue; `404` if queue missing/inactive.
- `GET /my/tickets` — the customer's active tickets with queue + business info.
- `POST /tickets/:id/cancel` — cancel own ticket (re-sequences the queue).
  `403` if not the owner; `400` if already closed.

Errors: `403` when an account type calls the wrong side's route.

---

# Reservation API (B4)

Time-slot booking against a business's bookable resources. All routes require a
Bearer token.

Times are handled as UTC wall-clock for the MVP: a slot's `startTime`/`endTime`
are ISO-8601 UTC instants derived from the resource's weekly `OpeningHours`
(minutes-from-midnight) and `slotMinutes`. Clients display them as-is.

Reservation status: `PENDING | BOOKED | CANCELLED | COMPLETED | DENIED`.

### Approval flow (added in redesign T4)

Customer bookings are created as **PENDING** and await staff approval. Staff
**accept** (→ `BOOKED`, customer gets a "Reservation confirmed" push) or
**deny** (→ `DENIED`, customer gets a "Reservation not accepted" push).
A `PENDING` request holds the slot exactly like a `BOOKED` one, so the slot is
unavailable to others until it's accepted, denied, or cancelled.

Staff may also create a reservation directly for a walk-in/phone customer; those
skip approval and are `BOOKED` immediately, with `customerId: null` and a
`guestName`.

## Readable by any authenticated account

- `GET /resources/:id` — resource detail incl. opening hours + business.
- `GET /resources/:id/slots?date=YYYY-MM-DD` — array of
  `{ startTime, endTime, available }`. A slot is unavailable if a `PENDING` or
  `BOOKED` reservation exists for it. Empty if closed that day.

## Staff

- `GET /resources` — the business's active resources (with opening hours).
- `GET /business/reservations` — the business's `PENDING` + `BOOKED`
  reservations (sorted by start), incl. resource + customer.
- `POST /business/reservations/:id/accept` — approve a pending reservation
  (→ `BOOKED`, notifies customer). `400` if not pending; `403` if not your
  business; `404` if missing.
- `POST /business/reservations/:id/deny` — reject a pending reservation
  (→ `DENIED`, notifies customer, frees the slot). Same error semantics.
- `POST /business/reservations` — staff create for a walk-in/phone customer.
  Body `{ "resourceId", "startTime": ISO, "customerName" }`. Creates a `BOOKED`
  reservation with no linked account. `400` invalid/taken slot; `403` resource
  not yours; `404` resource missing.

## Customer

- `POST /reservations` — body `{ "resourceId", "startTime": ISO }`. Creates a
  **PENDING** reservation (awaits staff approval). `400` if the time isn't a
  valid open/aligned slot or the slot is already held; `404` if resource missing.
- `GET /my/reservations` — the customer's active/completed reservations
  (excludes `CANCELLED` and `DENIED`), incl. resource + business.
- `POST /reservations/:id/cancel` — cancel own reservation while `PENDING` or
  `BOOKED` (frees the slot). `403` if not the owner; `400` if not active.

Double-booking is prevented by a unique constraint on `(resourceId, startTime)`;
concurrent bookings of the same slot result in exactly one success.

---

# Real-time WebSocket (B5)

Socket.IO server on the same host/port as the API (`http://localhost:3001`,
`ws://.../socket.io`). Connect with the JWT in the handshake auth:

```js
import { io } from 'socket.io-client';
const socket = io(API_URL, { auth: { token: accessToken } });
```

Unauthenticated or invalid-token sockets receive an `unauthorized` event and are
disconnected.

## Client -> server messages

- `subscribeQueue` `{ queueId }` — join the queue room. Acks `{ ok: true }` and
  immediately emits a `queueState` snapshot to the caller.
- `unsubscribeQueue` `{ queueId }` — leave the room. Acks `{ ok: true }`.

## Server -> client events

- `queueState` — emitted to a queue room whenever its tickets change
  (join / cancel / call-next / serve / complete), and once on subscribe:
  ```json
  {
    "queueId": "...",
    "waitingCount": 3,
    "tickets": [
      { "id", "number", "position", "status", "customerId" }
    ],
    "at": "ISO timestamp"
  }
  ```
  Tickets included are WAITING / CALLED / SERVING, ordered by status then position.
- `unauthorized` — sent before disconnect when the token is missing/invalid.

The dashboard subscribes to show live queue changes; the mobile app subscribes to
watch a customer's position update in real time.

---

# Push Notifications (B6, FCM)

Firebase Cloud Messaging is OPTIONAL. If `FCM_SERVICE_ACCOUNT_PATH` is unset the
service runs in a disabled/no-op mode: pushes are logged, not sent, and nothing
breaks. To enable, point that env var at a Firebase service-account JSON.

## Customer endpoint

- `POST /me/fcm-token` — body `{ "token": "<device fcm token>" }`. Stores the
  token on the customer (call on login / token refresh). Staff get `403`.

## Automatic triggers

- "You're next" — pushed to whoever becomes position 1 after the line advances
  (call-next or a cancel ahead of them).
- "Your turn" — pushed to a customer when their ticket is CALLED.
- "Reservation confirmed" — pushed to a customer when staff accepts a pending booking.
- "Reservation not accepted" — pushed to a customer when staff denies a pending booking.

Push failures (bad/expired token, disabled config) never fail the triggering
request.

---

# Analytics API (B7)

Staff-only, scoped to the caller's business. All under `/analytics`.

- `GET /analytics/live` — live operational counts:
  ```json
  {
    "waitingNow": 3,        // WAITING tickets
    "servingNow": 1,        // CALLED + SERVING
    "servedToday": 12,      // DONE today (UTC)
    "reservationsToday": 4  // BOOKED reservations starting today (UTC)
  }
  ```
- `GET /analytics/served-per-day?days=7` — DONE tickets per day, a continuous
  series (missing days filled with 0), oldest first:
  `[{ "date": "YYYY-MM-DD", "count": n }, ...]`. `days` clamped 1..90.
- `GET /analytics/peak-hours?days=7` — ticket volume by hour of day (UTC),
  always 24 buckets: `[{ "hour": 0..23, "count": n }, ...]`. `days` clamped 1..90.

A `customer` token gets `403`. Data is isolated per business.

---

# Browse API (for the mobile customer app)

Any authenticated account (used by customers to discover what to join/book).

- `GET /businesses` — all businesses with their active services, queues, and
  bookable resources:
  ```json
  [{
    "id", "name", "description", "address",
    "services":  [{ "id", "name" }],
    "queues":    [{ "id", "name" }],
    "resources": [{ "id", "name", "slotMinutes" }]
  }]
  ```
- `GET /businesses/:id` — same shape for a single business. `404` if missing.

Requires a Bearer token (`401` otherwise).

---

# Queue additions (dashboard redesign)

Ticket status adds `NO_SHOW`. Staff-only:

- `POST /tickets/:id/no-show` — a CALLED/SERVING ticket → `NO_SHOW`. `400` otherwise.
- `POST /queues/:id/add-walk-in` — body `{ "name"?, "phone"? }`. Staff adds a
  walk-in: with a phone it reuses/creates that customer; without, an anonymous
  walk-in customer is created. Returns the new WAITING ticket.

---

# Catalog API (dashboard redesign — Services Manager)

Staff-only CRUD for a business's services and bookable resources. All routes
under `/catalog`, scoped to the caller's business. A `customer` token gets
`403`. Deletes are **soft** (`active: false`) so historical tickets and
reservations keep referencing the row; list endpoints only return active rows.

New fields: `Service.durationMinutes` (default 15), `Service.price` (PHP pesos,
default 0); `Resource.capacity` (bookable count per slot, default 1),
`Resource.price` (per slot, default 0).

## Services

- `GET /catalog/services` — active services (name, description, durationMinutes,
  price), sorted by name.
- `POST /catalog/services` — body `{ name, description?, durationMinutes?, price? }`.
- `PATCH /catalog/services/:id` — partial update of the same fields. `403` if
  not your business; `404` if missing.
- `DELETE /catalog/services/:id` — soft delete. Same error semantics.

## Resources

- `GET /catalog/resources` — active resources incl. `openingHours` (sorted by
  day).
- `POST /catalog/resources` — body
  `{ name, description?, slotMinutes?, capacity?, price?, openingHours? }`.
  `openingHours` is an array of `{ dayOfWeek (0-6), openMinute, closeMinute }`;
  one row per day is kept and ranges with `closeMinute <= openMinute` are dropped.
- `PATCH /catalog/resources/:id` — partial update. If `openingHours` is present
  it **replaces** the resource's entire weekly schedule. `403`/`404` as above.
- `DELETE /catalog/resources/:id` — soft delete.

---

# Analytics summary (dashboard redesign — Daily Statistics)

Staff-only, business-scoped. `days` clamped 1..90 (default 7, inclusive of today).

- `GET /analytics/summary?days=7` — aggregate performance for the window:
  ```json
  {
    "days": 7,
    "servedCount": 12,        // DONE tickets
    "noShowCount": 2,         // NO_SHOW tickets
    "cancelledCount": 1,      // CANCELLED tickets
    "totalResolved": 15,      // served + noShow + cancelled
    "completionRate": 0.8,    // served / totalResolved (0 if none)
    "avgWaitMinutes": 6,      // avg (calledAt - createdAt) over served tickets
    "serviceBreakdown": [     // DONE tickets grouped by the queue's service
      { "serviceId": "cuid|null", "name": "Consultation", "count": 9 }
    ]
  }
  ```

The Daily Statistics page combines this with `GET /analytics/peak-hours` for the
Busiest Hours chart. All values are real; there are no fabricated deltas.

---

# Business Profile API (dashboard redesign — owner)

The `Business` model gains an optional `logoUrl` (a URL string; there is no file
upload infrastructure).

- `GET /business/profile` — staff (any role) read their business info:
  `{ id, name, description, address, phone, logoUrl }`.
- `PATCH /business/profile` — **OWNER only** (`403` for staff). Partial update of
  `{ name?, description?, address?, phone?, logoUrl? }`; omitted fields are left
  unchanged. Returns the updated profile.

Operating hours are edited per bookable resource through the existing
`PATCH /catalog/resources/:id` with an `openingHours` array (see Catalog API).
The Business Profile page uses that endpoint for its weekly hours editor.

---

# Complaints API (dashboard redesign)

Customers submit complaints/feedback against a business; owners review and
resolve them. New `Complaint` model with `ComplaintStatus` = `OPEN | RESOLVED`.

## Customer

- `POST /complaints` — body `{ businessId, subject, message }`. Creates an
  `OPEN` complaint linked to the customer. `400` if the business doesn't exist.
- `GET /my/complaints` — the customer's complaints (newest first), incl. the
  business name.

## Owner (`@Roles('OWNER')` — staff without the owner role get `403`)

- `GET /business/complaints` — all complaints for the owner's business
  (OPEN first, then newest), incl. the submitting customer.
- `POST /business/complaints/:id/resolve` — mark `RESOLVED` and stamp
  `resolvedAt`. `400` if already resolved; `403` if the complaint belongs to
  another business; `404` if missing.

If a customer account is deleted, its complaints are kept with `customerId` set
to null (shown as "Anonymous").

---

# Refinements (post-milestone)

**Ticket service** — a ticket can reference the `Service` it's for. `Ticket.serviceId`
is optional; `GET /queues/:id` includes `ticket.service { id, name }`.
- `POST /queue/join` — body now accepts optional `serviceId` (validated against
  the queue's business).
- `POST /queues/:id/add-walk-in` — body now accepts optional `serviceId`.

**Reservation notes** — `Reservation.notes` (optional free text).
- `POST /reservations` — body now accepts optional `notes`.
- `GET /business/reservations` includes `notes`.

**Staff cancel a reservation** — `POST /business/reservations/:id/cancel`
(staff): a `PENDING` or `BOOKED` reservation → `CANCELLED`, freeing the slot.
When a `BOOKED` one is cancelled, the customer is notified.

**Resource duration** — the resource's `slotMinutes` is the reservation
duration; per-resource `openingHours` are edited in the Reservations Manager
(via `PATCH /catalog/resources/:id`). A resource with no opening hours yields
no bookable slots.

**Business operating hours** — new `BusinessHours` model (weekly, per day).
- `GET /business/profile` includes `hours: [{ dayOfWeek, openMinute, closeMinute }]`.
- `PATCH /business/hours` — **OWNER only**. Body `{ hours: [...] }` replaces the
  whole weekly schedule (one row per day; ranges with `closeMinute <= openMinute`
  are dropped). Staff without the owner role get `403`.

---

# Complete a reservation + Activity log (post-milestone)

**Complete a reservation** — `POST /business/reservations/:id/complete`
(staff): a `BOOKED` reservation → `COMPLETED`. `400` if not confirmed; `403`
cross-business; `404` missing.

**Activity log** — an append-only audit trail per business (`ActivityLog`
model). Notable events are recorded automatically: reservation
accepted/denied/cancelled/completed and staff-created; walk-in added;
service/resource created/updated/deleted; complaint submitted/resolved.
- `GET /activity/logs?limit=100` — **OWNER only** (`403` for staff). Returns
  `[{ id, action, message, actor, createdAt }]`, newest first. `limit` clamped
  1..500. Shown in the owner-only Activity Log section of Daily Statistics.
