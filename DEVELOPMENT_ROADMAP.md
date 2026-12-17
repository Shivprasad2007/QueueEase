# QueueEase — Development Roadmap

**Project:** QueueEase — Digital Token Generation and Queue Management System  
**Prepared:** 1 December 2026  
**Status:** **Approved — Option B (Production-ready). Implementation in progress.**  
**Approval record:** `docs/DECISIONS.md`  
**Companion documents:** `PROJECT_ANALYSIS.md` (what exists) · `UML_REQUIREMENTS.md` (what the diagrams require)

---

## 0. How to read this roadmap

This roadmap is deliberately **additive**. It preserves the working QueueEase application and plans changes around it.

Three labels are used throughout:

| Label | Meaning |
|-------|---------|
| **UML** | Traceable to one of the seven supplied diagrams. See `UML_REQUIREMENTS.md`. |
| **SUP** | A supporting engineering/product decision that is **not** in the UML. See `UML_REQUIREMENTS.md` §12. |
| **OPT** | Optional expansion. Requires a separate scope decision; never assumed. |

**Estimate assumptions**

- Ideal engineering hours for one developer who already knows this codebase.
- Excludes review meetings, university paperwork, waiting for credentials, and deployment approvals.
- Add **20–30% buffer** for calendar planning.
- Estimates are ranges, not commitments.
- A “day” means roughly 6 productive hours.

**Hard guardrails**

1. Do not rewrite the application. Keep the React + Express + MySQL + Socket.IO modular monolith.
2. Keep the five token states exactly: `WAITING`, `CALLED`, `COMPLETED`, `CANCELLED`, `SKIPPED`.
3. Keep the existing 36 integration tests green after every phase.
4. Make additive changes first. Modify existing files only when the phase explicitly requires it.
5. Do not invent UML requirements. Items marked **[I]**, **[C]** or **[X]** in `UML_REQUIREMENTS.md` need owner confirmation.
6. No optional product feature starts without an explicit scope approval.
7. No application source is touched until the approval checkpoint in §10 is cleared.

---

## 1. Verified baseline

### 1.1 Evidence reproduced on 1 December 2026

| Check | Result | Evidence |
|-------|--------|----------|
| Production client build | **PASS** | 2,137 modules transformed in 29.28 s |
| Integration tests | **PASS** | 5 files, **36/36 tests**, 57.22 s |
| Production dependency audit | **PASS** | `npm audit --omit=dev` reported 0 vulnerabilities |
| MySQL connectivity | **PASS** | MySQL 8.4.13 LTS reachable on port 3307 |
| Schema presence | **PASS** | 9 base tables in the development database |
| Seed data | **PASS** | 6 users, 4 services, 4 counters, 4 staff assignments, 5 settings |
| Runtime data | **EMPTY** | 0 tokens, queues, notifications, history at inspection time |
| Repository state | **CLEAN + DOCS** | One commit `5260e69`; only the new root analysis documents are untracked |

### 1.2 What the baseline proves

- Authentication, role guards, customer token creation, staff call/complete/skip, admin governance, analytics, CSV reports, notifications and realtime events are exercised against a real MySQL database.
- The production bundle builds.
- The schema is internally consistent on the five-state lifecycle.
- The existing tests are a credible regression gate for additive work.

### 1.3 What the baseline does **not** prove

These are verification gaps, not known defects:

- No browser-level automation; React interactions are not exercised end-to-end.
- No accessibility audit.
- No load, soak or failure-injection test.
- No forced Socket.IO disconnect/recovery test.
- No migration test from an older schema.
- No CI pipeline; results depend on a local run.
- No proof that the deployment diagram is physically realized.

### 1.4 Baseline preservation actions

Before any code change:

1. Commit the three root documents (`PROJECT_ANALYSIS.md`, `UML_REQUIREMENTS.md`, `DEVELOPMENT_ROADMAP.md`).
2. Tag the current state, for example `v1.0.0-baseline-36-tests`.
3. Record the test/build evidence in the tag annotation or `PROGRESS.md`.
4. Keep `KILO_REVIEW.md` as historical input unless the owner asks to remove it.

This gives a clean rollback point if a later phase regresses behaviour.

---

## 2. Reuse inventory — what we keep

The existing code is the main schedule saving. Rebuilding it would consume most of the project budget.

