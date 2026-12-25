# QueueEase

**Digital Token Generation and Queue Management System**  
A database-backed, real-time queue management platform built for the VTU *Software Engineering & Project Management* course.

QueueEase replaces physical waiting lines with digital tokens. Customers generate tokens, track their live position and receive notifications; staff serve assigned counters; administrators manage users, services, counters, queues, analytics, reports and runtime settings.

---

## 1. Highlights

| Area | Delivered capability |
|------|----------------------|
| **Customer** | Register/login, browse live services, generate one active token per service queue, track position and estimated wait, cancel waiting tokens, token history, in-app notifications, QR token display/download, post-completion 1–5 star feedback (once per completed token), profile/password management |
| **Staff** | Assigned-counter workspace, open/close counter, call next token, recall, skip no-show, re-call skipped token, complete service, camera QR scanning with manual-reference fallback, duplicate-scan protection, live queue statistics |
| **Admin** | Real DB-driven dashboard and analytics (daily/weekly/monthly stats, average wait/service time, staff and service performance, feedback summary, peak hours), live queue control (open/pause/close), customer/staff management, service and counter management, staff assignments, token search/cancellation, CSV reports (existing plus feedback, staff performance and daily summary), feedback monitoring page, runtime settings |
| **Public / PWA** | Anonymous `/queue-display` waiting-area board with live updates and no customer PII; installable PWA manifest/icons and conservative production-only service worker |
| **Realtime** | JWT-authenticated Socket.IO channels for queue updates and personal notifications, plus an isolated anonymous `/public-display` namespace carrying minimal public snapshots |
| **Security** | bcrypt password hashing, short-lived JWT access tokens, rotating HttpOnly refresh tokens, session/device revocation, role-based route guards, Zod validation, parameterized SQL, transaction + row locking for every token transition, credential/QR rate limiting, signed short-lived QR references, minimal staff-scan DTO, Helmet/CORS |
| **Quality** | 97 backend integration tests against real MySQL and 33 client unit tests, production build, 57-passing full Playwright E2E suite (0 skipped), QR/security documentation |

---

## 2. Technology stack

| Layer | Technology |
|-------|------------|
| Frontend | React 18, Vite 6, React Router 7, Tailwind CSS 3.4, Lucide React, Recharts, Axios, Socket.IO client, html5-qrcode |
| Backend | Node.js 22.12+, Express 4, Socket.IO 4, JSON Web Tokens, bcryptjs, Zod, Helmet, express-rate-limit, qrcode, Morgan |
| Database | MySQL 8.x (tested on MySQL 8.4.13 LTS), InnoDB, utf8mb4 |
| Testing | Vitest 5, Supertest 7, Socket.IO client, Playwright (Chromium), dedicated `queueease_test` database |
| Tooling | npm workspaces, concurrently, PostCSS/Autoprefixer |

No paid APIs, cloud services, fake data feeds or hardcoded secrets are used.

---

## 3. Repository layout

