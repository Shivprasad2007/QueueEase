# QueueEase — Final Development Status

**Review date:** 15 December 2026
**Review type:** Inspection-only final status review of the existing project after the previous development phase (including the Phase 5 remediation recorded in `docs/PHASE5_IMPLEMENTATION_REPORT.md` / `docs/PHASE5_TEST_RESULTS.md` and `PROGRESS.md` §12).
**Method / constraint honoured:** Source, schema/migrations, routes, pages, tests and deployment assets were read directly. No source was changed and the database was not touched. Backend tests and the production build were **not** re-executed in this review because they respectively reset the test database and overwrite `client/dist`; their latest recorded results are reported below and were cross-checked against the test files on disk. Read-only checks (`npm run lint`, `npm audit --omit=dev`, `git status`) **were** re-run. This file is the sole artifact created, as instructed.

---

## 0. Direct answers

| Question | Answer | Evidence |
|---|---|---|
| **QR token generation / QR check-in** | **Missing — not implemented.** | No QR dependency in `client/package.json` or `server/package.json`, no QR route/component/endpoint; `grep QR` hits only planning docs (`DEVELOPMENT_ROADMAP.md` Phase 6C, `docs/07_LIMITATIONS_AND_FUTURE_WORK.md`, `docs/DECISIONS.md` D-10). Tokens are shown as text labels only (`TokenDetailModal.jsx`). Deliberately out of scope per D-10. |
| **Real-time customer notifications** | **Implemented (in-app only).** | Persisted `notifications` rows + Socket.IO `notification:new` to the `user:<id>` room (`server/src/realtime.js`, `socket/index.js`); toast + notifications page on the client (`SocketContext.jsx`, `CustomerNotificationsPage.jsx`). No e-mail/SMS/WhatsApp/push, and no scheduled "your turn in N minutes" reminder — notifications are event-triggered only. |
| **Advanced analytics** | **Partially implemented.** | Real operational analytics exist (7/30/90-day Admin analytics page + dashboard charts + CSV reports). No forecasting/prediction, no per-staff/per-counter analytics UI, no saved/scheduled reports, no arbitrary analytics date-range picker (custom dates exist only in Reports). "Advanced" analytics in that sense do **not** yet exist. |

**Overall verdict:** Against the approved UML/course scope the product is functionally complete and the backend is genuinely verified against a real MySQL database (50/50 integration tests). It is **not yet production-release ready**: the lint gate and production dependency audit fail today, the default Playwright harness is still unsafe/non-deterministic, and Docker runtime, backup/restore, accessibility and load behaviour remain unverified. The working tree is also uncommitted/dirty (many modified/untracked files per `git status --short`).

---

## 1. Fully implemented features

### 1.1 Customer dashboard & token generation
- Live services list with search, waiting count, estimated wait, now-serving label, open-counter count (`CustomerServicesPage.jsx`, `GET /customer/services`, public equivalents `/public/services`, `/public/config`).
- Token generation: **one active token per customer per service queue**, enforced three ways — transaction + `FOR UPDATE` service/queue lock, pre-check, and the DB generated column `active_guard` with unique key `uq_tokens_queue_active_customer` (`queue.service.js#createToken`, migration `0001_baseline.sql`). Returns 409 `ACTIVE_TOKEN_EXISTS` otherwise.
- Customer dashboard: active tokens with live position + estimated wait (from last-20-completed average handling time, falling back to the service average), progress, queue state, cancel (while `WAITING`, admin-setting-gated), recent tokens, latest notifications, token detail modal with full `token_history` timeline (`CustomerDashboardPage.jsx`, `TokenDetailModal.jsx`).
- Token history page (paginated, status-filterable), profile/password/session management.
- Five-state lifecycle only (`WAITING → CALLED → COMPLETED | SKIPPED → CALLED`, `WAITING → CANCELLED`); every transition is transactional, row-locked, audited in `token_history`, and invalid transitions return 409 and are never persisted.

### 1.2 Staff dashboard & queue operations
- Assigned-counter-only workspace (least privilege enforced server-side in `loadCounterForUser`), counter switcher driven by `?counter=` URL state, live waiting FIFO list with position/estimates, now-serving card, skipped list, recently-completed list, per-counter stats (`StaffDashboardPage.jsx`, `StaffCountersPage.jsx`).
- Operations: open/close counter availability, call-next (FIFO, blocked when queue not `OPEN`, counter closed, or a token already active at the counter), recall, skip/no-show, re-call skipped token, complete — each writes history, creates a customer notification and broadcasts after commit (`queue.service.js`: `callNextToken`, `recallToken`, `skipToken`, `completeToken`, `callAgainToken`, `setCounterAvailability`).

