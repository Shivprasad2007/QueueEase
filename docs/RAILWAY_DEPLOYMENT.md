# QueueEase - Railway Deployment Guide

This guide describes a safe single-instance Railway deployment of QueueEase.
Railway runs the existing Docker image (Express API + Socket.IO + built React SPA)
and a Railway MySQL database in the same project.

> Never commit `server/.env`, `server/.env.test`, `certs/`, or any real secret.
> Only `.env.example` templates belong in source control. Do not copy local
> development certificates or keys into Railway.

---

## 1. Architecture and deployment shape

- **One web service** runs the root `Dockerfile`.
  - Build stage: `npm ci` (root workspaces `server` and `client`) and `npm run build` (builds `client/dist`).
  - Runtime stage: `npm ci --omit=dev`, then `sh server/scripts/docker-entrypoint.sh` -> `node server/src/server.js`.
  - Express serves the built SPA from `client/dist` when `NODE_ENV=production`, with SPA fallback for non-API/non-socket routes.
  - Client API and Socket.IO URLs stay same-origin (relative `/api` and default socket origin). Do not set `VITE_API_URL` or `VITE_SOCKET_URL` for this deployment.
- **One Railway MySQL service** (MySQL 8.x).
- **Replicas: exactly 1.** Socket.IO rooms, connection-state recovery and QR/global rate-limit stores are in-process; there is no Redis adapter or shared rate-limit store. Do not enable horizontal scaling, autoscaling or serverless sleep.
- **HTTPS** is provided by Railway's public domain. Do not upload local TLS certificates or set `QUEUEEASE_HTTPS*`.
- The app sets `trust proxy` to `1` (one Railway proxy hop) and defaults refresh cookies to `Secure` in production.

---

## 2. Repository hygiene before deploying

Railway deploys from a Git commit or an uploaded working tree. Before deploying:

- Commit the intended source changes and `package-lock.json`. `npm ci` in the Docker build requires the lockfile to stay in sync with all workspace manifests.
- Confirm none of these are included: `server/.env`, `server/.env.test`, `.env.*` (other than `.env.example`), `certs/`, private keys, `.kilo/`, local logs, test results, `e2e/results/.last-run.json`.
- `.gitignore` and `.dockerignore` exclude these paths. Do not bypass them with `git add -f` or a local build context that re-includes certificates/keys.
- `e2e/results/.last-run.json` is currently tracked in Git history even though it is now ignored; untrack it with `git rm --cached e2e/results/.last-run.json` before the release commit if it should stop being versioned.

---

## 3. Railway service settings