```
QueueEase/
├── client/                     React + Vite single-page application
│   ├── public/                 PWA manifest, generated icons, conservative sw.js, favicon
│   ├── scripts/                PWA icon generator (Node built-ins only)
│   ├── src/
│   │   ├── components/         Design system, layout, domain components (QR, feedback)
│   │   ├── context/            Auth, Socket, Toast, AppConfig providers
│   │   ├── hooks/              useLiveData (Socket.IO + polling refresh)
│   │   ├── lib/                Axios client, navigation, formatters, QR/PWA helpers + unit tests
│   │   └── pages/              Public, customer, staff, admin, public display board
│   └── vite.config.js          Dev proxy (/api, /socket.io) + chunk splitting
├── server/
│   ├── db/schema.sql           Reference schema snapshot (12 domain tables + runner metadata)
│   ├── db/migrations/          Executable, versioned SQL migrations (0001–0004)
│   ├── db/seed.sql             Demo users, services, counters, settings
│   ├── db/seed.minimal.sql     Minimal settings-only seed for real deployments
│   ├── scripts/migrate.js      Applies and reports migrations
│   ├── scripts/create-admin.js Bootstraps a production administrator
│   ├── scripts/setup-db.js     Creates/updates the database, migrates, seeds
│   ├── src/
│   │   ├── config/             Environment validation, MySQL pool
│   │   ├── controllers/        HTTP request/response adapters
│   │   ├── middleware/         JWT auth, role guards, rate limiting, error handling
│   │   ├── routes/             Public, auth, customer, staff, admin routers
│   │   ├── services/           Business logic and SQL transactions (QR, feedback, display, analytics)
│   │   ├── socket/             Socket.IO server + JWT handshake + public-display namespace
│   │   ├── validation/         Zod request schemas
│   │   ├── realtime.js         Queue/notification/public-display emitters
│   │   ├── app.js              Express application factory
│   │   └── server.js           HTTP + Socket.IO entry point
│   └── test/                   Vitest integration suites (97 tests)
├── e2e/                        Playwright browser suites (final sprint + QR workflows)
├── docs/                       UML analysis, design, database, API, tests, RTM, final reports
├── UML_Diagrams/               Original seven UML PNGs (unchanged)
└── README.md
```

### Architecture overview

```
Browser (React/Vite PWA shell)
  ├─ REST /api/* ───────────────► Express 4 API ──► MySQL 8 (InnoDB, parameterized SQL, transactions)
  ├─ Socket.IO (default) ───────► JWT-authenticated namespace (queue:update, notification events)
  ├─ Socket.IO (/public-display) ─► anonymous isolated namespace (minimal PII-free queue snapshots)
  └─ /queue-display ────────────► anonymous waiting-area board (polling + live updates)
```

- **Backend layers:** routes → auth/RBAC middleware + Zod validation + rate limiting → controllers → services (business rules + transactional SQL) → MySQL. Realtime broadcasts are triggered from `realtime.js` after transactions commit.
- **Auth flow:** bcrypt password check → short-lived JWT access token (kept in memory by the browser) + rotating `HttpOnly` refresh cookie bound to a session family. Role guards (`CUSTOMER`, `STAFF`, `ADMIN`) and ownership checks protect every route.
- **Queue integrity:** the five-state token lifecycle (`WAITING`, `CALLED`, `COMPLETED`, `CANCELLED`, `SKIPPED`) is enforced by service transactions, row locks and unique guards (one active token per customer per queue; one successful QR scan per token; one feedback per completed token).
- **PWA:** production builds register a service worker that caches only the public static shell/assets; API, Socket.IO, authenticated and JSON/`no-store` responses are never cached.
- **Deployment model:** single Node.js process serving the API/Socket.IO (and built client in production) alongside MySQL. Realtime room state and rate-limit buckets are process-local; horizontal scaling requires a shared Socket.IO adapter and rate-limit store (see `docs/KNOWN_LIMITATIONS.md`).

---

## 4. Quick start

### Prerequisites

- Node.js **22.12 or newer** (validated on Node 24.22.1)
- MySQL **8.0 or newer** (validated on MySQL 8.4.13)
- npm 10+

### 4.1 Install dependencies

```bash
npm install
```

npm workspaces install both `client` and `server` dependencies.

### 4.2 Configure the server

```bash
cp server/.env.example server/.env
```

Edit `server/.env`:

```dotenv
PORT=4000
NODE_ENV=development
CLIENT_ORIGIN=http://localhost:5173

DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=queueease
DB_USER=queueease_app
DB_PASSWORD=<strong-application-password>

DB_ADMIN_USER=root
DB_ADMIN_PASSWORD=<your-mysql-root-password>

JWT_SECRET=<at-least-32-random-characters>
QR_SECRET=<different-at-least-32-random-characters>
QR_TOKEN_TTL_SECONDS=300
ACCESS_TOKEN_TTL=15m
REFRESH_TOKEN_TTL_DAYS=30
BCRYPT_ROUNDS=10
BUSINESS_TIMEZONE_OFFSET=+05:30
```

