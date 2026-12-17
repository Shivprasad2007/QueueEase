# PRODUCTION_DEPLOYMENT_GUIDE.md

QueueEase — Digital Token Generation and Queue Management System
Production deployment preparation guide.

## Verification status (all verified unless marked otherwise)
- Backend tests: 66/66 passed (against `queueease_test`, not production DB).
- E2E Playwright: 45 passed, 0 failed, 1 skipped (critical customer/staff/admin/auth workflows).
- Frontend production build: passes (`client/dist/` generated).
- ESLint: 0 errors across root workspace.
- npm audit: 0 vulnerabilities (root, server, client).
- Database port corrected to 3306 for local dev/test only.

---

## 1. Frontend deployment requirements (verified)
- Build artifact: `client/dist/` produced by `npm run build` (Vite 6).
- The Express backend serves `client/dist/` in production mode (`server/app.js`, production branch): static files with 1h max-age, SPA fallback to `index.html` for non-API/non-socket.io routes.
- No separate frontend host required; the backend serves the SPA.
- Build chunks: vendor, charts (recharts/d3/victory-vendor), icons (lucide-react), realtime (socket.io-client/engine.io-client), index.

### Verified build command
```powershell
npm run build
```
(Runs `vite build` in the client workspace.)

### Assumed (not verified in production)
- CDN or edge caching in front of the Express static handler.
- Browser compatibility beyond Chromium (E2E ran only on Chromium desktop).

---

## 2. Backend deployment requirements (verified)
- Node.js >= 22.12 (engines constraint in root `package.json`).
- Entry point: `server/src/server.js` (`node src/server.js`).
- Creates Express app (`server/src/app.js`), attaches Socket.IO (`server/src/socket/index.js`), listens on `env.PORT`.
- MySQL 8.x connection pool via `server/src/config/db.js` (`mysql2/promise`), timezone set to `BUSINESS_TIMEZONE_OFFSET` per connection.
- Graceful shutdown on SIGINT/SIGTERM (closes Socket.IO, then pool).

### Verified start command (production)
```powershell
NODE_ENV=production npm start
```
(Runs `node src/server.js` in the server workspace; serves `client/dist` if present.)

---

## 3. Required production environment variables
Defined and validated in `server/src/config/env.js` (Zod schema). Source: `server/.env.example` (template; `server/.env` is gitignored and must be created per deployment).

| Variable | Required? | Purpose | Example |
|----------|-----------|---------|---------|
| `PORT` | No (default 4000) | API listen port | `4000` |
| `NODE_ENV` | Yes | `development`, `test`, or `production` | `production` |
| `CLIENT_ORIGIN` | No (default `http://localhost:5173`) | CORS allowed origin(s), comma-separated | `https://queueease.example.com` |
| `DB_HOST` | Yes | MySQL host | `127.0.0.1` |
| `DB_PORT` | No (default 3306) | MySQL port | `3306` |
| `DB_NAME` | Yes | Application database name | `queueease` |
| `DB_USER` | Yes | App DB user | `queueease_app` |
| `DB_PASSWORD` | Yes | App DB password | *(strong, not committed)* |
| `DB_ADMIN_USER` | Yes (for `db:setup`) | Bootstrap admin user | `root` |
| `DB_ADMIN_PASSWORD` | Yes (for `db:setup`) | Bootstrap admin password | *(not committed)* |
| `JWT_SECRET` | Yes (min 32 chars) | JWT signing secret | *(64+ random hex chars)* |
| `JWT_EXPIRES_IN` | No (default 8h) | Access token expiry (legacy alias) | `8h` |
| `ACCESS_TOKEN_TTL` | No (default 15m) | Access token TTL | `15m` |
| `REFRESH_TOKEN_TTL_DAYS` | No (default 30) | Refresh token lifetime in days | `30` |
| `COOKIE_SECURE` | No (defaults to `true` in production) | Secure flag on refresh cookie | `true` |
| `BCRYPT_ROUNDS` | No (default 10) | bcrypt cost factor | `10` |
| `BUSINESS_TIMEZONE_OFFSET` | No (default `+05:30`) | Queue-day timezone offset | `+05:30` |

