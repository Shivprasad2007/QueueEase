# QueueEase — Project Analysis

**Project:** QueueEase — Digital Token Generation and Queue Management System  
**Analysis date:** 1 December 2026  
**Prepared by:** Main software architect / developer  
**Status:** Analysis complete. Approved for Option B (Production-ready) on 1 December 2026; see `docs/DECISIONS.md`. Implementation proceeds in phased, testable stages.

> **Progress note:** This document records the pre-implementation audit. Completed hardening work is tracked in `docs/DECISIONS.md`, `PROGRESS.md` and `docs/09_OPERATIONS.md`. Where this audit says migrations, CI or containers are missing, those items have since been added.

---

## 1. Purpose and method

This document establishes the real state of the QueueEase repository before any further development. It answers:

1. What already exists?
2. Which UML requirements are actually supported by the seven diagrams?
3. What is implemented, what is only an interface, and what is missing?
4. Which architecture should be preserved or changed?
5. Which existing code can be reused to reduce development time?

### 1.1 Inspection performed

| Area | What was inspected |
|------|--------------------|
| UML | All seven PNGs at native resolution; the sequence diagram was enlarged to read its low-resolution labels |
| Backend | `server/src` — routes, controllers, services, middleware, socket, validation, config, utilities |
| Database | `server/db/schema.sql`, `server/db/seed.sql`, `server/scripts/setup-db.js`, live development database metadata |
| Frontend | `client/src` — routes, pages, contexts, hooks, API client, layout and design-system components |
| Tests | All five Vitest suites, helpers and global setup |
| Documentation | `README.md`, `PROGRESS.md`, `KILO_REVIEW.md`, `docs/00`–`docs/08` |
| Build/runtime | Production client build, integration test suite, dependency audit, MySQL connectivity and table counts |
| Repository state | Git status, ignored/generated directories, source file counts |

### 1.2 Verification commands actually executed

| Check | Command | Result |
|-------|---------|--------|
| Production build | `npm run build` | **PASS** — 2,137 modules transformed, built in 29.28 s |
| Integration tests | `npm test` | **PASS** — 5 files, **36/36 tests passed**, 57.22 s on 1 Dec 2026 |
| Production dependency audit | `npm audit --omit=dev` | **0 vulnerabilities** |
| MySQL connectivity | read-only query through `server/src/config/db.js` | **Connected** — MySQL **8.4.13 LTS** on port **3307** |
| Schema presence | read-only `information_schema` query | **9 base tables** present in the development database |
| Seed data | read-only counts | 6 users, 4 services, 4 counters, 4 staff assignments, 5 settings; 0 tokens/queues/notifications/history |

**Side effects of verification:** `npm test` dropped and recreated only the isolated `queueease_test` database, as designed by the existing test harness. `npm run build` regenerated `client/dist`, which is a build artifact and is git-ignored. No application source file was changed.

---

## 2. Executive summary

QueueEase is **not a blank scaffold**. It is already a complete, working MVP for the VTU course scope:

- A React 18 single-page application with public, customer, staff and admin workspaces.
- An Express 4 REST API with JWT authentication, role authorization, Zod validation and Socket.IO.
- A real MySQL 8 schema with nine tables, foreign keys, check constraints, generated columns, transactions and row-level locking.
- An exact five-state token lifecycle: `WAITING`, `CALLED`, `COMPLETED`, `CANCELLED`, `SKIPPED`.
- Automated integration tests against a real MySQL database, realtime socket tests, analytics and CSV reports.

The main conclusion is therefore:

> **Do not rebuild QueueEase. Preserve the existing modular monolith, verify it formally, then harden and extend it selectively.**

The genuinely missing items are narrow and mostly outside the current course implementation:

1. **The Collaboration Diagram is absent.** The seventh supplied image is a Deployment Diagram. If the university rubric requires a Collaboration Diagram, it must be produced, not invented in code.
2. **The deployment diagram is not literally realized.** It shows a mobile app, a separate notification gateway and separate logical services. The implementation is a responsive web app with in-app notifications inside one Node process.
3. **Production hardening is incomplete.** JWT is stored in `localStorage`; there is no refresh-token rotation, versioned migration tool, CI pipeline, Docker setup, browser E2E suite or load test.
4. **Optional product features are absent by design.** No payments, appointments, multi-branch tenancy, kiosk/QR, external SMS/e-mail or native mobile app.