### 1.3 Admin dashboard & management
- Dashboard: today’s summary counters, 7-day token-flow area chart, status-distribution donut, queue-health snapshot, next-5 queue snapshot, recent tokens table (`AdminDashboardPage.jsx`).
- Queue board (open/pause/close/reopen per service, with customer notifications to holders of active tokens on pause/close), token search/filter/detail/cancel, customer & staff user management (incl. delete-protection for customers owning history), services, counters, staff–counter assignments, runtime settings (system name, support e-mail, refresh seconds, estimated minutes, allow-customer-cancel, etc.), CSV reports, profile + active sessions (`AdminQueuesPage`, `AdminTokensPage`, `AdminUsersPage`, `AdminServicesPage`, `AdminCountersPage`, `AdminSettingsPage` in `client/src/pages/admin/`; `admin.service.js`, `report.service.js`, `setting.service.js`).
- 54 route handlers across 5 routers (public 2, auth 11, customer 9, staff 8, admin 24) and 20 page components / 24 SPA routes with `RequireAuth` + `RoleGate` + role-home redirect (`App.jsx`, `RouteGuards.jsx`). Every inspected page calls real endpoints; no mock/stub data found in `server/src`.

### 1.4 Authentication & authorization
- Register/login with bcrypt hashing (`bcryptjs`), Zod validation, parameterised SQL throughout.
- Short-lived access JWT (default 15 min) signed with issuer/audience, `jti` and session claim `sid`; access token kept **only in memory** on the client (no `localStorage` usage found in `client/src`).
- Rotating HttpOnly refresh cookie (`qe_refresh`, `SameSite=Lax`, `Path=/api/auth`, `Secure` in production), stored server-side as hashes in `refresh_tokens`, presented-again ⇒ whole family revoked (theft detection), logout / logout-all / per-device revocation / password-change revocation, device session list (`session.service.js`, `cookies.js`, migration `0002_refresh_tokens.sql`, `session.test.js` 11 tests).
- Non-credential session-hint cookie (`qe_session_hint=1`) so logged-out visits issue **zero** speculative refreshes; Web Locks cross-tab refresh serialization + session-epoch guard (Phase 5, client-only).
- RBAC `CUSTOMER`/`STAFF`/`ADMIN` on every router plus staff counter-assignment and customer token-ownership checks; deactivated accounts rejected per request; CSRF trusted-origin check on cookie-backed auth mutations; Helmet + CORS allow-list; credential/global rate limiting (`app.js`: 600 req/15 min outside test); `X-Request-Id` correlation with structured, secret-free 5xx logging.

### 1.5 Real-time updates (Socket.IO)
- JWT-authenticated handshake (unauthenticated sockets rejected), rooms `authenticated`, `role:<role>`, `user:<id>`; server emits `queue:update` (queue snapshots incl. status changes) and `notification:new` (personal), after transaction commit (`socket/index.js`, `realtime.js`, `queue.service.js#broadcastQueue`).
- Client: `SocketContext` (reconnect enabled, connection-state recovery 2 min server-side) drives `useLiveData`, which also polls at the admin-configured interval when visible — so the UI stays effectively live even if a socket drops.

### 1.6 Database schema & persistence
- MySQL 8 / InnoDB, `utf8mb4` (MariaDB also exercised locally per Phase 5 notes). 9 domain tables (`users`, `services`, `queues`, `counters`, `counter_staff`, `tokens`, `token_history`, `notifications`, `system_settings`) + `refresh_tokens` + runner-managed `schema_migrations` = 11 tables live.
- Versioned migrations (`0001_baseline.sql` frozen, `0002_refresh_tokens.sql`) with checksum drift detection and advisory locking (`server/src/db/migrations.js`, `scripts/migrate.js`); read-only reference snapshot `server/db/schema.sql`; demo seed + settings-only minimal seed; `db:create-admin` bootstrap; setup creates the least-privilege app user.
- Referential integrity throughout (FKs with RESTRICT/SET NULL/CASCADE as appropriate), check constraints, indexes for queue/customer/history/notification lookups, per-day queue rows (`uq_queues_service_date`), unique `(queue_id, token_number)`.