| Asset | Decision | Approx. reuse | Change risk if touched |
|-------|----------|--------------:|------------------------|
| `server/src/services/queue.service.js` state machine | **Keep as the core domain** | 95% | High — token invariants, locking, history |
| `server/db/schema.sql` + `seed.sql` | **Keep as baseline; wrap in migrations** | 90% | High — data integrity, FK order |
| Auth stack (`auth.service`, JWT middleware, guards) | **Keep; extend with refresh rotation** | 80% | High — can break every route |
| Admin service/routes | **Keep; add only approved endpoints** | 95% | Medium |
| Staff service/routes | **Keep** | 98% | Medium |
| Customer service/routes | **Keep** | 98% | Medium |
| Validation schemas (Zod) | **Keep; add new schemas** | 90% | Medium |
| Realtime gateway (`socket/index.js`) | **Keep; test recovery** | 90% | Medium |
| `notification.service`, `analytics.service`, `report.service` | **Keep** | 95% | Low |
| React design system (`client/src/components/ui`) | **Keep for all new screens** | 100% | Low |
| Layouts, route guards, contexts | **Keep; adjust auth context only in Phase 3** | 85% | Medium |
| `useLiveData` + Socket context | **Keep; add recovery tests** | 95% | Low |
| 36 integration tests | **Keep as regression gate** | 100% | Low |
| Docs `00`–`08` | **Keep as detailed appendix** | 100% | Low |
| Dead exports listed in `PROJECT_ANALYSIS.md` §8.4 | **Leave untouched this phase** | — | Low |

**Practical conclusion:** roughly **70–85% of the current codebase can remain unchanged** through the recommended path. Most new work is tests, CI, migrations, adapters and documentation — not replacement.

---

## 3. Target architecture

### 3.1 Recommended shape

```
Customer / Staff / Admin browser
        |
        | HTTPS + WSS
        v
Reverse proxy (TLS, compression, security headers)  [optional but recommended for hosting]
        |
        v
One Node.js process
  Express routes -> Zod -> controllers -> services -> SQL
  Auth | Queue | Admin | Notification adapter | Reports
  Socket.IO gateway
        |
        v
MySQL 8 (source of truth)
  9 tables + token_history (+ refresh_tokens after Phase 3)
        |
        +--> optional future: outbox/job worker for e-mail/SMS/push
```

### 3.2 Architecture decisions

| Decision | Choice | Reason |
|----------|--------|--------|
| Application style | Modular monolith | Working, tested, simple; the deployment diagram is satisfied logically |
| Database access | Raw SQL + `mysql2`, transactions, row locks | Correct and parameterized; no ORM migration needed |
| Schema evolution | Versioned SQL migrations after Phase 2 | Prevents drift; keeps raw SQL |
| Authentication | JWT access token + rotating refresh token | Fixes the main security gap without redesign |
| Realtime | Keep Socket.IO; Redis adapter only if scaling | Single process is sufficient for the course |
| Notifications | In-app now; provider adapter + outbox later | Preserves existing behaviour |
| Mobile | Responsive web now; PWA first if required | Reuses the React UI |
| Testing | Integration tests + browser E2E + load checks | Protects behaviour and UI |
| Deployment | Docker Compose for reproducibility | Evaluation and demo become deterministic |

### 3.3 Scope boundary

| Layer | In scope now | Explicitly out of scope unless approved |
|-------|--------------|------------------------------------------|
| UML functional core | All 17 use cases and 5 states, as already implemented | New UML actors, new states |
| Engineering | CI, migrations, Docker, E2E, security hardening | Microservice split |
| Product | In-app notifications, responsive web, CSV reports | Payments, appointments, multi-tenant, native app, external SMS/e-mail |

The literal deployment diagram (mobile app + external notification gateway + separate services) is treated as **logical modules** unless the owner confirms physical separation is required. See §10, decision D-2.

---

## 4. Roadmap overview

| Phase | Outcome | Effort (ideal h) | Depends on | Risk |
|-------|---------|-----------------:|------------|------|
| **0** | Approval, decisions, baseline freeze | 3 | Owner | Low |
| **1** | CI, lint, env template, verification command | 14 | 0 | Low |
| **2** | Migrations, seed split, Docker, operations | 26 | 1 | Medium |
| **3** | Refresh-token rotation, revocation, CSP | 30 | 1, 2 | High |
| **4** | Browser E2E, accessibility, load/concurrency | 26 | 1, 2 | Medium |
| **5** | UML/deliverable alignment and decisions | 10 (+10 optional) | 0 | Low |
| **6** | Optional product expansion | 60–140+ | 2, 3, 4 + approval | Medium–high |
| **7** | Release readiness and go/no-go | 10 | 1–4 | Medium |

**Critical path:** `0 -> 1 -> 2 -> 3 -> 4 -> 7`  
**Parallel track:** Phase 5 documentation can run alongside Phase 2 or 3.  
**Do not start Phase 3 before Phase 1** — auth changes without CI are the highest-risk combination in this project.

### 4.1 Delivery profiles

| Profile | Phases | Approx. effort | Best for |
|---------|--------|---------------:|----------|
| **A. Minimum credible** | 0, 1, lean 2, critical-path 4 | **45–55 h** | VTU submission polish with a defensible verification story |
| **B. Production-ready (recommended)** | 0–4, 7 | **100–115 h** | A system that can be hosted and operated responsibly |
| **C. UML/deliverable first** | 0, 1, 2, 5, lean 4 | **60–75 h** | Rubric compliance is the priority |
| **D. Product expansion** | B + selected Phase 6 bundles | **160 h+** | Only if the product goal goes beyond the course |

