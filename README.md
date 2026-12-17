# QueueEase

**Digital Token Generation and Queue Management System**  
A database-backed, real-time queue management platform built for the VTU *Software Engineering & Project Management* course.

QueueEase replaces physical waiting lines with digital tokens. Customers generate tokens, track their live position and receive notifications; staff serve assigned counters; administrators manage users, services, counters, queues, analytics, reports and runtime settings.

---

## 1. Highlights

| Area | Delivered capability |
|------|----------------------|
| **Customer** | Register/login, browse live services, generate one active token per service queue, track position and estimated wait, cancel waiting tokens, token history, in-app notifications, profile/password management |
| **Staff** | Assigned-counter workspace, open/close counter, call next token, recall, skip no-show, re-call skipped token, complete service, live queue statistics |
| **Admin** | Analytics dashboard, live queue control (open/pause/close), customer/staff management, service and counter management, staff assignments, token search/cancellation, CSV reports, runtime settings |
| **Realtime** | JWT-authenticated Socket.IO channels for queue updates and personal notifications |
| **Security** | bcrypt password hashing, short-lived JWT access tokens, rotating HttpOnly refresh tokens, session/device revocation, role-based route guards, Zod validation, parameterized SQL, transaction + row locking for every token transition, credential rate limiting, Helmet/CORS |
| **Quality** | 36 integration tests against a real MySQL database, production build with chunk splitting, full UML traceability |

---

## 2. Technology stack

| Layer | Technology |
|-------|------------|
| Frontend | React 18, Vite 6, React Router 7, Tailwind CSS 3.4, Lucide React, Recharts, Axios, Socket.IO client |
| Backend | Node.js 22.12+, Express 4, Socket.IO 4, JSON Web Tokens, bcryptjs, Zod, Helmet, express-rate-limit, Morgan |
| Database | MySQL 8.x (tested on MySQL 8.4.13 LTS), InnoDB, utf8mb4 |
| Testing | Vitest 5, Supertest 7, Socket.IO client, dedicated `queueease_test` database |
| Tooling | npm workspaces, concurrently, PostCSS/Autoprefixer |

No paid APIs, cloud services, fake data feeds or hardcoded secrets are used.

---

## 3. Repository layout

```
QueueEase/
├── client/                     React + Vite single-page application
│   ├── src/
│   │   ├── components/         Design system, layout, domain components
│   │   ├── context/            Auth, Socket, Toast, AppConfig providers
│   │   ├── hooks/              useLiveData (Socket.IO + polling refresh)
│   │   ├── lib/                Axios client, navigation, formatters
│   │   └── pages/              Public, customer, staff, admin, shared pages
│   └── vite.config.js          Dev proxy (/api, /socket.io) + chunk splitting
├── server/
│   ├── db/schema.sql           Reference schema snapshot (9 domain tables)
│   ├── db/migrations/          Executable, versioned SQL migrations
│   ├── db/seed.sql             Demo users, services, counters, settings
│   ├── db/seed.minimal.sql     Minimal settings-only seed for real deployments
│   ├── scripts/migrate.js      Applies and reports migrations
│   ├── scripts/create-admin.js Bootstraps a production administrator
│   ├── scripts/setup-db.js     Creates/updates the database, migrates, seeds
│   ├── src/
│   │   ├── config/             Environment validation, MySQL pool
│   │   ├── controllers/        HTTP request/response adapters
│   │   ├── middleware/         JWT auth, role guards, error handling
│   │   ├── routes/             Public, auth, customer, staff, admin routers
│   │   ├── services/           Business logic and SQL transactions
│   │   ├── socket/             Socket.IO server + JWT handshake
│   │   ├── validation/         Zod request schemas
│   │   ├── realtime.js         Queue/notification emitters
│   │   ├── app.js              Express application factory
│   │   └── server.js           HTTP + Socket.IO entry point
│   └── test/                   Vitest integration suites (36 tests)
├── docs/                       UML analysis, design, database, API, tests, RTM
├── UML_Diagrams/               Original seven UML PNGs (unchanged)
└── README.md
```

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

Generate a JWT secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

> `server/.env` and `server/.env.test` are git-ignored. Only `.env.example` belongs in source control.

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

In production mode the Express server serves `client/dist` and falls back to `index.html` for client-side routes, while keeping `/api` and `/socket.io` on the backend.

### 4.6 Docker Compose

```bash
cp deploy/.env.example .env
# edit .env: set strong passwords and JWT_SECRET
docker compose up --build
```

Open <http://localhost:4000>. MySQL is exposed on host port `3307`. The demo stack migrates and seeds on first start. For a production-style stack, set `RUN_DB_SETUP=false` and `SEED_PROFILE=minimal`, then run migrations and `db:create-admin` explicitly.