### 1.7 Notifications & analytics (existing)
- **Notifications:** DB-persisted (survives offline/socket loss, fetched on load) **and** pushed live. Triggered on token generated/cancelled/called/recalled/skipped/completed/called-again and queue pause/close. Types `TOKEN|QUEUE|SYSTEM`; list + unread count + mark-read/mark-all-read with pagination (`notification.service.js`, `CustomerNotificationsPage.jsx`).
- **Analytics/reports:** today summary (generated/waiting/called/completed/cancelled/skipped, average wait & service minutes), 7/30/90-day series, per-service breakdown, status distribution, hourly peak-demand profile (`analytics.service.js`, dashboard + `AdminAnalyticsPage` Recharts views); CSV exports (UTF-8 BOM) for tokens (date-filtered), services (date-filtered), customers, staff (`report.service.js`, `AdminReportsPage.jsx`). Admin-only, JWT-protected.

### 1.8 Platform / deployment assets (present)
Health (`/api/health`) and readiness (`/api/ready`) endpoints; production mode serves `client/dist` with SPA fallback while keeping `/api` and `/socket.io` on the backend (`app.js`); chunk-split build (`vendor`, `charts`, `icons`, `realtime`); multi-stage `Dockerfile` (non-root `node` user), `docker-compose.yml` (MySQL 8.4 + app, healthchecks, named volume), `deploy/nginx.conf` (TLS-terminating reverse-proxy sample with WebSocket upgrade), `.github/workflows/ci.yml` (Node 22/24 × MySQL 8.4: lint → tests → build → audit).

---

## 2. Partially implemented features

| Area | What exists | What is incomplete |
|---|---|---|
| Real-time notifications | In-app persisted + pushed live; polling fallback | No external channel (e-mail/SMS/push/WhatsApp), no scheduled near-turn reminder, no delivery-receipt/retry outbox. Offline delivery = “available on next load”, not pushed to a closed device. |
| Analytics | Solid operational dashboards + CSV | No predictive wait-time modelling, no staff/counter performance UI (only staff CSV register), no custom analytics date range/saved views/alerts; live aggregate SQL (no cache/pre-aggregation). |
| Staff operations | Full serve lifecycle at assigned counters | Admin cannot call-next by design (D-5); no public display board/kiosk to announce calls in a lobby. |
| Socket.IO resilience | Auth, rooms, reconnection + server connection-state recovery, client polling fallback | Reconnect after a forced drop is configured but **not explicitly tested**; single-process state only (no Redis adapter / sticky sessions) — cannot scale horizontally as-is. |
| E2E suite | 46 Playwright tests written; green runs achieved in Phase 5 (see §5) | Default `playwright.config.js` still has **no `webServer` block**, requires manually started servers, and its `global-setup.js` **resets the development database**; E2E is **not** a CI step. |
| Observability | `X-Request-Id` + structured secret-free 5xx logs; `soak:check` script | No metrics/tracing/alerting; the Phase 3/4 intermittent-500 root cause in aged processes remains **unresolved** (now diagnosable, not fixed). |
| Deployment | Dockerfile/Compose/Nginx/CI assets written and inspected | Docker runtime **never executed** (Docker unavailable in this environment); no executed backup/restore drill; docs/operations procedure exists only on paper. |
| Accessibility | Structural Tailwind/ARIA practices | No axe/Lighthouse/WCAG audit, no keyboard/screen-reader regression suite. |
| Client quality | Production build green; hooks/contexts well-structured | No client unit/component tests at all; 14 lint warnings remain (incl. a dead `queueColumns` in `AdminDashboardPage.jsx` and a no-op in `SocketContext.jsx`). |

---

## 3. Missing features (not present at all)