Profile B is the recommended default because it closes the real risks without gambling the working baseline. Profile A remains valid if time is tight; it deliberately accepts the session-storage limitation.

---

## 5. Phase details

### Phase 0 — Approval, decisions and baseline freeze

**Goal:** turn this proposal into an approved scope and a clean rollback point.

| ID | Task | Touchpoints | Output |
|----|------|-------------|--------|
| P0-1 | Confirm the delivery profile and the decisions in §10 | Owner + this document | Signed-off scope |
| P0-2 | Record decisions in a short decision log | `docs/DECISIONS.md` (new) | ADR-style record |
| P0-3 | Commit the analysis documents | Root `*.md` | Clean history |
| P0-4 | Tag the tested baseline | Git tag | `v1.0.0-baseline-36-tests` |
| P0-5 | Create the backlog from approved phases | Issue tracker or `PROGRESS.md` | Ordered task list |
| P0-6 | Document the local MySQL port (3307) vs CI port (3306) explicitly | `README.md`, `.env.example` | No setup ambiguity |

**Exit criteria**

- Owner approves a profile in writing.
- Baseline tag exists.
- Decisions D-1 to D-7 in §10 are answered or explicitly deferred.
- No application source changed.

**Estimate:** 3 h.  
**Rollback:** none needed; this phase is documentation and tagging only.

---

### Phase 1 — Verification harness and CI

**Goal:** make “it works” reproducible on every change, not dependent on one local machine.

| ID | Task | Touchpoints | Acceptance |
|----|------|-------------|------------|
| P1-1 | Audit and complete the existing environment template | `server/.env.example`, `client/.env.example` | Every variable in `env.js` documented; the local 3307 vs default 3306 difference explained; no real secrets |
| P1-2 | Add ESLint flat config for server and client | `eslint.config.js`, workspace scripts | `npm run lint` passes on current code or has a documented baseline waiver |
| P1-3 | Add root verification command | root `package.json` | `npm run verify` runs lint, tests, build, audit |
| P1-4 | Add GitHub Actions CI with a MySQL 8.4 service | `.github/workflows/ci.yml` | Install, test, build, audit on push/PR |
| P1-5 | Add coverage reporting to the existing Vitest config | `server/vitest.config.js`, CI artifact | Coverage visible; no arbitrary failure threshold at first |
| P1-6 | Add dependency update/audit cadence | Dependabot config or documented schedule | Security updates are not ad hoc |
| P1-7 | Correct setup documentation | `README.md` | Fresh-clone path works on Windows and Linux |

**CI stages**

1. Checkout and Node setup (match `engines`: Node >= 22.12; test on 22 LTS and optionally 24).
2. `npm ci`.
3. Start MySQL 8.4 service with a `queueease_test` database.
4. Write CI-only `.env.test` from repository secrets/variables.
5. `npm test` (36 tests must stay green).
6. `npm run build`.
7. `npm audit --omit=dev`.

**Exit criteria**

- CI is green on the baseline commit.
- A deliberately broken test fails CI.
- `npm run verify` succeeds locally.
- README quickstart is accurate, including port 3307 for the local database.

**Estimate:** 14 h.  
**Rollback:** CI and lint are additive; remove the workflow if needed without touching runtime code.

---

### Phase 2 — Data and deployment reproducibility

**Goal:** make schema changes safe and the whole system startable from a clean machine.

| ID | Task | Touchpoints | Acceptance |
|----|------|-------------|------------|
| P2-1 | Add a lightweight SQL migration runner | `server/scripts/migrate.js`, `server/db/migrations/` | Applies pending migrations transactionally; records version + checksum |
| P2-2 | Create the baseline migration from the current schema | `0001_baseline.sql` | Fresh database built only from migrations matches `schema.sql` table-for-table |
| P2-3 | Split demo seed from minimal/production seed | `server/db/seed.demo.sql`, `seed.minimal.sql` | Demo accounts are opt-in via an explicit command |
| P2-4 | Add Dockerfile and Compose stack | `Dockerfile`, `docker-compose.yml`, `.dockerignore` | `docker compose up` starts API + MySQL; healthchecks pass |
| P2-5 | Add a reverse-proxy sample | `deploy/nginx.conf` or `deploy/Caddyfile` | HTTPS termination, WebSocket upgrade, API routing documented |
| P2-6 | Add graceful shutdown and readiness | `server/src/server.js`, `server/src/app.js` | SIGTERM closes HTTP + Socket.IO + DB pool; readiness reports DB state |
| P2-7 | Write the backup/restore runbook and test it | Extend `docs/08_DEPLOYMENT_GUIDE.md` or add `docs/09_OPERATIONS.md` | A restore into a scratch database succeeds |
| P2-8 | Decide the business-date policy | `queue.service.js`, `schema.sql`, config | “Today” is deterministic; default timezone documented; no silent server-local drift |

**Migration design constraints**

