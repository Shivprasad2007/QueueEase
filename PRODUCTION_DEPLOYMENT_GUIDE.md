# QueueEase - Production Deployment Preparation Guide

QueueEase is a Node.js/Express API with Socket.IO and a Vite/React SPA, backed by
MySQL 8.x. This guide summarizes the verified deployment requirements and the
safety rules for hosted environments. For Railway-specific settings see
[`docs/RAILWAY_DEPLOYMENT.md`](docs/RAILWAY_DEPLOYMENT.md).

## 1. Frontend deployment requirements

- Build artifact: `client/dist/` produced by `npm run build` (Vite 6).
- The Express backend serves `client/dist/` when `NODE_ENV=production`, with an
  SPA fallback to `index.html` for non-API/non-socket routes.
- A separate frontend service is not required; serving SPA and API from one
  origin keeps cookies, CORS and Socket.IO same-origin.
- The production build includes the PWA manifest, icons and `sw.js`. The
  service worker registers only in production builds and never caches API,
  Socket.IO, JSON or authenticated responses.
- Production environment variables such as `VITE_API_URL` and `VITE_SOCKET_URL`
  are not required because the client defaults to relative `/api` and
  same-origin Socket.IO.

## 2. Backend deployment requirements

- Node.js >= 22.12 (root `package.json` `engines`; Docker image uses Node 24).
- Entry point: `server/src/server.js` (`node src/server.js`).
- Creates the Express app (`server/src/app.js`), attaches Socket.IO
  (`server/src/socket/index.js`) and listens on `env.PORT`.
- MySQL 8.x connection pool via `server/src/config/db.js` (`mysql2/promise`);
  each pooled connection sets `time_zone` to `BUSINESS_TIMEZONE_OFFSET`.
- Graceful shutdown on `SIGINT`/`SIGTERM` closes Socket.IO and the pool.
- `server/src/server.js` binds to the platform-provided port (`PORT`).

### Build and start

```bash
npm ci
npm run build
NODE_ENV=production npm start
```

`npm start` delegates to the existing server workspace script
(`node src/server.js`). The Dockerfile builds the client in a build stage and
starts the server with `sh server/scripts/docker-entrypoint.sh`.

## 3. Production environment variables

Validated at startup by Zod in `server/src/config/env.js`. Names only are listed
here; never commit real secret values.

| Variable | Required | Purpose |
|---|---|---|
| `NODE_ENV` | yes | `production` on a hosted deployment |
| `PORT` | no (default `4000`) | HTTP listen port; align platform target port |
| `CLIENT_ORIGIN` | yes for production | Exact CORS/Socket.IO/CSRF origin allow-list, comma-separated; no wildcard |
| `DB_HOST` | yes | MySQL host (use private/internal host on Railway) |
| `DB_PORT` | no (default `3306`) | MySQL port |
| `DB_NAME` | yes | Application database name (`^[A-Za-z0-9_]+$`) |
| `DB_USER` | yes | Application database user |
| `DB_PASSWORD` | yes | Application database password (empty only in local root-only setup) |
| `DB_ADMIN_USER` | setup only | Defaults to `DB_USER`; needed only when creating/granting the app user |
| `DB_ADMIN_PASSWORD` | setup only | Defaults to `DB_PASSWORD`; needed only for that setup step |
| `JWT_SECRET` | yes | Access-token signing secret, at least 32 characters |
| `QR_SECRET` | yes | Dedicated QR signing secret, at least 32 characters and different from `JWT_SECRET` |
| `QR_TOKEN_TTL_SECONDS` | no (default `300`) | QR token lifetime; 30-86400 |
| `QR_RATE_LIMIT_WINDOW_MS` | no (default `900000`) | QR rate-limit window |
| `QR_RATE_LIMIT_MAX` | no (default `60`) | QR rate-limit maximum per account/window |
| `JWT_EXPIRES_IN` | no | Deprecated alias kept for compatibility; prefer `ACCESS_TOKEN_TTL` |
| `ACCESS_TOKEN_TTL` | no (default `15m`) | Short-lived access token lifetime |
| `REFRESH_TOKEN_TTL_DAYS` | no (default `30`) | Refresh session lifetime |
| `COOKIE_SECURE` | no (defaults to `true` in production) | Secure flag on refresh cookie; do not set `false` on HTTPS |
| `BCRYPT_ROUNDS` | no (default `10`) | bcrypt cost factor, 4-15 |
| `BUSINESS_TIMEZONE_OFFSET` | no (default `+05:30`) | Fixed MySQL session timezone offset |