None of these invalidates the existing work. They define the roadmap.

---

## 3. Repository inventory

### 3.1 Top-level layout

```
E:\QueueEase
├── client/                 React + Vite SPA
│   ├── src/                47 source files, ~8,349 lines
│   └── dist/               generated production build
├── server/                 Express + Socket.IO API
│   ├── src/                28 JavaScript files, ~3,098 lines
│   ├── db/                 schema.sql + seed.sql (9 tables)
│   ├── scripts/            setup-db.js
│   └── test/               7 files, ~1,071 lines, 36 tests
├── docs/                   9 detailed design/testing documents
├── UML_Diagrams/           7 PNGs + README.txt
├── node_modules/           installed dependencies (generated)
├── package.json            npm workspace root
├── package-lock.json
├── README.md
├── PROGRESS.md
├── KILO_REVIEW.md          prior independent review (untracked)
└── .gitignore
```

### 3.2 Source-count summary

| Area | Files | Approx. lines |
|------|------:|--------------:|
| Server source (`server/src`) | 28 | 3,098 |
| Server tests (`server/test`) | 7 | 1,071 |
| Client source (`client/src`) | 47 | 8,349 |
| Database scripts (`server/db`) | 2 | 204 |
| Documentation (`docs`) | 9 | 1,777 |

### 3.3 Git state

- The repository contains a single commit: `5260e69 Initial QueueEase backup`.
- Before this analysis, the working tree was clean except for untracked `KILO_REVIEW.md`.
- `client/dist`, `node_modules`, `.env` and `.env.test` are intentionally ignored or generated.
- This analysis adds three new root documents; it does not amend existing files.

---

## 4. Technology stack (as built)

| Layer | Technology | Version observed | Assessment |
|-------|------------|------------------|------------|
| Frontend | React | 18.3.1 | Appropriate for the SPA scope |
| Frontend build | Vite | 6.4.6 | Fast build; production build verified |
| Routing | React Router DOM | 7.18.7 | Route guards and role-aware redirects work |
| Styling | Tailwind CSS | 3.4.19 | Consistent design system |
| HTTP | Axios | 1.21.1 | Central interceptors for JWT and 401 handling |
| Realtime client | Socket.IO client | 4.8.4 | Authenticated websocket + polling fallback |
| Charts/icons | Recharts 2.15.4, Lucide 0.468 | — | Admin analytics and UI iconography |
| Backend | Node.js | 24.22.1 | Meets `>=22.12` engine requirement |
| Backend framework | Express | 4.22.3 | Layered routes/controllers/services |
| Realtime server | Socket.IO | 4.8.4 | JWT handshake and room-based events |
| Auth | jsonwebtoken + bcryptjs | 9.0.3 / 2.4.3 | JWT bearer sessions; bcrypt password hashes |
| Validation | Zod | 4.6.7 | Body/params/query validation before controllers |
| Database | MySQL / InnoDB | 8.4.13 LTS | Real persistence; schema and seed verified |
| DB driver | mysql2 | 3.26.0 | Promise pool, transactions, prepared placeholders |
| Testing | Vitest + Supertest + socket.io-client | 5.1.2 / 7.3.2 / 4.8.4 | Real database and real socket tests |
| Tooling | npm workspaces, concurrently | 11.19.1 / 9.2.5 | Single-command dev/test/build |

**Architecture verdict:** the stack is coherent and appropriate for a VTU project. There is no technical reason to replace React, Express or MySQL. Replacing them would discard working, tested code.

---

## 5. Architecture as built

### 5.1 Runtime shape

```
┌─────────────────────────────────────────────────────────────┐
│ Browser (customer / staff / admin)                          │
│ React SPA · React Router · Tailwind · Axios · Socket.IO     │
└───────────────────────────┬─────────────────────────────────┘
                            │ HTTPS / JSON + WSS
┌───────────────────────────▼─────────────────────────────────┐
│ Node.js process                                             │
│ Express 4                                                   │
│   routes → validation → controllers → services → SQL        │
│   JWT auth · role guards · error handler · rate limiting    │
│   Socket.IO gateway (JWT handshake, rooms, emitters)        │
│   static serving of client/dist in production               │
└───────────────────────────┬─────────────────────────────────┘
                            │ mysql2 pool · transactions · row locks
┌───────────────────────────▼─────────────────────────────────┐
│ MySQL 8.4                                                   │
│ 9 InnoDB tables · foreign keys · checks · generated column  │
└─────────────────────────────────────────────────────────────┘
```