- Keep `schema.sql` as the readable reference; migrations become the executable source of truth after the baseline.
- Never edit an applied migration. Add a new one.
- Each migration runs in a transaction where MySQL DDL allows it; document exceptions.
- The runner must refuse to run against a non-test database when invoked by tests.
- Seed data must never overwrite real users by default.

**Exit criteria**

- Empty database -> migrations -> seed -> app starts.
- Existing baseline database -> migrations -> no destructive change.
- `docker compose up` works on a clean machine.
- Tests still pass against the migrated schema.
- Backup and restore are demonstrated, not just described.

**Estimate:** 26 h.  
**Rollback:** keep the pre-migration SQL dump; every migration has a documented reverse or a restore path.

---

### Phase 3 — Session security and revocation

**Goal:** remove the long-lived token from `localStorage` and make sessions revocable, without breaking the working API.

This is the highest-risk phase. It must follow Phase 1 (CI) and Phase 2 (migrations).

| ID | Task | Touchpoints | Acceptance |
|----|------|-------------|------------|
| P3-1 | Write a short auth threat model and migration plan | `docs/SECURITY.md` (new) | XSS, CSRF, token theft, reuse and logout are addressed |
| P3-2 | Add `refresh_tokens` migration | `server/db/migrations/0002_refresh_tokens.sql` | Stores hashed token, user, family, device metadata, expiry, revocation |
| P3-3 | Implement refresh-token service | `server/src/services/auth.service.js` or new `session.service.js` | Issue, rotate, revoke, detect reuse, revoke family |
| P3-4 | Add auth endpoints | `server/src/routes/auth.routes.js`, controller | `POST /api/auth/refresh`, `POST /api/auth/logout`, optional session list/revoke |
| P3-5 | Configure the refresh cookie safely | `server/src/controllers/auth.controller.js` | `HttpOnly`, `Secure` in production, `SameSite`, narrow path, sensible lifetime |
| P3-6 | Add CSRF/origin protection for cookie use | `server/src/app.js`, middleware | Refresh/logout reject cross-site requests; API still uses bearer access tokens |
| P3-7 | Move the frontend to in-memory access tokens | `client/src/lib/api.js`, `client/src/context/AuthContext.jsx` | No token in `localStorage`; silent refresh on load; logout clears server session |
| P3-8 | Keep a compatibility path | auth response and middleware | Existing clients/tests can still receive an access token; no forced big-bang break |
| P3-9 | Harden headers | `server/src/app.js` | CSP in Report-Only first, then enforced; HSTS only behind HTTPS |
| P3-10 | Add security regression tests | `server/test/auth.test.js`, new session tests | Rotation, reuse detection, revocation, expiry, deactivated user, logout |

**Explicitly not in Phase 3**

- Password reset by e-mail (needs an e-mail provider; Phase 6).
- MFA (not required by the UML; optional later).
- A full identity-provider migration.

**Compatibility rule**

The current login response includes `data.token`. Keep that field during the transition so the 36 existing tests and any demo client keep working. The frontend switches to memory + refresh, but the server does not remove the legacy field until a later approved cleanup.

**Exit criteria**

- Access token lifetime is short and configurable.
- Refresh token is rotated on every use; reuse revokes the family.
- Logout revokes the current session.
- Deactivating a user invalidates refresh and access paths as designed.
- No JWT remains in `localStorage` after the frontend migration.
- CSP is enforced with no broken critical page.
- All prior tests plus new session tests pass in CI.

**Estimate:** 30 h.  
**Rollback:** feature flag `AUTH_REFRESH_ENABLED` (default off until verified). Legacy bearer login stays available. Restore the pre-phase database dump if the refresh table migration must be reversed.

---

### Phase 4 — Browser E2E, accessibility and performance

**Goal:** prove the actual UI and the contention behaviour, not just the API.

| ID | Task | Touchpoints | Acceptance |
|----|------|-------------|------------|
| P4-1 | Add Playwright and a deterministic test environment | `e2e/`, root scripts, CI | One command starts API + built client against the test DB |
| P4-2 | Cover the critical customer path | `e2e/customer.spec.js` | Register/login, view services, generate token, see position, cancel while waiting |
| P4-3 | Cover the critical staff path | `e2e/staff.spec.js` | Assigned counter only, call next, recall, skip, complete |
| P4-4 | Cover the critical admin path | `e2e/admin.spec.js` | Pause/close queue, cancel waiting token, export a report, change a setting |
| P4-5 | Add E2E to CI | `.github/workflows/ci.yml` | E2E runs on pull requests; artifacts captured on failure |
| P4-6 | Add automated accessibility checks | Playwright + axe | No critical violations on login, customer, staff and admin pages |
| P4-7 | Add load scenarios | `load/` with k6 | Token creation, queue snapshot and call-next contention measured with thresholds |
| P4-8 | Test socket recovery | `server/test/socket.test.js` or E2E | Forced disconnect reconnects and resumes queue updates |
| P4-9 | Add concurrency correctness tests | server integration tests | Parallel token creation never duplicates numbers; one active token per customer/queue holds |

**Suggested load thresholds (to confirm with the owner)**