Container startup-only variables: `RUN_DB_SETUP` (default `false`),
`SEED_PROFILE` (`none`/`minimal`/`demo`), and `ALLOW_DEMO_SEED` (default
unset/false; explicit demo-only opt-in, never on production).

`server/.env`, `.env.*` and `server/.env.test` must never be committed; only
`.env.example` templates belong in source control.

## 4. Production database requirements and migrations

- Database engine: MySQL 8.x, InnoDB, utf8mb4. The application configuration
  uses individual `DB_*` variables; it does not parse `DATABASE_URL` and has no
  `DB_SSL` toggle. On Railway use the private/internal MySQL host and port.
- Schema migrations: `server/db/migrations/0001_baseline.sql` through
  `0004_token_feedback.sql` create 12 tables: `users`, `refresh_tokens`,
  `services`, `queues`, `counters`, `counter_staff`, `tokens`, `token_scans`,
  `token_history`, `notifications`, `token_feedback` and `system_settings`,
  plus the `schema_migrations` table maintained by the runner.
- Migration tooling: `server/src/db/migrations.js` is the runner;
  `server/scripts/migrate.js` exposes `db:migrate` and `db:migrate:status`.
  `schema.sql` is a reference snapshot, not the migration source of truth.
- Seed profiles:
  - `server/db/seed.sql` (demo): public demo users/services/counters/settings.
    Academic/local demonstration only; never deploy demo accounts to production.
  - `server/db/seed.minimal.sql` (minimal): settings-only, no users/services.
- Production safety guards in `server/scripts/setup-db.js`:
  - `--reset` is refused when `NODE_ENV=production` before any connection.
  - The demo seed is refused when `NODE_ENV=production` unless
    `ALLOW_DEMO_SEED=true` is explicitly set for a disposable demo stack.
  - Container startup (`server/scripts/docker-entrypoint.sh`) defaults to
    migrations only when `RUN_DB_SETUP=true` and `SEED_PROFILE` is unset; it
    supports `SEED_PROFILE=minimal` and requires explicit `ALLOW_DEMO_SEED=true`
    for `SEED_PROFILE=demo`.

### Safe deployment sequence (do NOT run reset against production)

1. Create/point at the production MySQL database and application user.
2. Apply pending migrations: `npm run db:migrate` (or the platform pre-deploy
   command `node server/scripts/migrate.js`). Migrations are additive; no
   production path resets data.
3. Optionally apply the settings-only seed: `npm run db:setup:minimal`.
4. Bootstrap the first administrator explicitly:
   `ADMIN_EMAIL=... ADMIN_PASSWORD='<at-least-12-characters>' ADMIN_PHONE=... npm run db:create-admin`.
   Do not create or retain demo accounts.
5. Never run `npm run db:reset` or `setup-db.js --reset` against production.

### Test isolation (not production behavior)

- Backend/E2E tests use a dedicated database whose name contains `test`
  (for example `queueease_test`). The test helper and `setup-db.js` refuse
  destructive reset of non-test targets.

## 5. CORS, CSRF and cookies

- `server/src/app.js` allows only exact origins from the comma-separated
  `CLIENT_ORIGIN` list; wildcard origins are not supported.
- CORS uses `credentials: true` and methods `GET, POST, PUT, PATCH, DELETE,
  OPTIONS`; allowed headers are `Content-Type`, `Authorization`, `X-Request-Id`.
- Helmet is enabled with `crossOriginResourcePolicy: { policy: 'cross-origin' }`.
- `server/src/middleware/origin.js` (`trustedOrigin`) protects cookie-backed
  auth endpoints: requests without `Origin` pass, allowed origins pass, and
  same-host origins pass; other origins are rejected with 403.
- Refresh cookie: `HttpOnly`, `SameSite=Lax`, `path=/api/auth`, and `Secure`
  by default when `NODE_ENV=production`. This requires same-origin HTTPS
  (or an equivalent reverse-proxy setup).