| Setting | Value |
|---|---|
| Builder | Dockerfile |
| Dockerfile path | `Dockerfile` |
| Root directory | repository root (`/`) |
| Build command | none (Dockerfile runs `npm ci` and `npm run build`) |
| Start command | none (Dockerfile runs `sh server/scripts/docker-entrypoint.sh`) |
| Replicas | `1` |
| Public networking target port | the effective `PORT` (set `PORT=4000` explicitly and target `4000`, or use Railway's injected `PORT` and target that value) |
| Healthcheck path | `/api/health` |
| Healthcheck timeout | default is fine; startup depends on MySQL availability |
| Restart policy | `ON_FAILURE` |
| Pre-deploy command (recommended) | `node server/scripts/migrate.js` |

The pre-deploy command runs in the built runtime image before traffic is switched. It only applies pending migrations (`server/scripts/migrate.js`) and does not seed or reset data. If you prefer not to use a pre-deploy command, run the migration once from a Railway shell/one-off command before starting the app. Ensure the app service has the database variables available to that command.

There is no `railway.json`/`railway.toml` in the repository yet; configure the settings above in the Railway dashboard or add reviewed config-as-code separately.

---

## 4. Environment variables

Set these on the **web service**. Names only are listed here; never paste real secrets into documentation or chat.

### Required

| Variable | Notes |
|---|---|
| `NODE_ENV` | `production` |
| `CLIENT_ORIGIN` | Exact public HTTPS origin, e.g. `https://<your-service>.up.railway.app`. No trailing slash, no wildcard, no localhost/LAN IP. If you attach a custom domain, list all exact origins comma-separated. |
| `DB_HOST` | Reference the Railway MySQL private host, e.g. `${{MySQL.MYSQLHOST}}` (replace `MySQL` with your actual service name; use Railway's variable reference picker). |
| `DB_PORT` | Reference the MySQL port, e.g. `${{MySQL.MYSQLPORT}}` (default `3306`). |
| `DB_NAME` | Reference the MySQL database, e.g. `${{MySQL.MYSQLDATABASE}}`. Must match `^[A-Za-z0-9_]+$`. |
| `DB_USER` | Reference the MySQL user, e.g. `${{MySQL.MYSQLUSER}}`. |
| `DB_PASSWORD` | Reference the MySQL password, e.g. `${{MySQL.MYSQLPASSWORD}}`. |
| `JWT_SECRET` | Random secret of at least 32 characters (for example 48 random bytes as hex). Unique to this deployment. |
| `QR_SECRET` | Independent random secret of at least 32 characters; must differ from `JWT_SECRET`. |

Startup validation in `server/src/config/env.js` rejects missing or malformed required values.

### Recommended / optional

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `4000` | App listens on this value. Keep Railway target port aligned. |
| `QR_TOKEN_TTL_SECONDS` | `300` | 30-86400. |
| `QR_RATE_LIMIT_WINDOW_MS` | `900000` | 15 minutes. |
| `QR_RATE_LIMIT_MAX` | `60` | Per authenticated account per window. |
| `ACCESS_TOKEN_TTL` | `15m` | Short-lived access JWT. |
| `REFRESH_TOKEN_TTL_DAYS` | `30` | Refresh session lifetime. |
| `BCRYPT_ROUNDS` | `10` | 4-15. |
| `BUSINESS_TIMEZONE_OFFSET` | `+05:30` | Fixed offset; applied to every MySQL connection. |
| `COOKIE_SECURE` | `true` in production | Do not set to `false` on Railway HTTPS. |
| `RUN_DB_SETUP` | `false` | Optional startup migration/seed gate; see below. |
| `SEED_PROFILE` | `none` when startup setup is enabled | `none` = migrations only; `minimal` = settings-only seed; `demo` requires explicit opt-in and must not be used on Railway. |
| `ALLOW_DEMO_SEED` | `false` | Explicit local/demo opt-in only; leave unset/false in production. |

The app does **not** parse `DATABASE_URL`/`MYSQL_URL` and has no `DB_SSL` variable. Use Railway's private/internal MySQL hostname and port. Do not put local development values (`localhost`, `10.x.x.x`, local ports) into Railway variables.

### Do not set

- `QUEUEEASE_HTTPS`, `QUEUEEASE_HTTPS_KEY`, `QUEUEEASE_HTTPS_CERT` (local Vite HTTPS only)
- `VITE_API_URL`, `VITE_SOCKET_URL` (frontend defaults are same-origin and correct)
- `COOKIE_SECURE=false`
- Wildcard or localhost values in `CLIENT_ORIGIN`
- `ADMIN_PASSWORD` permanently (use it only for the one-off admin bootstrap command)

---

## 5. First-time database setup

The repository never automatically resets an existing database. `server/scripts/setup-db.js` refuses `--reset` and refuses the demo seed when `NODE_ENV=production` unless `ALLOW_DEMO_SEED=true` is explicitly set.

Recommended first-deploy sequence:

1. Provision Railway MySQL and map the `DB_*` variables above. Use the private host; the app does not configure MySQL TLS.
2. Apply pending migrations using the pre-deploy command `node server/scripts/migrate.js`, or via a one-off command/shell:
   ```bash
   node server/scripts/migrate.js
   ```
3. Optionally apply the settings-only seed (no users/services/counters are created and existing settings values are preserved):
   ```bash
   node server/scripts/setup-db.js --minimal
   ```
   This requires the database user to be able to create the database if missing; if the Railway database already exists with an application user limited to it, verify the command has enough privileges or insert the settings through the app/admin flow.
4. Bootstrap the first administrator as a one-off command (not a permanent service variable):
   ```bash
   ADMIN_EMAIL=owner@example.com ADMIN_PASSWORD='<at-least-12-characters>' ADMIN_PHONE='+910000000000' npm run db:create-admin
   ```
   Use a real strong password; never reuse demo credentials. Remove `ADMIN_PASSWORD` from any temporary shell history/state afterwards.
5. Start/redeploy the web service and verify `GET /api/health` returns HTTP 200.

### Startup setup options

`server/scripts/docker-entrypoint.sh`:

- `RUN_DB_SETUP=false` (default): starts the app without touching schema/data.
- `RUN_DB_SETUP=true`, `SEED_PROFILE` unset/`none`/`migrate-only`: runs `node server/scripts/migrate.js` only.
- `RUN_DB_SETUP=true`, `SEED_PROFILE=minimal`: runs `node server/scripts/setup-db.js --minimal` (settings-only seed, no demo users, no reset).
- `RUN_DB_SETUP=true`, `SEED_PROFILE=demo`: refused unless `ALLOW_DEMO_SEED=true`; do not use on Railway.

Never use `npm run db:reset` or `setup-db.js --reset` on Railway. `--reset` is disabled under `NODE_ENV=production`.

---

## 6. Health checks, CORS, Socket.IO and cookies

- `GET /api/health` and `GET /api/ready` both execute `SELECT 1` against MySQL and return HTTP 200 when connected, HTTP 503 when the database is unavailable. Because the check is only `SELECT 1`, it can be green on an empty/unmigrated schema; verify migrations separately.
- Express CORS and Socket.IO both read the exact comma-separated allow-list from `CLIENT_ORIGIN` and use `credentials: true`. `CLIENT_ORIGIN` must include the exact HTTPS origin users open in the browser (including custom domain if used).
- Browser requests from the Railway-served SPA are same-origin; the client uses `/api` and default Socket.IO origin. WebSocket upgrades are supported by Railway; keep the service single-instance.
- In production the refresh cookie is `HttpOnly`, `SameSite=Lax`, `Secure`, path `/api/auth`. This assumes the frontend and API share the same origin; do not split them across two hostnames.
- QR scanning and PWA service-worker registration require a secure context; Railway HTTPS satisfies this.

---

## 7. Post-deploy verification

1. `GET https://<domain>/api/health` and `/api/ready` return success with `database: "connected"`.
2. The SPA loads at `/` and deep links fall back to `index.html`.
3. Sign in with the newly created admin account and confirm no demo accounts exist.
4. Check browser cookies: `qe_refresh` is `Secure`, `HttpOnly`, `SameSite=Lax`, path `/api/auth`.
5. Confirm Socket.IO connects over WSS and the live queue display updates.
6. Open `/queue-display` in an incognito window and confirm PII-free live data.
7. Test QR generation and staff scan over HTTPS (camera access requires user permission).
8. Confirm `CLIENT_ORIGIN` does not accept an untrusted origin and that logs do not contain secrets.