- 50 concurrent customers generating tokens: zero duplicate token numbers, p95 < 1 s on local hardware.
- 20 staff calling next concurrently: no double-call of the same token, no counter with two active calls.
- Queue snapshot under 200 waiting tokens: p95 < 500 ms.

These are engineering targets, not UML requirements.

**Exit criteria**

- Critical E2E paths pass in CI.
- Accessibility report has no critical issues.
- Load results are recorded with hardware and dataset noted.
- Concurrency invariants are demonstrated under parallel requests.

**Estimate:** 26 h.  
**Rollback:** E2E/load suites are additive. If flaky, quarantine with an issue rather than weakening assertions silently.

---

### Phase 5 — UML and deliverable alignment

**Goal:** close the documentation/rubric gaps without inventing behaviour.

| ID | Task | Touchpoints | Acceptance |
|----|------|-------------|------------|
| P5-1 | Confirm whether a Collaboration Diagram is required | Owner/rubric | Written answer |
| P5-2 | If required, derive a Collaboration Diagram from the supplied Sequence + Component diagrams | `UML_Diagrams/collaboration.*` | Clearly labelled “derived from supplied diagrams”; no new runtime claims |
| P5-3 | Write the deployment mapping note | `docs/DEPLOYMENT_MAPPING.md` (new) | Each deployment node maps to a real component or a documented logical equivalent |
| P5-4 | Decide admin call-next | Owner + code task if approved | Either documented as staff-only refinement or implemented behind an admin endpoint |
| P5-5 | Decide mobile/PWA expectation | Owner | Responsive web accepted, or PWA added to Phase 6 |
| P5-6 | Confirm diagram provenance | Owner + `UML_Diagrams/README.txt` | Submission ownership question answered |
| P5-7 | Refresh the traceability matrix | `UML_REQUIREMENTS.md` §13 | Every UML requirement has a final status |

**Important:** a Collaboration Diagram, if needed, is a **document derived from the supplied diagrams**. It must not be presented as an original UML artifact, and it must not introduce new behaviour.

**Exit criteria**

- Rubric checklist is complete.
- Every deviation is documented with its reason.
- No requirement is marked “implemented” without evidence.

**Estimate:** 10 h documentation; add ~10 h if a Collaboration Diagram and an admin call-next override are both approved.  
**Rollback:** documentation only.

---

### Phase 6 — Optional product expansion (only with separate approval)

Do **not** start this phase as a block. Choose individual bundles.

| Bundle | Scope | Effort | Dependency / warning |
|--------|-------|-------:|----------------------|
| **6A** Notification adapter + outbox | E-mail/SMS/push behind an interface, retries, delivery status | 24–40 h | Needs provider credentials; keep in-app as default |
| **6B** PWA | Installable shell, offline page, update prompt | 12–20 h | Only if mobile expectation requires it |
| **6C** QR / kiosk / public display | QR token link, kiosk mode, display board | 24–40 h | New UI surfaces; not in UML |
| **6D** Appointments | Slot capacity, booking, check-in-to-token | 40–60 h | New domain model; not in UML |
| **6E** Payments | Fee capture, receipt, provider sandbox | 40–80 h | External provider, compliance, reconciliation |
| **6F** Multi-tenant | Organisations, branches, scoped queries, branding | 80–160 h | Cross-cutting; touches every query and test |
| **6G** i18n and formal accessibility | Locale framework, RTL, WCAG remediation | 20–40 h | Broad UI change |
| **6H** Role granularity | Supervisor/report-viewer roles, admin call-next | 8–16 h | Must not contradict the single UML actor without documentation |
| **6I** Observability | Structured logs, request IDs, metrics, tracing | 16–24 h | Operational value; can precede Phase 7 |

Each bundle needs its own acceptance criteria before work begins. Bundles 6D–6F are product changes, not UML completion.

---

### Phase 7 — Release readiness

**Goal:** make the approved system safe to demonstrate or host.

| ID | Task | Acceptance |
|----|------|------------|
| P7-1 | Remove or rotate public demo credentials | No default password works in the target environment |
| P7-2 | Configure secrets, TLS, CORS and CSP | Production config reviewed; no secret in git |
| P7-3 | Enable backups, monitoring and alerts | Restore drill passed; health and error alerts reach a human |
| P7-4 | Write the operations runbook | Start, stop, migrate, restore, rotate secrets, rollback |
| P7-5 | Run the full regression gate | 36+ integration tests, E2E, build, audit, load smoke |
| P7-6 | Hold a go/no-go review | Checklist signed; known limitations accepted |

**Go/no-go checklist**

- [ ] CI green on the release commit.
- [ ] Integration tests and critical E2E pass.
- [ ] Production build succeeds.
- [ ] `npm audit --omit=dev` has no high/critical findings.
- [ ] Database migration and restore have been rehearsed.
- [ ] Demo credentials removed or rotated.
- [ ] TLS and security headers verified.
- [ ] Backups and alerts verified.
- [ ] UML deviations documented and accepted.
- [ ] Owner signs the release decision.