`ACCESS_TOKEN_TTL` is intentionally short. The browser keeps the access token
only in memory and renews it with a rotating `HttpOnly`, `SameSite=Lax` refresh
cookie scoped to `/api/auth`. In production the cookie is `Secure` by default;
set `COOKIE_SECURE=false` only for a local production-build smoke test over
plain HTTP.

> The example uses MySQL port `3306`. If your local MySQL instance listens on `3307` (as this workspace does), set `DB_PORT=3307`.

Generate independent JWT and QR secrets (run the command separately for each; they must differ):

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

> `.env`, `.env.*` (including `server/.env` and `server/.env.test`) are git-ignored. Only `.env.example` templates belong in source control.

### 4.3 Create the database

```bash
npm run db:setup          # create database if missing, migrate, apply demo seed
npm run db:setup:minimal  # migrate, then settings-only seed (no demo accounts)
npm run db:reset          # destructive: drop, recreate, migrate, demo seed
npm run db:migrate        # apply pending migrations to an existing database
npm run db:migrate:status # show applied / pending / drifted migrations
npm run db:create-admin   # bootstrap an ADMIN from ADMIN_EMAIL/ADMIN_PASSWORD
```

Migrations live in `server/db/migrations`. `schema.sql` is a readable reference snapshot; never edit an applied migration.

Production safety: under `NODE_ENV=production`, `setup-db.js` refuses `--reset` and refuses the demo seed by default (explicit `ALLOW_DEMO_SEED=true` is required for a disposable demo stack). For hosted/production databases always use migrations, the minimal settings-only seed and an explicit admin bootstrap.

For a non-demo database:

```bash
npm run db:setup:minimal
ADMIN_EMAIL=owner@example.com ADMIN_PASSWORD='at-least-12-characters' npm run db:create-admin
```

For a non-root MySQL account, create it first and grant access:

```sql
CREATE USER 'queueease_app'@'%' IDENTIFIED BY '<strong-application-password>';
GRANT ALL PRIVILEGES ON queueease.* TO 'queueease_app'@'%';
FLUSH PRIVILEGES;
```

`setup-db.js` also creates the application user automatically when `DB_ADMIN_USER` differs from `DB_USER`.

### 4.4 Run the application

```bash
npm run dev
```

- Web application: <http://localhost:5173>
- REST API: <http://localhost:4000>
- Health check: <http://localhost:4000/api/health>
- Readiness check: <http://localhost:4000/api/ready>

The Vite dev server proxies `/api` and `/socket.io` to port 4000, so the browser uses a single origin.

### 4.5 Production build

```bash
npm run build             # builds client/dist with vendor/chart/icon/realtime chunks
NODE_ENV=production npm start
```

In production mode the Express server serves `client/dist` and falls back to `index.html` for client-side routes, while keeping `/api` and `/socket.io` on the backend. The built `dist/` includes `manifest.webmanifest`, generated icons and `sw.js`; the production bundle registers the service worker, which caches only the public static shell/assets and never API, socket or authenticated traffic. Development/E2E builds skip service-worker registration.

### 4.6 Docker Compose

```bash
cp deploy/.env.example .env
# edit .env: set strong passwords, JWT_SECRET and a different QR_SECRET
docker compose up --build
```

Open <http://localhost:4000>. MySQL is exposed on host port `3307`. The default Compose stack applies pending migrations and the settings-only minimal seed on first start; it does not create demo accounts. To load the public demo accounts into a disposable local stack, set `SEED_PROFILE=demo` and `ALLOW_DEMO_SEED=true` in `.env`. For a production-style stack, set `RUN_DB_SETUP=false` (or keep `SEED_PROFILE=minimal` with `ALLOW_DEMO_SEED=false`), then run migrations and `db:create-admin` explicitly. For Railway, see [docs/RAILWAY_DEPLOYMENT.md](docs/RAILWAY_DEPLOYMENT.md).