### Do not include actual secrets
`server/.env` must not be committed. Only `server/.env.example` belongs in source control.

---

## 4. Production database requirements and migration process (verified)
- Database engine: MySQL 8.x (tested on MySQL 8.4.13 LTS), InnoDB, utf8mb4.
- Schema: `server/db/schema.sql` — 9 tables (users, services, queues, counters, counter_staff, tokens, token_history, notifications, system_settings) plus `refresh_tokens` migration table (applied by `server/src/db/migrations.js`).
- Seed: `server/db/seed.sql` — demo users, services, counters, settings. **Must be replaced or removed before production** (demo credentials are public by design).
- Migration tooling: `server/scripts/setup-db.js` creates DB, creates/grants app user, runs migrations, applies seed. `db:migrate` / `db:migrate:status` available via `server/scripts/migrate.js`.
- No versioned migration UI beyond status command; schema evolution is manual SQL via migrations.

### Deployment process (do NOT run reset against production)
1. Create the production MySQL database and app user manually (or via `db:setup` without `--reset`).
2. Run `npm run db:setup` (no `--reset`) to apply migrations + seed — **only on a fresh/staging database**.
3. For subsequent deploys, run `npm run db:migrate` to apply new migrations only.
4. Never run `npm run db:reset` against production (drops the database).

### Verified test isolation (not production behavior)
- Tests use `queueease_test`; `setup-db.js` refuses `--reset` under `NODE_ENV=test` unless DB name contains `test`. This guard does not apply to production.

---

## 5. CORS configuration (verified)
- `server/src/app.js` configures CORS with `origin` callback against `env.CLIENT_ORIGIN` (comma-separated, trimmed).
- `credentials: false` (refresh token is HttpOnly, not sent via `withCredentials` in a way requiring credentials mode; axios uses `withCredentials: true` for cookie forwarding but CORS `credentials: false` means the cookie is not exposed cross-origin — see assumption below).
- `methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS']`, `allowedHeaders: ['Content-Type','Authorization']`, `exposedHeaders: ['Content-Disposition']`.
- `helmet` with `crossOriginResourcePolicy: { policy: 'cross-origin' }`.
- CSRF defence: `server/src/middleware/origin.js` (`trustedOrigin`) on cookie-backed auth endpoints — rejects cross-origin `Origin` headers not in `CLIENT_ORIGIN`; same-origin and no-Origin requests pass.

### Assumed
- `CLIENT_ORIGIN` must be updated for each production origin; wildcard origins are not supported.

---

## 6. JWT and secure cookie configuration (verified)
- Access token: JWT signed with `JWT_SECRET`, claims `sub` (user_id), `role`, `jti`, optional `sid` (session binding), issuer `queueease`, audience `queueease-web`, TTL from `ACCESS_TOKEN_TTL` (default 15m). Returned in JSON body (readable by JS — XSS exposure documented risk).
- Refresh token: 48-byte random, SHA-256 hash stored only, bound to a `refresh_tokens` table row with `family_id`, rotated on use with `SELECT ... FOR UPDATE`, reuse revokes the whole family. Delivered as HttpOnly cookie `qe_refresh` (SameSite=Lax, path `/api/auth`, Secure defaults to `true` in production).
- Session revocation: sign-out, password change, deactivation, and reuse detection all revoke refresh-token families; `authenticateToken` checks `isSessionActive(sid)` per request for session-bound tokens.
- Legacy bearer tokens without `sid` remain valid until expiry (backwards compatibility).

### Assumed
- HTTPS termination is handled externally (reverse proxy/load balancer); the app does not manage certificates.
- `COOKIE_SECURE=true` must match the production HTTPS scheme; if served over plain HTTP in production, cookies will not be marked Secure.

---

