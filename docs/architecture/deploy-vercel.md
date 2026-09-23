# Deploying the Dashboard to Vercel

The Next.js dashboard (`apps/web`) deploys to Vercel and talks to the API on
Railway (`https://linefreesaasstartup-production.up.railway.app`).

The repo is ready: the app builds cleanly (`next build`), reads its API base URL
from `NEXT_PUBLIC_API_URL`, and stores no secrets in git.

## Steps (Vercel dashboard)

1. Go to https://vercel.com and sign in with GitHub.
2. **Add New… → Project**, import `zipperson/lineFree_SaaS_Startup`.
3. **Root Directory**: set to `apps/web` (click Edit next to Root Directory and
   pick the folder). Vercel auto-detects Next.js — leave build/output defaults.
4. **Environment Variables**: add
   - `NEXT_PUBLIC_API_URL` = `https://linefreesaasstartup-production.up.railway.app`
5. **Deploy**. Wait for the build to finish; Vercel gives a URL like
   `https://line-free-xxxx.vercel.app`.

## After the first deploy: tighten CORS

The API currently allows all origins (`CORS_ORIGINS=*`) for convenience. Once you
have the Vercel URL, lock it down:

1. In Railway → API service → Variables, set
   `CORS_ORIGINS=https://<your-vercel-app>.vercel.app`
   (comma-separate if you also keep `http://localhost:3000` for local dev).
2. Redeploy the API (or it redeploys on variable change).

The dashboard uses WebSockets (WSS) to the Railway API for live queues; those are
not subject to the browser CORS allow-list the same way, but keeping
`CORS_ORIGINS` correct is good practice for the REST calls.

## Verify

1. Open the Vercel URL → you should be redirected to `/login`.
2. Log in with `owner@clinic.test` / `password123`.
3. Go to **Queues** — the live indicator should show "● live" (WSS connected).
4. Go to **Reservations** — count cards + charts + bookings load from the API.

## Notes

- Local dev still points at `http://localhost:3001` via `apps/web/.env.local`
  (gitignored). Vercel uses the `NEXT_PUBLIC_API_URL` you set in its dashboard.
- Redeploys happen automatically on push to `main`.

---

## Live deployment (current)

- Dashboard URL: `https://line-free-saa-s-startup.vercel.app`
- Vercel project: root directory `apps/web`, env var
  `NEXT_PUBLIC_API_URL=https://linefreesaasstartup-production.up.railway.app`
  (plain/public variable, NOT a secret — NEXT_PUBLIC_ vars are inlined at build).
- Verified: login works (owner@clinic.test / password123) against the Railway API.
- CORS tightened on Railway: `CORS_ORIGINS=https://line-free-saa-s-startup.vercel.app,http://localhost:3000`.
  Confirmed the Vercel origin is allowed and other origins are rejected.
- Auto-redeploys on push to `main`.
- Gotcha fixed: a trailing slash in NEXT_PUBLIC_API_URL caused `//auth/staff/login`
  (Cannot POST). The API client now strips trailing slashes defensively; also keep
  the env value without a trailing slash.