**Estimate:** 10 h (excluding hosting/provider costs).  
**Rollback:** keep the previous tagged release and database dump; document the reverse migration path.

---

## 6. Traceability to UML requirements

This table shows that the roadmap completes the existing UML scope rather than inventing a new product.

| UML requirement | Current status | Roadmap action |
|-----------------|----------------|----------------|
| UML-01 to UML-04 registration, login, auth, profile | Implemented and tested | Phase 3 hardens session handling only |
| UML-05 to UML-08 services, selection, token, status/wait | Implemented and tested | Phase 4 adds browser E2E |
| UML-09 cancel while waiting | Implemented and tested | Phase 4 E2E; no rule change |
| UML-10 notifications | Implemented in-app and tested | Phase 6A optional external adapter |
| UML-11 to UML-16 admin/staff management, queue, status, reports | Implemented and tested | Phase 4 E2E; P5-4 decides admin call-next |
| UML-17/UML-18 five states and six transitions | Implemented and tested | **No change**; five states are fixed |
| UML-19 FIFO and waiting count | Implemented and tested | Phase 4 concurrency/load proof |
| UML-20 to UML-22 multiplicities | Enforced by schema | No change |
| UML-23 components | Realized as logical modules | Phase 5 deployment mapping note |
| UML-24 deployment nodes | Partially realized (web, monolith, in-app) | Phase 5 decision; optional Phase 6B/6A |
| UML-25 Admin inherits User | Realized as one table + role | No change |
| UML-26/UML-27 service-queue-counter mapping | Implemented with documented composition interpretation | Phase 5 documents the mapping |
| UML-28 token numbering | Implemented under lock | Phase 4 concurrency proof |
| UML-29 authenticated session | Implemented with JWT; limited revocation | Phase 3 refresh rotation |
| UML-30 lifecycle persistence | Implemented with status + history | No change |

**Conclusion:** every UML-derived requirement is already covered functionally. The roadmap is primarily about **proof, security, reproducibility and documented fidelity** — not about building missing core features.

---

## 7. Estimates and scenarios

### 7.1 Phase estimate summary

| Phase | Low (h) | High (h) | Calendar at ~6 h/day |
|-------|--------:|---------:|---------------------:|
| 0 | 2 | 4 | 0.5 day |
| 1 | 12 | 16 | 2–3 days |
| 2 | 22 | 30 | 4–5 days |
| 3 | 26 | 34 | 4–6 days |
| 4 | 22 | 30 | 4–5 days |
| 5 | 8 | 20 | 1.5–3.5 days |
| 6 | 60+ | 140+ | 10–24+ days |
| 7 | 8 | 12 | 1.5–2 days |

### 7.2 Scenario comparison

| Scenario | Included | Effort | Trade-off |
|----------|----------|-------:|-----------|
| **A. Minimum credible** | 0, 1, lean 2 (migrations + Compose), critical E2E only | **45–55 h** | Strong submission evidence; accepts localStorage/revocation risk |
| **B. Production-ready (recommended)** | 0–4 + 7 | **100–115 h** | Closes security, reproducibility, UI and concurrency gaps |
| **C. UML-first** | 0, 1, 2, 5, lean 4 | **60–75 h** | Best rubric alignment; security risk remains |
| **D. Expansion** | B + selected 6 bundles | **160 h+** | Only if product goals exceed the course |

### 7.3 Suggested scheduling

1. **Week 1:** Phase 0 + Phase 1. Freeze the baseline; make CI green.
2. **Week 2:** Phase 2. Migrations and Docker; prove a clean install.
3. **Week 3:** Phase 3. Auth hardening behind a flag; keep legacy compatibility.
4. **Week 4:** Phase 4. E2E, accessibility, load and concurrency.
5. **Week 5:** Phase 5 + Phase 7. Documentation fidelity and release gate.
6. **Later:** Phase 6 bundles only after a separate scope decision.

This is a planning suggestion, not a deadline commitment.

---

## 8. Testing and quality strategy

### 8.1 Test layers

| Layer | Purpose | Current | Target |
|-------|---------|--------:|--------|
| Static | Catch style and obvious defects | None | ESLint on server + client |
| Unit | Pure helpers and state rules | Mostly covered indirectly | Add focused tests where logic is pure |
| Integration/API | Business rules, roles, SQL, transactions | **36 tests** | Keep and extend |
| Realtime | Handshake, rooms, events | 4 tests | Add recovery test |
| Browser E2E | Real UI journeys | None | Playwright critical paths |
| Accessibility | Automated WCAG checks | None | axe on key pages |
| Load/concurrency | Contention and throughput | None | k6 scenarios + parallel API tests |
| Security | Auth/session abuse cases | Partial | Rotation, reuse, revocation, CSP checks |

### 8.2 Environments

