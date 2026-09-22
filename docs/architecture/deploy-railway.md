# Deploying the API + PostgreSQL to Railway

The NestJS API and its PostgreSQL database run on Railway (a container host that
keeps WebSocket connections alive and gives a public HTTPS/WSS URL). The Next.js
dashboard deploys separately to Vercel and points at the Railway API URL.

This guide is written so you can do the account-specific, interactive steps
yourself. The repo is already prepared:

- `apps/api/railway.json` — build (`npm run build`; Nixpacks handles the install)
  and start (`npm run start:prod`) commands + `/health` health check.
- `package.json` scripts: `build` runs `prisma generate && nest build`;
  `prestart:prod` runs `prisma migrate deploy` before the server starts;
  `release` runs migrate + seed.
- `main.ts` binds to `0.0.0.0` and reads `PORT` from the environment (Railway
  injects it). CORS is driven by `CORS_ORIGINS` (supports `*` for the demo).
- `prisma` and `tsx` are runtime dependencies so migrations/seed run in the
  deployed container.

## Option A — Railway dashboard (no CLI, easiest)

1. Go to https://railway.app and sign in (GitHub login is simplest). Push this
   repo to GitHub first if you haven't.
2. **New Project -> Deploy from GitHub repo**, pick this repository.
3. In the created service: **Settings -> Root Directory = `apps/api`** so
   Railway builds the API, not the repo root.
4. **New -> Database -> Add PostgreSQL** in the same project. Railway creates a
   `DATABASE_URL` and exposes it as a reference variable.
5. In the API service **Variables**, add:
   - `DATABASE_URL` = reference the Postgres service's `DATABASE_URL`
     (use Railway's variable reference, e.g. `${{Postgres.DATABASE_URL}}`).
   - `JWT_SECRET` = a long random string.
   - `JWT_EXPIRES_IN` = `7d`
   - `MOCK_OTP_CODE` = `123456`
   - `CORS_ORIGINS` = your Vercel URL once known (use `*` temporarily for the demo).
   - Leave `FCM_SERVICE_ACCOUNT_PATH` unset (push stays in no-op mode).
   - Do NOT set `PORT` — Railway provides it.
6. Deploy. The build runs migrations automatically via `prestart:prod`.
7. **Seed once**: the seed is safe — it SKIPS if the database already has
   businesses (force a clean re-seed with `SEED_RESET=1`). Preferred: Railway CLI
   from `apps/api`: `railway run npm run db:seed`.

   If you instead seed by temporarily setting the **start command** to
   `npm run release`: this runs migrate + seed and then EXITS (it does not start
   the web server), so the app will return 502 until you change the start command
   BACK to `npm run start:prod` and redeploy. `npm run start:prod` is the only
   valid long-running start command.
8. **Settings -> Networking -> Generate Domain** to get a public URL, e.g.
   `https://linefree-api-production.up.railway.app`.

## Option B — Railway CLI

```bash
npm i -g @railway/cli
railway login            # opens the browser to authenticate
cd apps/api
railway init             # create/link a project
railway add --database postgres
# set variables (or do it in the dashboard):
railway variables set JWT_SECRET=... JWT_EXPIRES_IN=7d MOCK_OTP_CODE=123456 CORS_ORIGINS=*
railway up               # build + deploy from apps/api
railway run npm run db:seed   # seed against the deployed DB
railway domain           # generate a public URL
```

## Verify the deployment

```bash
curl https://<your-app>.up.railway.app/health
# -> {"status":"ok","database":"up",...}
```

- REST + CORS: from a browser at your Vercel origin, a `fetch` to the API should
  succeed (no CORS error).
- WebSockets: connect a socket.io client to the public URL over WSS with a JWT in
  `auth.token`; `subscribeQueue` should return `{ ok: true }` and a `queueState`
  snapshot.

## Notes

- The generated Prisma client (`src/generated/prisma`) is committed and also
  regenerated at build, so it works on Linux containers even though it was first
  generated on Windows.
- If you later enable FCM, upload the service-account JSON to the container and
  point `FCM_SERVICE_ACCOUNT_PATH` at it (or adapt the service to read the JSON
  from an env var).

---

## Live deployment (current)

- Public API URL: `https://linefreesaasstartup-production.up.railway.app`
- Health: `GET /health` -> `{"status":"ok","database":"up"}`
- Verified live: staff login, seeded queues/courts, customer OTP login, and
  WebSocket (WSS) connect + `subscribeQueue`.
- Start command: `npm run start:prod` (runs `prisma migrate deploy` via
  `prestart:prod`, then boots). Seeded once via `npm run release`, then reverted.
- Dashboard (Vercel, D4) should set its API base URL to the URL above, and the
  API's `CORS_ORIGINS` should be updated from `*` to the Vercel origin later.