- **QR-code functionality of any kind** — no QR token generation, QR check-in/verification, printed ticket, kiosk mode or public display board (explicitly deferred: `DEVELOPMENT_ROADMAP.md` Phase 6C, est. 24–40 h; D-10).
- External notifications (e-mail/SMS/push), scheduled reminders, notification preferences.
- Password reset by e-mail, MFA, account lockout beyond rate limiting.
- Appointments/time-slot booking, payments/billing, multi-tenant/multi-branch, customer self-service beyond tokens.
- Native mobile app / PWA installability & offline shell; i18n/RTL.
- Bulk CSV import, global audit-log export/view, data-retention/archival automation.
- Horizontal scaling: Redis Socket.IO adapter, shared rate-limit store, caching layer.
- Automated backups, monitoring/alerting stack.
- Requested academic filenames `REQUIREMENTS.md`, `UML_TRACEABILITY.md`, `IMPLEMENTATION_PLAN.md` (content equivalents exist under `UML_REQUIREMENTS.md`, `docs/QUEUEEASE_REQUIREMENT_TRACEABILITY.md`, `DEVELOPMENT_ROADMAP.md`).

---

## 4. Bugs and security concerns

### 4.1 Confirmed issues (reproduced/inspected in this review)

| Sev | Issue | Detail |
|---|---|---|
| High | **Lint gate fails** | Re-run today: **18 errors + 14 warnings, exit 1**. Errors are all `no-undef`: `e2e/global-setup.js` (`process`×2, `console`×2) and `server/scripts/soak-check.mjs` (`process`/`console`/`fetch`/`setTimeout`×14) because `eslint.config.js` grants Node globals only to `server/**/*.js`, `scripts/**`, root `*.js` — not `e2e/**` nor `*.mjs`. CI’s first step (`npm run lint`) therefore fails before any test runs. |
| High | **Production audit fails** | Re-run today: `npm audit --omit=dev` **exit 1 — 2 high-severity `ws` advisories** (GHSA-37g9-w4hg-h9qr) via `engine.io-client` ← `socket.io-client` (`client/package.json` `socket.io-client@^4.8.1`). `npm run verify` cannot pass until this is patched or formally risk-accepted; earlier guidance warned `audit fix --force` would downgrade to a breaking 4.2.0, so a non-breaking upgrade path must be chosen deliberately. |
| High | **Default E2E harness is destructive** | `e2e/global-setup.js` runs `setup-db.js --reset` with `NODE_ENV=development` against the **dev** database, hardcodes `cwd: 'E:/QueueEase'`, and `playwright.config.js` has no `webServer` block. Running `npm run test:e2e` as-is can wipe dev data and, with the dev global rate limiter active, historically produced failures (`Too many requests…`). Phase 5’s green runs used a temporary non-default harness instead. |
| Medium | **Intermittent HTTP 500 root cause unresolved** | Aged backend processes previously intermittently returned 500s (Phase 4 RCA). Phase 5 added correlation IDs + safe structured logs and a bounded soak script (150/150 and 60/60 post-idle ×200 passed), but explicitly did **not** prove the cause gone — recurrence would now merely be diagnosable. |
| Medium | **Refresh-cookie race residual** | Strict reuse=thed semantics are preserved server-side (no grace window). Client Web Locks + epoch guard cover normal multi-tab use, but a reload aborting an in-flight refresh response can still lose the rotated cookie and force re-login. Needs an explicit security decision if addressed. |
| Medium | **Demo/default credentials** | Seed ships public demo accounts (`README.md` §5, e.g. `Admin@123`) and `docker-compose.yml` defaults to weak DB passwords (`root`, `queueease_dev_password`) when env vars are unset. `JWT_SECRET` is correctly required (`:?`) in Compose. Deploying Compose defaults or the demo seed publicly would be a critical exposure. |
| Medium | **Working tree not releasable as-is** | `git status --short` shows many modified files (incl. `ci.yml`, `package-lock.json`) and numerous untracked review/audit documents. The “final” codebase is not yet a clean, committed, taggable release. |
| Low | **Documentation drift** | `docs/07_LIMITATIONS_AND_FUTURE_WORK.md` still claims JWT in `localStorage`, no refresh rotation, no migrations, no Docker, no E2E and “36 tests” — all contradicted by current code/tests (50). `README.md` highlights still say “36 integration tests” in places while its detail table says 44 (actual: 50). Older review files cite 45 tests. Misleading for examiners/deployers until reconciled. |
| Low | Legacy bearer compatibility | Access tokens **without** an `sid` claim (pre-session tokens) remain valid until expiry and bypass session revocation (`middleware/auth.js` lines 43–49, intentional compat). After the Phase 3 cutover this window should be closed for real deployments. |
| Low | Account enumeration / privacy notes | Registration returns `EMAIL_IN_USE` (acceptable UX, enumerable); staff/admin token serializers expose customer e-mail/phone to staff/admin roles by design; `trust proxy` + in-memory rate limiting assume a single trusted proxy/process. Helmet is used with `crossOriginResourcePolicy: cross-origin`; no strict CSP is defined in-app (TLS/WAF are external by design). |