See [docs/09_OPERATIONS.md](docs/09_OPERATIONS.md) for migrations, backups, restore drills, rollback and reverse-proxy notes.

### 4.7 Demo workflow and user roles

A full evaluator walkthrough with seeded accounts and multi-browser steps is in [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md). Short version:

1. **Admin** signs in, checks live queues/services/counters and ensures the target service queue is **OPEN**.
2. **Customer** registers (or signs in), opens **Services**, generates a token and shows the QR/manual reference on the token detail modal.
3. **Staff** signs in at their assigned counter, opens the counter, calls the next token, scans/verifies the QR or manual reference, then completes (or skips/recalls) the token.
4. **Customer** submits post-completion feedback from the token detail/history; **Admin** reviews it under **Feedback**, enriched **Analytics** and CSV **Reports**, and watches the anonymous **`/queue-display`** board update live.
5. Open `/queue-display` in a fresh incognito window (no login) to demonstrate the PII-free public display; run a production build (`npm run build`, `NODE_ENV=production npm start`) to inspect the PWA manifest/service worker registration.

| Role | Access |
|------|--------|
| **Anonymous visitor** | Public pages, `/api/public/*` (including `/api/public/queue-display`), `/queue-display` live board, login/register |
| **Customer (`CUSTOMER`)** | `/app/customer/*`: services, own tokens/QR generation, cancellation of `WAITING` tokens, history, feedback on own `COMPLETED` tokens, notifications, profile |
| **Staff (`STAFF`)** | `/app/staff/*`: assigned counters, open/close counter, call next/recall/skip/call-again/complete, QR scanning and manual verification |
| **Admin (`ADMIN`)** | `/app/admin/*`: dashboard, queues, services, counters, staff/customers, token oversight, feedback, analytics, reports/CSV, settings |

---

## 5. Demo accounts

The seed script intentionally ships public academic demo credentials. **Change or remove them before any real deployment.**

| Role | Email | Password |
|------|-------|----------|
| Admin | `admin@queueease.local` | `Admin@123` |
| Staff (Counters 1–2) | `staff@queueease.local` | `Staff@123` |
| Staff (Counters 3–4) | `staff2@queueease.local` | `Staff@123` |
| Customer | `demo@queueease.local` | `Customer@123` |
| Customer | `priya@queueease.local` | `Customer@123` |
| Customer | `arjun@queueease.local` | `Customer@123` |

Seeded services: General Inquiry (`GEN`), Account Services (`ACC`), Billing & Payments (`BIL`), Technical Support (`TEC`).

---

## 6. Token lifecycle

Only the five states approved by the UML class diagram and state chart are used:

```
                 callNextToken
   (generated) ───────────────► WAITING ───────────────► CALLED
        │                          │                       │
        │                          │ cancelToken           ├── completeToken ──► COMPLETED
        │                          ▼                       ├── customer absent ► SKIPPED
        │                      CANCELLED                   │                       │
        │                                                  │   callTokenAgain      │
        │                                                  ◄───────────────────────┘
```