### 5.2 Backend layering

| Layer | Files | Responsibility |
|-------|-------|----------------|
| Routes | `server/src/routes/*.routes.js` | Paths, HTTP methods, role middleware, Zod wiring |
| Validation | `server/src/validation/schemas.js` | Parse/coerce/validate body, params, query |
| Controllers | `server/src/controllers/*.controller.js` | Convert service results into the JSON envelope |
| Services | `server/src/services/*.service.js` | Business rules, transactions, SQL, state machine |
| Middleware | `server/src/middleware/*.js` | JWT authentication, role guard, centralized errors |
| Realtime | `server/src/socket/index.js`, `realtime.js` | JWT socket handshake, rooms, queue/notification emitters |
| Config/util | `server/src/config/*`, `server/src/utils/*` | Validated env, MySQL pool, pagination, error factories |

The layering is consistent. Services do not depend on Express request/response objects; controllers do not open transactions directly. This is a good foundation to keep.

### 5.3 Request lifecycle

1. Helmet, CORS, JSON body limits.
2. Global rate limit (disabled in tests).
3. Route match.
4. JWT verification and fresh user lookup; inactive users are rejected.
5. Role guard (`CUSTOMER`, `STAFF`, `ADMIN`).
6. Zod validation and replacement of `req.body` / `req.params` / `req.query`.
7. Controller calls a service.
8. Service executes business logic, usually inside `withTransaction`.
9. Controller returns `{ success, message?, data }`.
10. Errors flow to a centralized handler with safe codes/messages.

### 5.4 Database model (9 tables)

| Table | Purpose | Key integrity features |
|-------|---------|------------------------|
| `users` | Customers, staff, admins | Unique email, role enum, active flag, phone check |
| `services` | Service catalogue | Unique name and prefix, average handling minutes, active flag |
| `queues` | One queue per service per day | Unique `(service_id, queue_date)`, status `OPEN/PAUSED/CLOSED` |
| `counters` | Physical/logical service desks | Service FK, availability, active flag |
| `counter_staff` | Staff-to-counter assignments | Composite PK, cascade on counter/user delete |
| `tokens` | Token lifecycle | Unique queue/number, generated `active_guard` for one active token per customer per queue, state timestamps |
| `token_history` | Audit trail | One row per accepted transition, actor and notes |
| `notifications` | In-app inbox | Read status, token/user links, type |
| `system_settings` | Runtime configuration | Key/value + label/description + updater |

**Important invariants enforced in the database:**

- One queue per service per calendar day.
- Sequential unique token number per queue.
- One active (`WAITING`/`CALLED`) token per customer per queue, enforced by `UNIQUE (queue_id, active_guard)`.
- One active call per counter, enforced by the service transaction and locked read.
- Every accepted state transition writes `token_history` in the same transaction.
- Invalid transitions return `409` and are not persisted.

### 5.5 Realtime design

| Room | Members | Purpose |
|------|---------|---------|
| `authenticated` | Every valid socket | Queue updates (`queue:update`) |
| `role:<ROLE>` | Sockets by role | Reserved; no role-scoped emit is currently used |
| `user:<id>` | One user | Personal notification (`notification:new`) |

- Socket handshake reuses the same JWT validation as HTTP.
- Broadcasts happen **after** the database transaction commits, so clients never observe uncommitted state.
- `useLiveData` refreshes on queue events and also polls at the administrator-configured interval as a fallback.

### 5.6 Deployment shape

- **Development:** Vite on `5173` proxies `/api` and `/socket.io` to Express on `4000`.
- **Production:** Express serves `client/dist` and falls back to `index.html` for client-side routes while keeping API/socket paths on the backend.
- **Database:** MySQL on port `3307` in the current local environment (`server/.env` and `.env.test`).
- **Not present:** reverse proxy configuration, Docker, process manager, Redis, external notification provider, native mobile app.

---

## 6. Implemented functionality — verified status

Status meanings:

- **Tested** — exercised by the automated suite that passed on 1 Dec 2026.
- **Code-inspected** — implementation path exists and was reviewed; not covered by browser-level automation.
- **Partial / deviation** — implemented with a documented difference from the literal diagram.
- **Missing** — not implemented.