| Environment | Database | Port | Purpose |
|-------------|----------|-----:|---------|
| Local development | `queueease` | 3307 | Manual demo and development |
| Local/CI tests | `queueease_test` | 3307 local / 3306 CI | Destructive integration tests only |
| E2E | Dedicated test database | Isolated | Deterministic seeded journeys |
| Production | Managed MySQL | 3306/TLS | Real data; demo seed forbidden |

**Safety rule:** the test harness must continue to refuse any database whose name does not contain `test`. This guard already exists in `server/test/helpers.js`; do not weaken it.

### 8.3 Quality gates

A change is mergeable only when:

1. `npm run lint` passes.
2. `npm test` passes with no skipped critical tests.
3. `npm run build` succeeds.
4. `npm audit --omit=dev` has no new high/critical finding.
5. New behaviour has a test at the appropriate layer.
6. Database changes include a migration and a rollback/restore note.
7. API changes update the relevant docs and, if UML-facing, the traceability matrix.
8. No secret, demo credential or real personal data is committed.

### 8.4 Coverage policy

Do not chase a vanity percentage. Use coverage to find untested critical paths:

- `queue.service` state transitions and locking: high priority.
- `auth.service` and session rotation: high priority.
- `admin.service` destructive/protected operations: high priority.
- Controllers and trivial mappers: lower priority.
- Generated/build files: excluded.

Start by publishing coverage, then set a floor that the current suite already meets. Raise it only for new critical modules.

---

## 9. Risk register for execution

| ID | Risk | Phase | Likelihood | Impact | Mitigation |
|----|------|-------|-----------|--------|------------|
| RR-01 | Auth refactor breaks all routes | 3 | Medium | High | Feature flag, compatibility token, CI first, staged frontend switch |
| RR-02 | Migration corrupts existing data | 2 | Low | High | Backup before apply, transaction where possible, restore drill |
| RR-03 | Docker/CI MySQL version differs from local | 2 | Medium | Medium | Pin MySQL 8.4; test both 3306 and 3307; document |
| RR-04 | E2E tests are flaky and lose trust | 4 | Medium | Medium | Deterministic seed, explicit waits, isolation, quarantine policy |
| RR-05 | Scope creep into payments/appointments | 6 | High | High | Separate approval per bundle; no implicit inclusion |
| RR-06 | “Production-ready” claim outruns evidence | 7 | Medium | High | Go/no-go checklist; do not mark done without test evidence |
| RR-07 | Deployment diagram fidelity disputed | 5 | Medium | Medium | Written mapping; owner confirms logical vs physical |
| RR-08 | Missing Collaboration Diagram affects marks | 5 | Medium | Medium | Confirm rubric early; derive only if required |
| RR-09 | Demo credentials reach a public host | 7 | Medium | High | Remove/rotate in release checklist; secret scan |
| RR-10 | Socket scaling limits appear under load | 4/6 | Low now | Medium | Measure first; Redis adapter only if needed |
| RR-11 | Time-zone day boundary causes wrong queue | 2 | Low | Medium | Explicit business-date policy and test |
| RR-12 | Documentation drifts from code | All | Medium | Low | Update root docs + `docs/` in the same change |
| RR-13 | Working tree loses the baseline | 0 | Low | High | Commit + tag + verified test run before changes |

---

## 10. Decisions required and approval options

### 10.1 Decisions

| ID | Question | Recommended default | Why |
|----|----------|---------------------|-----|
| D-1 | Primary goal: submission polish, production readiness, or expansion? | **Production readiness (Profile B)** | Closes the real risks without changing the product scope |
| D-2 | Must the deployment diagram be physically realized? | **No — logical modules accepted** | Keeps the tested monolith; physical split adds cost without course value |
| D-3 | Is a Collaboration Diagram required? | **Confirm with rubric; derive only if required** | Do not invent a deliverable |
| D-4 | Keep the five UML token states? | **Yes — five states fixed** | Matches class + state chart; no `SERVING`/`NO_SHOW` |
| D-5 | Must ADMIN be able to call next at a counter? | **Document as staff-only refinement** unless rubric says otherwise | Matches least privilege; avoids a new endpoint nobody needs |
| D-6 | Are in-app notifications sufficient? | **Yes for now**; external gateway is Phase 6A | Avoids paid/credentialed providers in the core scope |
| D-7 | Is responsive web sufficient, or is mobile/PWA required? | **Responsive web now**; PWA only if required | Reuses the UI; native app is expensive |
| D-8 | May existing application files be modified? | **Yes, additively and with tests**, per approved phase | Some work (auth, migrations) cannot be purely additive |
| D-9 | Deployment target? | **Local demo first; then a single hosted instance** | Determines TLS, secrets, backups and rate limiting |
| D-10 | Are appointments/payments/multi-tenant in scope? | **No** unless explicitly added | Not in the seven diagrams |

### 10.2 Approval options

Choose one. A reply such as **“Approve Option B, D-2 logical, D-4 five states”** is enough.