### 4.2 Known limitations that are scope decisions, not bugs
No password-reset e-mail flow or MFA; no external notification gateway (in-app only); admin cannot call-next; queue “today” uses MySQL `CURDATE()` (server-local day) rather than a per-branch business timezone; estimated waits are heuristic (recent-average based); CSV reports are generated in memory (very large exports could pressure memory); timestamps are server-local, not UTC-normalised.

---

## 5. Test and build results

> Not re-executed in this inspection (would reset the test DB / overwrite `dist` — prohibited by the task constraints). Figures are the latest recorded Phase 5 results (2026-12-14/15, `docs/PHASE5_TEST_RESULTS.md`), cross-checked in this review by counting `it()`/`test()` definitions on disk; lint/audit were re-run read-only today.

| Check | Result | Source / notes |
|---|---|---|
| Backend Vitest integration (`npm test`, real MySQL, `queueease_test` reset+seeded by suite) | **PASS 50/50** (7 files, ~40 s) — 44 baseline preserved + 3 session + 3 observability | `auth` 6 · `session` 11 · `customer-token` 8 · `staff-workflow` 8 · `admin` 10 · `socket` 4 · `http-observability` 3. Covers auth/RBAC, refresh rotation & theft-revocation, device sessions, CSRF origin, token lifecycle incl. one-active-token guard & ownership isolation, staff FIFO/call/recall/skip/complete + pause/close guards, admin CRUD/settings/analytics/CSV, socket auth + queue/notification/status broadcasts, `X-Request-Id` + secret-free 5xx logging. |
| Frontend production build (`npm run build`) | **PASS** (last recorded 11.26 s; `client/dist` with vendor/charts/icons/realtime chunks present on disk) | Not re-run here (would overwrite `dist`). |
| Browser E2E (Playwright, Phase 5 safe method: fresh **test** DB per file, `NODE_ENV=test` backend, config without dev-reset globalSetup) | **45 passed + 1 skipped + 0 failed** (46 tests / 5 files) | `auth-session` 3/3 (0 refreshes logged-out; exactly 1 on reload; two-tab concurrent-safe) · `customer` 8 pass + 1 pre-existing conditional self-skip · `staff` 10/10 · `admin` 11/11 · `error-handling` 13/13. **Not** reproducible via the default config (see §4.1). |
| Lint (`npm run lint`) | **FAIL — exit 1, 18 errors + 14 warnings** | Re-run in this review. All errors are `no-undef` in `e2e/global-setup.js` and `server/scripts/soak-check.mjs` (§4.1). |
| Production dependency audit (`npm audit --omit=dev`) | **FAIL — exit 1, 2 high** (`ws` via `engine.io-client`/`socket.io-client`) | Re-run in this review. |
| Load/soak (`server/scripts/soak-check.mjs`) | PASS on recorded runs (150/150 ×200; 60/60 after 65 s idle ×200, dev backend) | Read-only endpoints only — **not** a concurrency stress test of token-create/call-next races. |
| CI (`.github/workflows/ci.yml`) | Defined (Node 22/24, MySQL 8.4 service: lint → test → build → audit) but **would currently fail at lint**, and later at audit; E2E excluded | Inspected only; no hosted run evidence in repo. |
| `npm run verify` (lint + test + build + audit) | **Cannot pass today** (lint + audit) | Composition of the two failures above. |

**Coverage gaps:** no client unit/component tests; no accessibility audit; no load/concurrency stress for queue contention; no forced socket-drop reconnect test; no CSV cell-level reconciliation; no Docker-runtime or backup/restore verification.

---

## 6. Deployment blockers

