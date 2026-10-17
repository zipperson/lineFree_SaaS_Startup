# Railway: Web service + demo/prod environment split

This extends `deploy-railway.md` (which already covers the API + Postgres, now
live). It adds two things from `prod.md` Phase B:

- **B2** — host the Next.js web app on Railway (drop Vercel).
- **B1** — split everything into **demo** and **prod** environments, differing
  only by env vars + which branch/DB/secrets they point at.

The repo is prepared for this:

- `apps/web/railway.json` — Nixpacks build (`npm run build`) + start
  (`npm run start`) with a `/healthz` health check.
- `apps/web/src/app/healthz/route.ts` — liveness probe (`{ "status": "ok" }`).
- `apps/web/.env.example` — documents the two build-time vars:
  `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WEB_URL`.

> ⚠️ **`NEXT_PUBLIC_*` are build-time.** Next.js inlines them into the bundle
> during `npm run build`. On Railway they must be set **before** the build runs,
> and changing them needs a **rebuild/redeploy**, not just a restart. Set them
> on the web service's Variables, then trigger a deploy.

---

## Model: branches ↔ environments

```
main  → integration (local dev + CI; mock providers)
 ├─ demo → Railway "LineFree Demo" project   (Postgres + api + web)
 └─ prod → Railway "LineFree Prod" project    (Postgres + api + web)
```

- **Same source on every branch.** demo and prod differ ONLY by env vars and
  which Railway project/DB/secrets they point at. If a real code difference is
  ever unavoidable, gate it on a runtime flag — don't diverge the branches.
- **Flow:** feature → `main` → fast-forward merge into `demo`, then into `prod`.
  Railway auto-deploys each project from its branch.

```bash
# promote main into an environment branch (fast-forward, no divergence)
git checkout demo && git merge --ff-only main && git push origin demo
git checkout prod && git merge --ff-only main && git push origin prod
git checkout main
```

---

## One-time: add the WEB service (per environment)

Do this inside the SAME Railway project that holds that environment's API +
Postgres (one project per environment).

1. In the project: **New → GitHub Repo → this repo**.
2. **Settings → Root Directory = `apps/web`** (Railway builds the web app, not
   the repo root; it picks up `apps/web/railway.json`).
3. **Settings → Branch** = `demo` (in the demo project) or `prod` (in the prod
   project).
4. **Variables** (build-time — set BEFORE first deploy):
   - `NEXT_PUBLIC_API_URL` = that environment's API public URL
     (e.g. the demo API domain, or the prod API domain).
   - `NEXT_PUBLIC_WEB_URL` = this web service's own public URL (generate the
     domain first — step 6 — or set it, then redeploy once known).
5. Deploy. Railway runs `npm run build` then `npm run start` (binds `$PORT`).
6. **Settings → Networking → Generate Domain** → note the web URL.
7. If `NEXT_PUBLIC_WEB_URL` was a guess, set it to the real domain and
   **redeploy** (build-time var).

### Flip the API's CORS to the web domain
On that environment's **API** service, set `CORS_ORIGINS` to the web domain:

- demo: `CORS_ORIGINS="https://<demo-web>.up.railway.app"` (or `*` for an open demo)
- prod: `CORS_ORIGINS="https://<prod-web>.up.railway.app"` (locked; no `*`)

Also set the API's `APP_URL` to the web domain so emailed verify/reset links and
the share links point at the right origin.

---

## Env var matrix (per environment)

| Var | demo | prod |
| --- | --- | --- |
| API `NODE_ENV` | `development` (keeps `devCode`/`devLink` on) | `production` |
| API `DATABASE_URL` | demo Postgres ref | prod Postgres ref |
| API `JWT_SECRET` | any long random | strong, unique |
| API `ADMIN_TOKEN` | e.g. `demo-admin` | strong, unique |
| API `CORS_ORIGINS` | demo web URL (or `*`) | prod web URL only |
| API `APP_URL` | demo web URL | prod web URL |
| API OTP/mail/FCM | mock (blank keys) | real when provisioned (prod.md C1/C2) |
| web `NEXT_PUBLIC_API_URL` | demo API URL | prod API URL |
| web `NEXT_PUBLIC_WEB_URL` | demo web URL | prod web URL |

> Use a Railway **shared variable / env group** per project for the values that
> several services reference (e.g. the Postgres URL), so you set them once.

---

## Drop Vercel

Once the prod web service serves correctly on Railway:

1. Point your custom domain (if any) at the Railway web service.
2. Remove the Vercel project / disable its deploys.
3. The web `.gitignore` still lists `.vercel` (harmless); no action needed.

---

## Verify each environment

```bash
# web liveness
curl https://<web>.up.railway.app/healthz        # {"status":"ok","service":"web"}
# api liveness (from the existing API doc)
curl https://<api>.up.railway.app/health          # {"status":"ok","database":"up"}
```

Then in a browser at the web URL:
- Dashboard loads; staff login works; a `fetch` to the API has no CORS error.
- `/b/<slug>` renders a seeded business and a customer can join/reserve
  (phone+OTP; demo shows the dev code).

---

## Still account-side (you execute)

- Create the two Railway projects (demo, prod), each with Postgres + api + web.
- Set the variables above; generate domains; wire `CORS_ORIGINS`/`APP_URL`.
- Enable + test DB backups on the **prod** Postgres (prod.md Task B5).
- CI (prod.md Task B3) gates merges into `demo`/`prod` — see `.github/workflows`
  once added.