### 6.1 Authentication and identity

| Capability | Status | Evidence |
|-----------|--------|----------|
| Customer self-registration with hashed password | Tested | `auth.service.register`, TC-AUTH-02 |
| Login for all roles; JWT issued | Tested | `auth.service.login`, TC-AUTH-03/04 |
| Current-user lookup `/auth/me` | Tested | TC-AUTH-03 |
| Profile update | Tested | TC-AUTH-05 |
| Password change with current-password check | Tested | TC-AUTH-05 |
| Deactivated account blocked | Tested | TC-AUTH-06 |
| Role guards on customer/staff/admin APIs | Tested | TC-AUTH-04 |
| JWT-authenticated Socket.IO handshake | Tested | TC-SOC-01/02 |
| Password reset / forgot password | **Missing** | Not in routes/pages |
| MFA | **Missing** | Not in scope |
| Refresh-token rotation / device revocation | **Missing** | Single access token in `localStorage` |

### 6.2 Customer workspace

| Capability | Status | Evidence |
|-----------|--------|----------|
| Browse active services with live counts | Tested | `GET /public/services`, `GET /customer/services`, TC-CUS-01 |
| Generate one active token per service queue | Tested | `createToken`, TC-CUS-02/03 |
| Sequential token label (`PREFIX-NNN`) | Tested | TC-CUS-02, DB unique constraint |
| Live position and estimated wait | Tested | `enrichLiveToken`, `getQueueSnapshot`, TC-CUS-02/04 |
| Token history and detail timeline | Tested | `GET /customer/tokens`, TC-CUS-04 |
| Cancel only `WAITING` token | Tested | `cancelCustomerToken`, TC-CUS-06 |
| Respect admin cancellation setting | Tested | TC-CUS-07 |
| In-app notifications and mark read | Tested | `notification.service`, TC-CUS-08 |
| Customer dashboard / services / history / notifications / profile pages | Code-inspected | 20-page React SPA, guarded routes; build passes |

### 6.3 Staff workspace

| Capability | Status | Evidence |
|-----------|--------|----------|
| See only assigned counters | Tested | `getStaffOverview`, TC-STF-01 |
| Open/close counter availability | Tested | `setCounterAvailability`, TC-STF-03/07 |
| Call next waiting token in FIFO order | Tested | `callNextToken`, TC-STF-02/03 |
| Recall a called token (same-state announcement) | Tested | `recallToken`, TC-STF-04 |
| Skip a no-show (`CALLED → SKIPPED`) | Tested | `skipToken`, TC-STF-05 |
| Re-call a skipped token (`SKIPPED → CALLED`) | Tested | `callAgainToken`, TC-STF-05 |
| Complete a called token (`CALLED → COMPLETED`) | Tested | `completeToken`, TC-STF-04/05 |
| Block calls when queue paused/closed or counter closed | Tested | TC-STF-07 |
| Prevent unassigned staff from operating a counter | Tested | TC-STF-01/06 |
| Staff dashboard / counters / profile pages | Code-inspected | `StaffDashboardPage`, `StaffCountersPage`; build passes |

### 6.4 Admin workspace

| Capability | Status | Evidence |
|-----------|--------|----------|
| Dashboard summary and status distribution | Tested | TC-ADM-01 |
| Live queue board | Tested | `listQueues`, TC-ADM-01 |
| Open/pause/close service queues | Tested | `setQueueStatus`, TC-ADM-06 |
| List/filter/search/inspect tokens | Tested | `listTokens`, TC-ADM-07 |
| Cancel eligible `WAITING` tokens | Tested | `cancelTokenByAdmin`, TC-ADM-07 |
| Create/search/update/deactivate/delete staff and customers | Tested | `admin.service` users, TC-ADM-02/03 |
| Protect accounts with token history from deletion | Tested | TC-ADM-03 |
| Create/update/deactivate/delete services | Tested | TC-ADM-04 |
| Create/update/delete counters and assign staff | Tested | TC-ADM-05 |
| Protect referenced services/counters from deletion | Tested | TC-ADM-04/05 |
| Analytics (7/30/90-day series, statuses, peak hours) | Tested | `analytics.service`, TC-ADM-09 |
| CSV reports (tokens/services/customers/staff) | Tested | `report.service`, TC-ADM-10 |
| Runtime settings | Tested | `setting.service`, TC-ADM-08 |
| Admin dashboard/queues/tokens/users/services/counters/analytics/reports/settings pages | Code-inspected | 10 admin pages, guarded routes; build passes |
| Direct admin "call next token" at a counter | **Not implemented** | Admin routes control queue status; staff routes perform calls |
| Create/manage other ADMIN accounts | **Not implemented** | Admin user creation accepts CUSTOMER/STAFF only |