See [docs/09_OPERATIONS.md](docs/09_OPERATIONS.md) for migrations, backups, restore drills, rollback and reverse-proxy notes.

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
npm run lint          # ESLint 10, server + client
npm test              # 44 integration tests against MySQL
npm run test:coverage # V8 coverage report
npm run verify        # lint + tests + production build + dependency audit
```

The suite resets a dedicated MySQL database (`queueease_test`) through `server/test/globalSetup.js`, applies every migration, then runs:

| File | Tests | Focus |
|------|------:|-------|
| `test/auth.test.js` | 6 | Health/config, registration, login, role boundaries, profile/password, deactivation |
| `test/session.test.js` | 8 | HttpOnly refresh cookie, rotation, reuse detection, logout revocation, device sessions, CSRF origin, legacy bearer compatibility |
| `test/customer-token.test.js` | 8 | Services, token creation, active-token guard, ownership, cancellation, notifications |
| `test/staff-workflow.test.js` | 8 | Assignment scope, FIFO, call/recall/skip/complete, pause/close guards, stats |
| `test/admin.test.js` | 10 | Dashboard, users, services, counters, queue status, token admin, settings, analytics, CSV |
| `test/socket.test.js` | 4 | Unauthenticated rejection, identity, queue broadcast, personal notification, status broadcast |
| **Total** | **44** | **44 passed / 0 failed** on 1 December 2026 |

Latest recorded run (Vitest 5.1.2):

```
Test Files  6 passed (6)
Tests       44 passed (44)
Duration    36.69s
```

The original 36-test baseline remains green; Phase 3 added the 8 session-security cases.

Detailed cases and evidence: [docs/05_TESTING_AND_RESULTS.md](docs/05_TESTING_AND_RESULTS.md).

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
| Public | `/api/public`, `/api/health` | Anonymous |
| Authentication | `/api/auth` | Anonymous / authenticated |
| Customer | `/api/customer` | `CUSTOMER` |
| Staff | `/api/staff` | `STAFF` |
| Admin | `/api/admin` | `ADMIN` |

Full endpoint contracts, error codes and Socket.IO events: [docs/04_MODULES_AND_API.md](docs/04_MODULES_AND_API.md).

---

## 9. Documentation index

| Document | Contents |
|----------|----------|
| [docs/00_ABSTRACT.md](docs/00_ABSTRACT.md) | Problem statement, objectives, scope, outcomes |
| [docs/01_UML_ANALYSIS.md](docs/01_UML_ANALYSIS.md) | Inspection of all seven diagrams, conflicts and resolutions |
| [docs/02_SYSTEM_DESIGN.md](docs/02_SYSTEM_DESIGN.md) | Architecture, components, deployment, sequence/state flows |
| [docs/03_DATABASE_DESIGN.md](docs/03_DATABASE_DESIGN.md) | ER model, tables, constraints, indexes, invariants |
| [docs/04_MODULES_AND_API.md](docs/04_MODULES_AND_API.md) | Backend modules, REST contracts, socket events, frontend routes |
| [docs/05_TESTING_AND_RESULTS.md](docs/05_TESTING_AND_RESULTS.md) | Strategy, 44 test cases (36 baseline + 8 session), actual results, manual verification |
| [docs/06_RTM.md](docs/06_RTM.md) | Requirement traceability matrix (use cases, FRs, NFRs) |
| [docs/07_LIMITATIONS_AND_FUTURE_WORK.md](docs/07_LIMITATIONS_AND_FUTURE_WORK.md) | Deviations, limitations, roadmap |
| [docs/08_DEPLOYMENT_GUIDE.md](docs/08_DEPLOYMENT_GUIDE.md) | Local and production deployment, hardening checklist |

---

## 10. Security notes

- Passwords are hashed with bcrypt (`BCRYPT_ROUNDS`, default 10) and never returned by the API.
- Access tokens are signed with `JWT_SECRET`, include issuer/audience and a session claim, and expire after `ACCESS_TOKEN_TTL` (default 15 minutes).
- Refresh tokens are random 384-bit values stored only as SHA-256 hashes. They rotate on every use and live in an `HttpOnly`, `SameSite=Lax`, `/api/auth`-scoped cookie (`Secure` in production).
- Reusing an already-rotated refresh token revokes the whole token family. Logout, password change and per-device revocation invalidate the matching access tokens immediately.
- Socket.IO connections authenticate the same access token during the handshake; unauthenticated sockets are rejected.
- All SQL uses placeholders; identifiers are never built from user input.
- Zod validates bodies, params and query strings before controllers run.
- Every queue operation uses a transaction and row locks to prevent double-calling, duplicate active tokens or conflicting transitions.
- Login/registration are rate-limited (30 failed credential attempts per 15 minutes); global API limiting is applied outside tests.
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

This repository is a course project. The UML diagrams in `UML_Diagrams/` are the authoritative design source; every deliberate deviation (missing collaboration diagram, in-app notifications instead of an external gateway, responsive web instead of a native mobile app, `SERVING`/`NO_SHOW` rejection) is documented rather than silently guessed. See [docs/01_UML_ANALYSIS.md](docs/01_UML_ANALYSIS.md) and [docs/07_LIMITATIONS_AND_FUTURE_WORK.md](docs/07_LIMITATIONS_AND_FUTURE_WORK.md).

Do not deploy the seeded demo credentials to a public environment.