1. **Release gate red:** `npm run verify` fails on lint (18 `no-undef` errors) and on production audit (2 high `ws`). CI would fail identically.
2. **Unsafe default E2E harness** (dev-DB reset, manual servers, no `webServer`) — must be made test-DB-safe and deterministic before it can gate a release; it is also absent from CI.
3. **Unverified container path:** Dockerfile/Compose/Nginx exist but have never been executed end-to-end (Docker unavailable locally; no registry/host evidence). Entry-point DB setup/seed profile behaviour is unproven in containers.
4. **Secrets/seed hygiene:** public demo accounts and Compose weak-password defaults must be replaced (`db:setup:minimal` + `db:create-admin`, strong `JWT_SECRET`/DB passwords, `COOKIE_SECURE=true`, TLS terminated in front). Cookie security depends on correct proxy/`CLIENT_ORIGIN` configuration.
5. **Uncommitted working tree:** release must be cut from a clean, committed, tagged tree (current `git status` is dirty with many modified/untracked files).
6. **No ops evidence:** backup/restore never drilled; no TLS/host provisioning runbook executed; single-process Socket.IO + in-memory rate limiting constrain the topology to one instance (no Redis adapter/sticky sessions) until scaled deliberately.
7. **Unresolved intermittent-500 cause** in long-lived processes (observability improved, cause open) — monitor `X-Request-Id`-correlated 5xx logs after deploy.
8. **Doc drift** (stale limitations/test counts) must be reconciled before submission/handover so deployers/examiners are not misled.

**Non-blockers for a course/demo deployment:** the app itself runs correctly locally (backend 50/50 on real MySQL, build green, browser journeys green under the safe harness), serves the SPA in production mode, and has health/ready probes.

---

## 7. Recommended next steps (in order)

1. **Restore a green release gate:** extend `eslint.config.js` Node globals to `e2e/**/*.js` and `server/**/*.js|mjs` (or scope-ignore the soak script appropriately) → 0 lint errors; triage the 14 warnings. Resolve the `ws` high advisories via a tested non-breaking `socket.io`/`socket.io-client` upgrade (re-run `socket.test.js` + E2E) or record a time-boxed risk acceptance. Target: `npm run verify` exit 0.
2. **Make E2E deterministic & safe:** point global setup at `queueease_test` (never dev), add Playwright `webServer` blocks (API in `NODE_ENV=test` + Vite/preview), remove the hardcoded `E:/QueueEase` cwd, add an E2E job (with artifacts) to `.github/workflows/ci.yml`, require 46/46 (fix or productise the 1 conditional customer skip).
3. **Commit & tag the release:** clean working tree, reconcile docs (`docs/07_LIMITATIONS_AND_FUTURE_WORK.md`, `README.md` test counts 36→50, `INTEGRATION_STATUS.md` E2E status), then tag.
4. **Prove deployment:** run `docker compose up --build` end-to-end (minimal seed + `db:create-admin`), smoke login/token/call/analytics + socket via the published port, execute and document a backup/restore drill, set production secrets/TLS/HSTS policy expectations in `docs/09_OPERATIONS.md`.
5. **Close session debt:** drop legacy no-`sid` bearer acceptance for production builds (or document its expiry), and make an explicit decision on a refresh grace window vs. current strict-theft semantics.
6. **Investigate the intermittent 500s** using the new correlation-id logs under a long soak (incl. idle-eviction timing), fix root cause or bound it with pool/restart policy.
7. **Verification depth:** accessibility pass (axe in E2E + keyboard pass), concurrency stress (parallel token-create one-active invariant; parallel call-next on one counter), forced-disconnect socket reconnect test, CSV cell reconciliation, Docker-in-CI smoke job.
8. **Only after the gate is green — optional product expansion** (per roadmap): provider-agnostic notifications (e-mail/SMS/push + scheduled near-turn reminders), QR token link / display board / kiosk (Phase 6C), Redis-backed scaling, predictive analytics — each as its own scoped phase with tests.

---

## 8. Summary

QueueEase’s approved scope is implemented end-to-end: customers generate and track tokens in real time, staff serve assigned counters through a locked, audited five-state lifecycle, admins govern queues/users/services/counters/settings and export reports — all on a migrated, transactional MySQL schema with modern session security (rotating HttpOnly refresh tokens, in-memory access tokens) and JWT-authenticated Socket.IO, including **real-time in-app customer notifications** and **operational (not advanced/predictive) analytics**. **QR token generation does not exist** (deliberately out of scope). Backend integration tests pass 50/50 and the production build and browser journeys are green on record, but the project is **not yet deployment-ready**: lint and the production audit fail, the default E2E harness is unsafe, Docker hasn't been executed, and the tree is uncommitted. Fix the release gate and harness first; new features last.

*Inspection-only review — no source files were modified and the database was not touched in producing this document (this file itself is the single requested deliverable).*