| Option | Meaning | Starts with |
|--------|---------|-------------|
| **Option A — Minimum credible** | Submission-focused verification; accept session-storage risk | Phase 0, 1, lean 2, critical E2E |
| **Option B — Production-ready (recommended)** | Full hardening and release gate | Phase 0 -> 1 -> 2 -> 3 -> 4 -> 7 |
| **Option C — UML-first** | Documentation/rubric fidelity first | Phase 0, 1, 2, 5, lean 4 |
| **Option D — Expansion** | B plus named Phase 6 bundles | B, then approved bundles only |
| **Option E — Documents only** | No code; finalize analysis and stop | No implementation |

### 10.3 What happens immediately after approval

If Option B is approved, the first working session is:

1. Create the decision log and commit the three root documents.
2. Tag `v1.0.0-baseline-36-tests` after re-running `npm test` and `npm run build`.
3. Add `server/.env.example`, ESLint and the root `verify` script.
4. Add the GitHub Actions workflow with a MySQL 8.4 service.
5. Prove CI is green on the untouched application before changing any feature code.

No auth, schema or UI behaviour changes happen in that first session.

### 10.4 What will **not** happen without explicit approval

- Rewriting the React or Express application.
- Adding `SERVING`, `NO_SHOW` or any sixth token state.
- Splitting the monolith into microservices.
- Adding payments, appointments, multi-tenant, kiosk or a native mobile app.
- Deleting the unused exports listed in `PROJECT_ANALYSIS.md` §8.4.
- Removing or rotating demo credentials before the release phase.
- Presenting an inferred diagram/message as exact UML.
- Declaring the system “production-ready” without the Phase 7 evidence.

---

## 11. Definition of done

### 11.1 Per phase

A phase is done only when:

- Its exit criteria are met with evidence (command output, screenshot, report or test name).
- New/changed behaviour is covered by an appropriate test.
- Documentation is updated in the same change.
- The full regression suite still passes.
- The change is reversible or has a documented restore path.

### 11.2 Release definition

The release is done when:

- The approved profile’s phases are complete.
- CI is green on the release commit.
- The UML traceability matrix reflects reality.
- Known limitations are documented and accepted by the owner.
- The go/no-go checklist in Phase 7 is signed.

“Done” does **not** mean “every optional feature exists”. It means the approved scope is implemented, verified and documented.

---

## 12. Document control

| Item | Value |
|------|-------|
| Authoritative scope | This roadmap, after owner approval |
| UML source of truth | `UML_REQUIREMENTS.md` + the seven PNGs |
| Implementation source of truth | The repository code and tests |
| Evidence log | `PROJECT_ANALYSIS.md` §7, `docs/05_TESTING_AND_RESULTS.md` |
| Change policy | Additive first; approved modifications only; tests before merge |
| Review cadence | At the end of each phase, plus any scope change |
| Current state | **Awaiting approval — no application code changed** |

---

## 13. Final recommendation

QueueEase already satisfies the UML functional core and has a credible automated baseline. The fastest responsible path is **not** to generate a new application and **not** to start with optional features.

The recommended sequence is:

1. **Freeze and verify** the current 36-test baseline (Phase 0–1).
2. **Make data and deployment reproducible** (Phase 2).
3. **Harden sessions** behind a compatibility flag (Phase 3).
4. **Prove the UI and contention behaviour** (Phase 4).
5. **Resolve UML/deliverable questions in writing** (Phase 5).
6. **Release only after the go/no-go gate** (Phase 7).

This protects the working system, closes the real engineering gaps, and keeps every optional product idea behind an explicit decision.

**Approved for Option B on 1 December 2026.** Phases 0–3 (baseline freeze, verification harness, data/deployment reproducibility, session security) are complete. Next: Phase 4, browser E2E, accessibility and performance.

## Addendum — Post-audit Phase 5 remediation (2026-12-15)

*Separate numbering from the roadmap phases above: this records the
post-audit remediation sequence (browser audit → root-cause analysis →
controlled remediation). Detail: `docs/PHASE5_IMPLEMENTATION_REPORT.md`,
`docs/PHASE5_TEST_RESULTS.md`.*

All four audit findings remediated without resetting the development
database and without new features: (1) DB credential drift synced via
`db:setup --no-seed` (plain backend now healthy as `queueease`);
(2) session-hint cookie eliminates logged-out speculative refreshes;
(3) Web Locks cross-tab refresh serialization + epoch guard, with server
theft semantics intentionally unchanged and **no grace window** (that
decision — closing the reload-lost-response race — remains open and needs
explicit security approval); (4) request correlation IDs, safe structured
5xx logging and a reproducible `soak:check` script, with no speculative
pool changes (intermittent-500 root cause still unresolved, now
observable). Regression gate: backend 50/50 (44 baseline preserved),
frontend build green, browser journeys 45 passed / 1 pre-existing
self-skip / 0 failed against the test database.

Roadmap-relevant follow-ups left open by design: make the default
Playwright harness test-DB-safe (its global setup currently resets the
development database — do not run it as-is), decide the refresh grace-window
trade-off, and proceed with the roadmap's Phase 4 accessibility/performance
work only after review of the Phase 5 reports.