### 6.5 Realtime

| Capability | Status | Evidence |
|-----------|--------|----------|
| Reject unauthenticated sockets | Tested | TC-SOC-01 |
| Announce authenticated identity and role | Tested | TC-SOC-02 |
| Broadcast queue updates after commit | Tested | TC-SOC-03/04 |
| Personal notification event | Tested | TC-SOC-03 |
| Reconnect recovery configuration | Code-inspected | `connectionStateRecovery`; forced-drop recovery not tested |
| Role-scoped broadcasts | Partial | Room exists; emitter broadcasts to all authenticated users |
| Horizontal scaling | **Missing** | No Redis adapter / sticky-session setup |

### 6.6 Data and operations

| Capability | Status | Evidence |
|-----------|--------|----------|
| Schema and seed scripts | Tested indirectly | `npm test` resets and seeds test DB; live DB has 9 tables |
| Test database safety guard | Code-inspected | `helpers.js` refuses non-`test` DB names |
| Health endpoint with DB check | Tested | TC-AUTH-01 |
| CSV export | Tested | TC-ADM-10 |
| Versioned migrations | **Missing** | `schema.sql` applied directly |
| Docker / Compose | **Missing** | No Dockerfile |
| CI pipeline | **Missing** | No `.github/workflows` |
| Browser E2E | **Missing** | No Playwright/Cypress |
| Load/soak tests | **Missing** | No k6/Artillery |
| Observability (metrics/tracing) | **Missing** | Morgan logs + health endpoint only |
| Automated backups | **Missing** | Operational concern |

---

## 7. Verification evidence

### 7.1 Test result reproduced on 1 December 2026

```
Test Files  5 passed (5)
Tests       36 passed (36)
Duration    57.22s
```

Suite breakdown:

| File | Tests | Focus |
|------|------:|-------|
| `admin.test.js` | 10 | Dashboard, users, services, counters, queues, tokens, settings, analytics, CSV |
| `auth.test.js` | 6 | Health/config, registration, login, role boundaries, profile/password, deactivation |
| `staff-workflow.test.js` | 8 | Assignment scope, FIFO, call/recall/skip/re-complete, pause/close guards, stats |
| `customer-token.test.js` | 8 | Catalogue, generation, active-token guard, ownership, cancellation, notifications |
| `socket.test.js` | 4 | Handshake rejection, identity, queue broadcast, personal notification, status broadcast |

### 7.2 What the tests do **not** prove

- No browser automation; React page interactions are not exercised end-to-end.
- No visual regression or formal accessibility audit.
- No concurrency stress with hundreds of simultaneous requests.
- No forced Socket.IO disconnect/recovery test.
- No cross-browser or mobile-device test.
- No load, soak, or failure-injection test.
- No migration test from an older schema version.
- CSV assertions verify format/headers/BOM, not every cell against an independent source.

These are verification gaps, not evidence that the features are broken. They should be closed before calling the system production-ready.

---

## 8. Missing, partial and deviating functionality

### 8.1 Gaps caused by the UML set itself