- `CALLED` means the token is **actively being served / announced** at a counter.
- `SKIPPED` means a **no-show** and can be recalled (`SKIPPED → CALLED`).
- The brief’s proposed `SERVING` and `NO_SHOW` values are deliberately **not** stored; see [UML analysis §7](docs/01_UML_ANALYSIS.md#72-proposed-serving-and-no_show--resolution).
- Every accepted transition writes a `token_history` audit row inside a transaction with `SELECT … FOR UPDATE`.
- Invalid transitions return HTTP `409` and are never persisted.

---

## 7. Testing

```bash
npm run lint          # ESLint 10, whole workspace
$env:NODE_ENV='test'; npm test -w server   # 97 backend integration tests against MySQL
npm test -w client    # 33 client unit tests (QR helpers, PWA safety)
npm run build -w client                    # production bundle
npx playwright test   # browser E2E (starts test API + Vite automatically)
npm run verify        # lint + server tests + build + runtime dependency audit
```

The backend suite resets a dedicated MySQL database (`queueease_test`) through `server/test/globalSetup.js`, applies every migration (`0001`–`0004`), then runs:

| File | Tests | Focus |
|------|------:|-------|
| `test/auth.test.js` | 6 | Health/config, registration, login, role boundaries, profile/password, deactivation |
| `test/session.test.js` | 11 | HttpOnly refresh cookie, rotation, reuse detection, logout revocation, device sessions, CSRF origin |
| `test/customer-token.test.js` | 8 | Services, token creation, active-token guard, ownership, cancellation, notifications |
| `test/staff-workflow.test.js` | 8 | Assignment scope, FIFO, call/recall/skip/complete, pause/close guards, stats |
| `test/admin.test.js` | 10 | Dashboard, users, services, counters, queue status, token admin, settings, analytics, CSV |
| `test/socket.test.js` | 5 | Default JWT rejection/identity/queue/notification events + anonymous `/public-display` snapshots and live updates |
| `test/qr-scan.test.js` | 15 | QR eligibility, signed references, expiry/tamper, assignment checks, duplicate/concurrent scans, rate limits |
| `test/qrcode.service.test.js` | 9 | QR payload/signature/expiry helper behavior |
| `test/final-features.test.js` | 6 | Feedback rules/admin listing, public display PII absence, enriched analytics, new CSV exports |
| `test/http-observability.test.js` | 5 | Request IDs, structured 5xx logging, error envelope behavior |
| `test/e2e-harness-safety.test.js` | 14 | Guard rails that prevent test/reset commands from touching a non-test database |
| **Total** | **97** | **97 passed / 0 failed** on 24 December 2026 |

Latest recorded backend run (Vitest 5.1.2):

```
Test Files  11 passed (11)
Tests       97 passed (97)
Duration    93.64s
```

Client unit tests (`client/src/**/*.test.js`): **6 files, 33 tests passed** on 24 December 2026.

Playwright E2E (real Vite UI + Express API on dedicated `queueease_test`):

- Full suite (latest run after all updates): **57 passed, 0 skipped, 0 failed** (57 total, 5.0m).
- Post-dependency-update targeted run (`e2e/final-features.test.js` + `e2e/qr-workflow.test.js`): **11 passed / 0 failed** (1.5m).

Latest recorded verification (24 December 2026):

| Check | Result |
|-------|--------|
| `npm run lint` | Passed, no errors/warnings |
| Server Vitest | 11 files, 97/97 passed |
| Client Vitest | 6 files, 33/33 passed |
| `npm run build -w client` | Passed; `dist` contains `index.html`, `manifest.webmanifest`, `sw.js`, `favicon.svg`, `icons/`, `assets/` |
| Full Playwright | 57 passed, 0 skipped, 0 failed (5.0m) |
| Targeted Playwright after dependency update | 11/11 passed |
| `npm audit --omit=dev` | 0 vulnerabilities (axios lockfile resolution updated from 1.21.1 to 1.23.0; `proxy-from-env` removed) |

Detailed final evidence: [docs/FINAL_TEST_REPORT.md](docs/FINAL_TEST_REPORT.md). Historical baseline cases: [docs/05_TESTING_AND_RESULTS.md](docs/05_TESTING_AND_RESULTS.md).

### Test database configuration

`server/.env.test` must point to a database whose name contains `test`:

```dotenv
NODE_ENV=test
PORT=4100
DB_NAME=queueease_test
```

The helper module refuses destructive test runs against non-test databases.

---

## 8. API overview

All private endpoints require `Authorization: Bearer <jwt>`. Responses use a consistent envelope:

```json
{ "success": true, "message": "…", "data": { } }
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "…" } }
```

| Group | Base path | Role |
|-------|-----------|------|
| Public | `/api/public`, `/api/health` | Anonymous (includes `/api/public/queue-display`, no-store minimal snapshot) |
| Authentication | `/api/auth` | Anonymous / authenticated |
| Customer | `/api/customer` | `CUSTOMER` (includes `POST /api/customer/tokens/:id/feedback`) |
| Staff | `/api/staff` | `STAFF` (includes `/api/staff/qr/scan`) |
| Admin | `/api/admin` | `ADMIN` (includes `GET /api/admin/feedback`, enriched analytics, extra CSV exports) |

Public display realtime uses the separate unauthenticated Socket.IO namespace `/public-display` with `queue:snapshot` / `queue:update` events carrying only anonymous labels, counters, queue states and counts.

Full endpoint contracts, error codes and Socket.IO events: [docs/04_MODULES_AND_API.md](docs/04_MODULES_AND_API.md). Final-sprint details: [docs/FEATURES_IMPLEMENTED.md](docs/FEATURES_IMPLEMENTED.md).

---

## 9. Documentation index

| Document | Contents |
|----------|----------|
| [docs/00_ABSTRACT.md](docs/00_ABSTRACT.md) | Problem statement, objectives, scope, outcomes |
| [docs/01_UML_ANALYSIS.md](docs/01_UML_ANALYSIS.md) | Inspection of all seven diagrams, conflicts and resolutions |
| [docs/02_SYSTEM_DESIGN.md](docs/02_SYSTEM_DESIGN.md) | Architecture, components, deployment, sequence/state flows |
| [docs/03_DATABASE_DESIGN.md](docs/03_DATABASE_DESIGN.md) | ER model, tables, constraints, indexes, invariants |
| [docs/04_MODULES_AND_API.md](docs/04_MODULES_AND_API.md) | Backend modules, REST contracts, socket events, frontend routes |
| [docs/05_TESTING_AND_RESULTS.md](docs/05_TESTING_AND_RESULTS.md) | Original test strategy, baseline cases, manual verification |
| [docs/06_RTM.md](docs/06_RTM.md) | Requirement traceability matrix (use cases, FRs, NFRs) |
| [docs/07_LIMITATIONS_AND_FUTURE_WORK.md](docs/07_LIMITATIONS_AND_FUTURE_WORK.md) | Earlier deviations, limitations, roadmap |
| [docs/08_DEPLOYMENT_GUIDE.md](docs/08_DEPLOYMENT_GUIDE.md) | Local and production deployment, hardening checklist |
| [docs/RAILWAY_DEPLOYMENT.md](docs/RAILWAY_DEPLOYMENT.md) | Single-instance Railway deployment settings, env vars and database setup |
| [docs/09_OPERATIONS.md](docs/09_OPERATIONS.md) | Migrations, seeds, Docker Compose, backups, rollback and troubleshooting |
| [docs/FINAL_DEVELOPMENT_PLAN.md](docs/FINAL_DEVELOPMENT_PLAN.md) | Final-sprint inspection, reuse points, phases, test plan |
| [docs/FINAL_DEVELOPMENT_REPORT.md](docs/FINAL_DEVELOPMENT_REPORT.md) | Final-sprint delivery summary, decisions and verification |
| [docs/FINAL_TEST_REPORT.md](docs/FINAL_TEST_REPORT.md) | Executed final verification results and test coverage |
| [docs/FEATURES_IMPLEMENTED.md](docs/FEATURES_IMPLEMENTED.md) | Complete implemented feature inventory |
| [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) | Current scope boundaries, pending/unverified items |
| [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md) | Security controls review, test evidence, residual risks |
| [docs/DATABASE_DOCUMENTATION.md](docs/DATABASE_DOCUMENTATION.md) | Table/constraint/index reference, migrations, relationships and seeds |
| [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md) | Step-by-step multi-role demo script and troubleshooting |
| [docs/QR_CRITICAL_FIX_REPORT.md](docs/QR_CRITICAL_FIX_REPORT.md) / [docs/QR_SECURITY_HARDENING_REPORT.md](docs/QR_SECURITY_HARDENING_REPORT.md) | QR fix and security-hardening evidence |

---

## 10. Security notes

- Passwords are hashed with bcrypt (`BCRYPT_ROUNDS`, default 10) and never returned by the API.
- Access tokens are signed with `JWT_SECRET`, include issuer/audience and a session claim, and expire after `ACCESS_TOKEN_TTL` (default 15 minutes).
- Refresh tokens are random 384-bit values stored only as SHA-256 hashes. They rotate on every use and live in an `HttpOnly`, `SameSite=Lax`, `/api/auth`-scoped cookie (`Secure` in production).
- Reusing an already-rotated refresh token revokes the whole token family. Logout, password change and per-device revocation invalidate the matching access tokens immediately.
- Socket.IO connections on the default namespace authenticate the same access token during the handshake; unauthenticated sockets are rejected. Only the isolated `/public-display` namespace is anonymous and carries minimal queue labels/counters with no customer PII.
- QR references are signed, canonical, short-lived (max TTL 86400 seconds) and are never sent in URLs or query strings; `GET /api/public/qr/validate` is removed. Staff scan responses use a minimal DTO without customer PII.
- The PWA service worker (registered only in production builds) caches only public shell/manifest/icon/hashed static assets and never caches `/api/*`, `/socket.io/*`, non-GET or cross-origin requests, `Authorization` requests, credentialed non-shell requests or JSON/`no-store` responses.
- `GET /api/public/queue-display` is served with `Cache-Control: no-store` and contains no customer names, emails, phones, token IDs, feedback or notes.
- All SQL uses placeholders; identifiers are never built from user input.
- Zod validates bodies, params and query strings before controllers run.
- Every queue operation uses a transaction and row locks to prevent double-calling, duplicate active tokens or conflicting transitions.
- Login/registration are rate-limited (30 failed credential attempts per 15 minutes); QR generation/scanning are per-account rate-limited; global API limiting is applied outside tests.
- Helmet sets security headers; CORS is restricted to `CLIENT_ORIGIN`.
- Error responses hide stack traces and database internals in production/test-safe form.

---

## 11. Troubleshooting

| Symptom | Check |
|---------|-------|
| `Invalid environment configuration` | `server/.env` exists and all required keys are set; `JWT_SECRET` is ≥32 chars |
| `ECONNREFUSED` / database unavailable | MySQL is running on `DB_PORT`; credentials are correct |
| `Origin is not allowed by CORS` | `CLIENT_ORIGIN` matches the browser origin exactly |
| `queueease_test` test failure | Run with `NODE_ENV=test`; confirm `.env.test` points at a test database |
| Token creation returns `409 ACTIVE_TOKEN_EXISTS` | Customer already has a WAITING/CALLED token for that service queue |
| Staff call returns `409 QUEUE_NOT_OPEN` / `COUNTER_CLOSED` | Admin must open the queue; staff must open the counter |
| `npm run build` stale output | `dist/` is git-ignored; rebuild after pulling changes |

---

## 12. Academic note

The final sprint is complete for the requested scope: per-completed-token feedback, anonymous public queue display with live updates, PWA manifest/icons/safe service worker, enriched analytics and CSV reports, plus the QR token workflow and hardened security controls. Appointments remain deliberately deferred (see `docs/KNOWN_LIMITATIONS.md`).

This repository is a course project. The UML diagrams in `UML_Diagrams/` are the authoritative design source; every deliberate deviation (missing collaboration diagram, in-app notifications instead of an external gateway, responsive/PWA web instead of a native mobile app, `SERVING`/`NO_SHOW` rejection, deferred appointments) is documented rather than silently guessed. See [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) and [docs/07_LIMITATIONS_AND_FUTURE_WORK.md](docs/07_LIMITATIONS_AND_FUTURE_WORK.md).

Do not deploy the seeded demo credentials to a public environment.