## 7. Socket.IO production WebSocket configuration (verified)
- `server/src/socket/index.js`: `new Server(httpServer, { cors: { origin: allowedOrigins, methods: ['GET','POST'] }, connectionStateRecovery: { maxDisconnectionDuration: 120000, skipMiddlewares: false } })`.
- Handshake middleware authenticates JWT from `socket.handshake.auth.token` or `Authorization` header; unauthenticated sockets rejected.
- On connection: joins rooms `authenticated`, `role:<role>`, `user:<userId>`, emits `connected`.
- Emitters (`server/src/realtime.js`): `emitQueueUpdate` (room `authenticated`), `emitNotification` (room `user:<id>`), `emitQueueStatus` (delegates to `emitQueueUpdate`).
- Vite dev proxy (`client/vite.config.js`): `/socket.io` → `http://localhost:4000` with `ws: true`.

### Assumed
- Horizontal scaling requires `@socket.io/redis-adapter` and sticky sessions (single-process Socket.IO state documented limitation); not configured.
- Production load balancer/reverse proxy must support WebSocket upgrades and forward `Origin`/`Host` headers for CORS to work.

---

## 8. Health-check endpoint (verified)
- `GET /api/health` — handled by `server/src/controllers/public.controller.js` (`health`). Returns success envelope. No DB dependency confirmed in source (inspected only; not runtime-tested in production).
- Root `GET /` returns API name/version.

---

## 9. Build and start commands (verified)
| Purpose | Command | Directory |
|---------|---------|-----------|
| Install all deps | `npm install` | Root |
| Frontend build | `npm run build` | Root (builds client) |
| Backend dev | `npm run dev -w server` | Root |
| Backend start (prod) | `NODE_ENV=production npm start -w server` | Root |
| Backend test | `npm test -w server` | Root |
| DB setup (no reset) | `npm run db:setup -w server` | Root |
| DB migrate | `npm run db:migrate -w server` | Root |
| DB migrate status | `npm run db:migrate:status -w server` | Root |
| Lint | `npm run lint` | Root |
| Audit | `npm audit` | Root |

### Production start sequence (assumed order)
```powershell
npm install
npm run build
NODE_ENV=production npm start -w server
```
The backend serves `client/dist/` automatically in production when `client/dist/index.html` exists.

---

## 10. Required deployment platform settings (assumed)
These are infrastructure-level and were not tested in this environment:

| Setting | Requirement | Basis |
|---------|-------------|-------|
| Node.js | >= 22.12 | `engines` in root `package.json` |
| MySQL | 8.x, InnoDB, utf8mb4 | `docs/02_SYSTEM_DESIGN.md`, tested on 8.4.13 |
| HTTPS | External termination | App does not manage certificates (docs/10 security notes) |
| Reverse proxy | WebSocket support, forward `Origin`/`Host` | Socket.IO CORS + `trustedOrigin` middleware |
| `CLIENT_ORIGIN` | Must match production frontend origin exactly | CORS origin callback |
| `COOKIE_SECURE=true` | Required for Secure cookies over HTTPS | env.js defaults to true only when NODE_ENV=production |
| No XAMPP as production storage | XAMPP is local dev only | Explicit constraint in this task |
| Environment variables | All from §3 present; none committed | `server/.env` gitignored |

### Not verified in production
- Concurrent multi-instance deployment (in-memory rate limiting, single-process Socket.IO).
- SSL/TLS certificate provisioning and renewal.
- Backup automation for MySQL.
- Log aggregation / structured logging beyond Morgan.
- Reverse-proxy configuration (Nginx/Caddy).

---

## Summary
The application code is verified ready for production build and test. Deployment requires: (1) a MySQL 8.x instance separate from local XAMPP, (2) `server/.env` created from `.env.example` with real secrets, (3) `CLIENT_ORIGIN` set to the production frontend origin, (4) HTTPS termination externally with `COOKIE_SECURE=true`, (5) demo seed credentials rotated before any production use, and (6) `npm run build` followed by `NODE_ENV=production npm start -w server`. No source code changes are required for deployment.