| # | Gap | Impact | Action |
|---|-----|--------|--------|
| U-1 | **No Collaboration Diagram**; the seventh image is a Deployment Diagram | If the rubric requires collaboration, a deliverable is missing | Confirm rubric; produce a collaboration diagram from the existing sequence/component evidence; do not invent runtime behavior |
| U-2 | Sequence diagram is a 1530 × 232 raster; messages 6, 11, 14, 17 are illegible/obscured | Interaction detail is partly inferred | Keep the inference labelled; do not treat it as exact UML text |
| U-3 | `README.txt` says images 3–7 were “prepared from project concepts”; editable PlantUML/Graphviz folders are absent | Provenance may matter for a university submission | Confirm with the guide that the supplied images are acceptable as originals |
| U-4 | Use Case has one actor `Admin (Staff)` | Literal reading gives staff and admin identical powers | Current implementation splits `STAFF` and `ADMIN`; document as role refinement, not a new actor |
| U-5 | Use Case shows “Manage Queue (Call Next Token)” for the combined actor | Admin cannot call next at a counter | Either accept role refinement or add an explicit admin override after approval |
| U-6 | Class diagram shows `Queue ◆— Counter` composition | Counters are long-lived and tied to services, not recreated per queue | Current model preserves composition semantically through service-day queues; document the mapping |
| U-7 | Class `Queue` has `removeToken()` | No hard token deletion exists | Cancellation/status transition is the safer realization; confirm this interpretation |
| U-8 | Activity “Display login error / retry” line appears to run to the final node | Diagram does not visibly loop back | Implementation allows retry; document the correction |
| U-9 | Use Case `<<extend>>` arrow points from `Cancel Token` to the waiting-state condition | Non-standard UML direction | Treat the condition as a guard on cancellation; do not redraw silently |
| U-10 | Deployment shows mobile app, notification gateway and separate services | Implementation is responsive web + in-app notifications + one process | Decide whether literal deployment fidelity is required |

### 8.2 Product functionality not present

These are **not** requirements in the seven diagrams. They are listed so future scope is deliberate.

| Area | Missing capability | Recommendation |
|------|--------------------|----------------|
| Account recovery | Forgot-password / reset-token flow | Add only if the product needs it; not required for the VTU demo |
| Account security | MFA, email verification, device/session list | Phase 2+ security work |
| Notifications | SMS, e-mail, WhatsApp, push, scheduled “your turn soon” reminders | Adapter + outbox; keep in-app as default |
| Mobile | Native Android/iOS or installable PWA | PWA first; native only if rubric demands |
| Appointments | Time-slot booking, calendar, check-in-to-token | Out of UML scope |
| Payments | Fees, receipts, provider integration | Out of UML scope |
| Multi-tenant | Organisations, branches, per-branch branding/timezone | Phase 3+ if productized |
| Kiosk/QR | Self-service kiosk, printed ticket, QR check-in, public display | Phase 3+ |
| Reporting | Global audit-log export, bulk import | Useful admin enhancement |
| Localisation | Multiple languages, RTL | Defer |
| Accessibility | Formal WCAG audit | Add axe/Pa11y + manual review before submission |
| Retention | Data archival/anonymisation | Operational policy |

### 8.3 Engineering and production gaps

| Topic | Current state | Risk | Recommended action |
|-------|---------------|------|--------------------|
| Session storage | JWT in `localStorage` | XSS can steal a long-lived token | Short-lived access token + HttpOnly refresh cookie, or strict CSP and shorter expiry |
| Revocation | No refresh-token table/denylist | Stolen token valid until expiry | Add rotation/revocation with device tracking |
| Migrations | `schema.sql` applied directly | Schema drift and unsafe upgrades | Adopt versioned migrations (Knex/Flyway/Prisma Migrate) |
| CI/CD | None committed | Regressions depend on local runs | GitHub Actions with MySQL service: install, test, build, audit |
| Containers | None | Setup depends on local MySQL | Docker Compose for API + MySQL |
| E2E | None | UI regressions escape API tests | Playwright critical paths |
| Load | None | Concurrency limits unmeasured | k6/Artillery scenarios for token creation and call-next |
| Observability | Morgan + health only | Hard to diagnose production | Structured logs, request IDs, metrics, tracing |
| Rate limiting | In-memory per process | Not shared across instances | Redis/store-backed limiter when scaling |
| Socket scaling | Single process | Rooms split across instances | Redis adapter + sticky sessions if horizontally scaled |
| Time zones | MySQL server-local `CURDATE()` | Wrong “today” across regions | Store UTC + configured business timezone |
| CSV size | In-memory generation | Large exports can pressure memory | Stream rows or async job |
| Bundle | Charts chunk ~351 kB | Admin first load heavier | Lazy-load analytics/report routes |
| Code quality | No lint/typecheck scripts | Style/type regressions | Add ESLint and optional JSDoc/TypeScript checks |
| Demo credentials | Public seed accounts | Unsafe if deployed as-is | Remove/rotate before any real deployment |
| CSP | Helmet defaults only | Weaker XSS defense | Add a strict Content-Security-Policy |
| Account enumeration | Registration reveals `EMAIL_IN_USE` | Privacy leak | Neutral response if required |