- Set `CLIENT_ORIGIN` to the exact public HTTPS origin(s); a mismatch breaks
  browser login/API/socket requests.

## 6. JWT and session security

- Access token: JWT signed with `JWT_SECRET` (claims include `sub`, `role`,
  `jti` and session `sid` where applicable; TTL from `ACCESS_TOKEN_TTL`),
  returned in JSON and kept in browser memory.
- Refresh token: random 48-byte value, stored only as SHA-256 hash in
  `refresh_tokens`, bound to a session family, rotated on use with
  `SELECT ... FOR UPDATE`; reuse revokes the whole family.
- Logout, password change, account deactivation and reuse detection revoke
  refresh-token families; access tokens with `sid` check session activity.
- Legacy bearer tokens without `sid` remain valid until expiry for upgrade
  compatibility.

## 7. Socket.IO production configuration

- `server/src/socket/index.js` creates Socket.IO on the same HTTP server with
  CORS allow-list from `CLIENT_ORIGIN`, `methods: ['GET', 'POST']`, and
  `credentials: true`.
- The default namespace requires a valid JWT from handshake auth/header and
  joins `authenticated`, `role:<role>` and `user:<userId>` rooms.
- A separate anonymous `/public-display` namespace exposes only the minimal
  PII-free queue display snapshot; it never receives authenticated workspace
  events.
- Connection state recovery is enabled for 2 minutes; state is in-process.
- A single Node process is required: no Redis adapter/sticky sessions and
  process-local rate-limit stores are configured. If horizontally scaling,
  add a shared Socket.IO adapter, shared rate-limit store and sticky sessions
  first.

## 8. Health checks

- `GET /api/health` returns `{ success: true, data: { status: 'ok', database: 'connected', timestamp } }`
  when MySQL answers `SELECT 1`; returns HTTP 503 with `DATABASE_UNAVAILABLE`
  when the database is unreachable.
- `GET /api/ready` performs the same database check with readiness semantics
  and returns HTTP 503 (`NOT_READY`) when unavailable.
- Because these checks only run `SELECT 1`, a healthy process can still have an
  unmigrated schema; run migrations as an explicit deployment step.
- In production, `/` is served by the SPA rather than the development API
  descriptor.

## 9. Build and start commands

| Purpose | Command | Directory |
|---|---|---|
| Install all deps (reproducible) | `npm ci` | Root |
| Frontend build | `npm run build` | Root (builds client) |
| Backend dev | `npm run dev -w server` | Root |
| Backend start (prod) | `NODE_ENV=production npm start` | Root |
| Backend tests | `npm test -w server` | Root |
| Client tests | `npm test -w client` | Root |
| DB setup (migrations + demo seed) | `npm run db:setup` | Root |
| DB settings-only setup | `npm run db:setup:minimal` | Root |
| DB migrate | `npm run db:migrate` | Root |
| DB migrate status | `npm run db:migrate:status` | Root |
| DB create admin | `npm run db:create-admin` | Root |
| Lint | `npm run lint` | Root |
| Audit | `npm audit --omit=dev` | Root |

The backend serves `client/dist/` automatically in production when
`client/dist/index.html` exists.

## 10. Platform settings checklist

| Setting | Requirement |
|---|---|
| Node.js | >= 22.12 (`Dockerfile` uses `node:24-alpine`) |
| MySQL | 8.x, InnoDB, utf8mb4 |
| HTTPS | Terminated by the platform/reverse proxy; app does not manage certs |
| Reverse proxy | Forward `Host`/`Origin`/forwarded headers and support WebSocket upgrades |
| `CLIENT_ORIGIN` | Exact production HTTPS origin(s), comma-separated |
| `COOKIE_SECURE` | Leave default `true` in production |
| Instances | Exactly 1 in current architecture (in-process Socket.IO + rate limits) |
| Backups / monitoring | Operational responsibility (not automated in-app) |

## 11. Railway deployment

See [`docs/RAILWAY_DEPLOYMENT.md`](docs/RAILWAY_DEPLOYMENT.md) for exact Railway
build/start settings, MySQL variable mapping, migrations and post-deploy
verification. Key points: use the root `Dockerfile`, one replica, exact
`CLIENT_ORIGIN` HTTPS origin, `NODE_ENV=production`, private MySQL host, and
run migrations without demo seeding.