### 8.4 Dead / unused code (do not delete yet)

| Item | Location | Observation |
|------|----------|-------------|
| `emitQueueStatus` | `server/src/realtime.js` | Exported but unused; queue status uses `broadcastQueue` |
| `getNumberSetting` | `server/src/services/setting.service.js` | Exported but unused |
| `getUnreadCount` | `server/src/services/notification.service.js` | Exported but unused |
| `serviceIdParam` | `server/src/validation/schemas.js` | Defined but unused |
| `AppNotFoundPage` | `client/src/components/layout/RouteGuards.jsx` | Exported but unused; `App.jsx` uses `NotFoundPage` |
| `role:<ROLE>` rooms | `server/src/socket/index.js` | Joined but no role-scoped emitter uses them |
| `client/dist`, `node_modules` | repository root | Generated artifacts, not source |

**Recommendation:** leave these untouched during the analysis/approval phase. Remove them only in a dedicated cleanup task with a regression run. They are harmless and low priority.

---

## 9. Reusable assets and development-time savings

The existing code is highly reusable. A rewrite would waste the majority of the project effort.

| Asset | Reuse recommendation | Estimated saving |
|-------|----------------------|------------------|
| `queue.service.js` state machine | Keep as the core domain service | 1–2 weeks |
| `schema.sql` + `seed.sql` | Keep; wrap in migrations | 2–3 days |
| Auth stack (JWT, bcrypt, guards) | Keep; extend with refresh rotation | 3–5 days |
| Admin service/routes | Keep; add only missing endpoints | 1 week |
| React design system (`components/ui`) | Keep for all new screens | 3–5 days |
| Layouts, route guards, contexts | Keep | 2–4 days |
| `useLiveData` + Socket context | Keep; add tests | 2–3 days |
| Existing 36 tests | Keep as regression gate | 1 week |
| Docs `00`–`08` | Keep as detailed appendix; root docs summarise | 3–5 days |

**Practical reuse estimate:** 70–85% of the current codebase can remain unchanged for the next phase. Most new work should be additive (tests, CI, migrations, adapters, docs), not replacement.

---

## 10. Recommended architecture for completion

### 10.1 Recommendation: keep the modular monolith

For this project, the best architecture is **not** microservices. The deployment diagram’s separate service boxes are best treated as **logical modules** inside one Express process. This preserves simplicity, testability and the existing working code.

```
┌─────────────────────────────────────────────────────────────┐
│ Client tier                                                 │
│ React SPA (responsive; optional PWA later)                  │
│ Customer / Staff / Admin workspaces                         │
└───────────────────────────┬─────────────────────────────────┘
                            │ HTTPS + WSS
┌───────────────────────────▼─────────────────────────────────┐
│ Edge                                                        │
│ Reverse proxy (TLS, compression, strict CSP) — optional     │
└───────────────────────────┬─────────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────────┐
│ Application tier — one Node.js process                      │
│ Express routes → validation → controllers → services        │
│ Auth | Queue | Admin | Notification adapter | Reports       │
│ Socket.IO gateway                                           │
└───────────────┬──────────────────────────────┬──────────────┘
                │ SQL                          │ optional future
┌───────────────▼──────────────┐   ┌───────────▼──────────────┐
│ MySQL 8 (source of truth)    │   │ Outbox / job worker      │
│ 9 tables + token_history     │   │ reminders / e-mail / SMS │
└──────────────────────────────┘   └──────────────────────────┘
```

### 10.2 Architectural decisions

| Decision | Recommendation | Why |
|----------|----------------|-----|
| Application style | Modular monolith | Existing code, tests and deployment are already coherent; microservices add operational cost with no course benefit |
| Database access | Keep raw SQL + mysql2 and transactions | Current queries are parameterized and correct; an ORM is optional, not required |
| Schema evolution | Add versioned migrations | Prevent drift; keep `schema.sql` as a baseline |
| Authentication | Keep JWT; add refresh rotation and revocation | Fixes the main security limitation without redesigning auth |
| Realtime | Keep Socket.IO; add Redis adapter only when scaling | Single-process deployment is sufficient for the course |
| Notifications | Introduce a provider-agnostic adapter + outbox | Preserves in-app notifications while enabling e-mail/SMS/push later |
| Mobile | PWA first; native only if required | Reuses the React UI; far cheaper than React Native |
| Reporting | Keep CSV; stream when volume grows | Current reports pass tests |
| Time | Add a configured business timezone | Makes “today” deterministic |
| Testing | Keep 36 integration tests; add E2E and CI | Protects the working baseline |
| Deployment | Docker Compose + reverse proxy documentation | Reproducible setup for evaluation/demo |

### 10.3 Alternative considered — literal distributed deployment

Splitting into Authentication, Token/Queue, Reporting and Notification services would match the Deployment Diagram literally. It is **not recommended** for this stage:

- It multiplies deployment, networking, testing and failure-handling work.
- It risks breaking the 36 passing tests.
- It adds no marks unless the rubric explicitly rewards physical service separation.
- The logical module boundaries already exist in the code.

If the rubric requires physical separation, extract one service at a time behind an API boundary, starting with Notification, and keep the monolith as the fallback.

---

## 11. Risk register

| ID | Risk | Likelihood | Impact | Mitigation |
|----|------|-----------|--------|------------|
| R-01 | Rewriting working code breaks tested behavior | Medium | High | Preserve modules; additive changes; regression gate |
| R-02 | JWT in `localStorage` + no revocation | Medium | High | Refresh rotation, CSP, shorter expiry |
| R-03 | Demo credentials deployed publicly | Medium | High | Remove/rotate before deployment |
| R-04 | Missing Collaboration Diagram affects marks | Medium | Medium | Confirm rubric; produce from existing evidence if required |
| R-05 | Literal deployment diagram not realized | Medium | Medium | Document logical mapping; ask guide whether physical split is required |
| R-06 | UI regressions not caught by API tests | Medium | Medium | Playwright E2E |
| R-07 | Schema drift during future changes | Medium | Medium | Versioned migrations |
| R-08 | Single-process Socket.IO limits scale | Low for course | Medium | Redis adapter later |
| R-09 | Timezone/day-boundary errors | Low now | Medium | Configurable business timezone |
| R-10 | Concurrency edge cases under high load | Low–medium | High | Load tests + unique constraints; already row-locked |
| R-11 | Documentation drift between root docs and `docs/` | Medium | Low | Treat root docs as summary; update both in one change |
| R-12 | Over-scoping optional features (payments/appointments) | Medium | Medium | Approve scope before implementation |

---

## 12. Decisions required before development

1. **Primary goal:** VTU submission polish, production readiness, or feature expansion? The roadmap differs.
2. **UML fidelity:** Must the Deployment Diagram be physically realized (mobile app, external notification gateway, separate services), or is the current logical mapping acceptable?
3. **Collaboration Diagram:** Is it required by the rubric? If yes, it must be produced as a document, not invented in code.
4. **Token states:** Keep the five diagram states (`WAITING`, `CALLED`, `COMPLETED`, `CANCELLED`, `SKIPPED`)? Existing docs mention a brief proposing `SERVING`/`NO_SHOW`, but neither term appears in the seven diagrams. Do not add them without explicit approval.
5. **Admin call-next:** Should `ADMIN` be allowed to call the next token at a counter, or is that staff-only by design?
6. **Notifications:** Is in-app notification sufficient, or are e-mail/SMS/push required?
7. **Mobile:** Is a responsive web app sufficient, or is an installable/native mobile app required?
8. **Scope additions:** Are appointments, payments, multi-tenant, kiosk/QR, i18n or formal accessibility in scope?
9. **Change policy:** May existing application files be modified in the next phase, or should changes remain additive? (This analysis made no application changes.)
10. **Deployment target:** Local demo only, university server, or a public host? This determines TLS, secrets, backups and rate-limit strategy.

---

## 13. Conclusion

QueueEase already implements the core UML-derived system: authentication, services, queues, counters, tokens, notifications, staff operations, admin governance, reports and realtime updates. The code is structurally sound, the database invariants are strong, and **36/36 integration tests pass against MySQL 8.4.13**.

The correct next move is not to generate a new application. It is to:

1. Preserve the working baseline.
2. Close the verification gaps (CI + browser E2E).
3. Harden security and schema evolution.
4. Decide how literally the Deployment Diagram must be realized.
5. Only then add optional product features.

The detailed UML extraction is in `UML_REQUIREMENTS.md`; the phased plan is in `DEVELOPMENT_ROADMAP.md`.

**Awaiting approval before any implementation begins.**
