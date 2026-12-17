# QueueEase — Decision Log

**Project:** QueueEase — Digital Token Generation and Queue Management System  
**Opened:** 1 December 2026  
**Authority:** Project owner  
**Companion documents:** `PROJECT_ANALYSIS.md`, `UML_REQUIREMENTS.md`, `DEVELOPMENT_ROADMAP.md`

---

## Approval record

| Item | Decision |
|------|----------|
| Delivery profile | **Option B — Production-ready** |
| Approved on | 1 December 2026 |
| Approved by | Project owner |
| Scope rule | Preserve all requirements derived from the seven original UML diagrams |
| Priority order | Functional completeness, database integration, authentication, role-based access, queue management, testing, documentation |
| Deployment interpretation | Deployment Diagram treated as **logical modules**, not physically separate services |
| Reuse policy | Reuse existing work wherever appropriate |
| Exclusion rule | No unnecessary features outside the UML requirements |
| Delivery method | Small, testable stages with regression checks |

---

## Decision details

### D-1 — Primary goal

**Decision:** Production-ready completion of the existing UML scope.

**Consequence:** Phase 1–4 and Phase 7 of `DEVELOPMENT_ROADMAP.md` are in scope. Optional product expansion (Phase 6) is **not** approved.

### D-2 — Deployment Diagram fidelity

**Decision:** The deployment diagram is satisfied through **logical modules** inside the existing modular monolith.

**Consequence:**

- One Node.js application process contains authentication, token/queue, counter, reporting and notification modules.
- MySQL remains the single source of truth.
- A reverse proxy may terminate TLS in hosted environments.
- No microservice split, service mesh or separate notification gateway is required.
- `docs/DEPLOYMENT_MAPPING.md` will document the mapping and deviations.

### D-3 — Collaboration Diagram

**Decision:** Not required for implementation. The seven supplied diagrams are the design baseline.

**Consequence:** No collaboration diagram is invented. If the university rubric later requires one, it must be derived from the supplied Sequence + Component diagrams and clearly labelled as derived.

### D-4 — Token states

**Decision:** Keep exactly five states:

`WAITING`, `CALLED`, `COMPLETED`, `CANCELLED`, `SKIPPED`

**Consequence:** No `SERVING`, `NO_SHOW` or other state is added. Existing transition rules and audit history remain authoritative.

### D-5 — Admin call-next

**Decision:** Calling the next token remains a **staff counter operation**. Admin queue control (open/pause/close, token oversight, cancellation) remains as implemented.

**Consequence:** This is recorded as a least-privilege refinement of the single UML `Admin (Staff)` actor, not a new UML actor. No admin call-next endpoint is added unless a later rubric review requires it.

### D-6 — Notifications

**Decision:** In-app notifications delivered over Socket.IO remain the core implementation.

**Consequence:** No SMS, e-mail, WhatsApp or push gateway is added. An external adapter remains an unapproved future option.

### D-7 — Mobile and web

**Decision:** The responsive web application is the supported client.

**Consequence:** No native mobile app or PWA is added in this scope. The deployment diagram’s mobile artifact is mapped to the responsive web client.

### D-8 — Change policy

**Decision:** Existing application files may be modified when a phase explicitly requires it, provided that:

1. the change is covered by tests;
2. the full regression suite passes;
3. documentation is updated in the same change;
4. the change has a rollback or restore path.

### D-9 — Deployment target

**Decision:** Local demonstration first, followed by a single hosted instance when release readiness is complete.

**Consequence:** TLS termination, secret management, backups and rate limiting are handled at the hosting/reverse-proxy layer. The application must remain runnable locally without cloud dependencies.

### D-10 — Optional features

**Decision:** Appointments, payments, multi-tenant organisations, kiosk/QR, native mobile, internationalisation and external notification providers are **out of scope**.

**Consequence:** They are not started, scaffolded or implied by this approval.

### D-11 — Session model

**Decision:** Use short-lived JWT access tokens (default 15 minutes, kept in browser memory) together with rotating refresh tokens in an `HttpOnly`, `SameSite=Lax`, `/api/auth`-scoped cookie. Store only SHA-256 hashes of refresh tokens, grouped into login families. Reuse of a rotated token revokes the family.

**Consequence:**

- `data.token` from login/register remains for bearer compatibility and for Socket.IO handshakes.
- Legacy bearer tokens without a session claim remain valid until they expire.
- Logout, password change and device revocation invalidate matching access tokens immediately.
- Cookie endpoints validate `Origin` against `CLIENT_ORIGIN` (or the same host) as CSRF defence.
- A new `refresh_tokens` table is introduced by migration `0002_refresh_tokens.sql`.

---

## Scope guardrails

1. The seven UML diagrams remain the source of truth for functional requirements.
2. Supporting engineering work is allowed only when it protects or verifies those requirements.
3. No new actor, token state, use case or deployment node is invented.
4. The existing 36-test baseline must remain green.
5. The five-state lifecycle and database invariants are not weakened.
6. Every phase ends with evidence: test output, build output, migration check or documented decision.

---

## Phase status

| Phase | Status |
|-------|--------|
| 0 — Approval and baseline freeze | **Complete** — docs committed, baseline tagged `v1.0.0-baseline-36-tests` |
| 1 — Verification harness and CI | **Complete** — lint, coverage, `verify` script and CI workflow added |
| 2 — Data and deployment reproducibility | **Complete** — migrations, seed profiles, admin bootstrap, Docker assets, readiness and time-zone policy |
| 3 — Session security and revocation | **Complete** — rotating refresh cookies, reuse detection, logout/password/device revocation, in-memory access tokens |
| 4 — Browser E2E, accessibility and performance | Not started |
| 5 — UML and deliverable alignment | Not started |
| 7 — Release readiness | Not started |
| 6 — Optional expansion | **Not approved** |

Status is updated at the end of each phase.

---

## Phase 1 evidence

| Check | Result |
|-------|--------|
| `npm run lint` | Passed with 0 errors and 14 documented warnings (unused values/hook dependencies) |
| `npm test` | Passed, 36/36 tests |
| `npm run test:coverage` | Passed, 36/36 tests; 89.33% line coverage |
| `npm run build` | Passed, 2,137 modules |
| `npm audit --omit=dev` | 0 vulnerabilities |
| `npm run verify` | Passed end-to-end |

CI runs Node 22 and Node 24 against a MySQL 8.4 service container.

---

## Phase 2 evidence

| Check | Result |
|-------|--------|
| Versioned migration runner | Added; checksum drift detection, `GET_LOCK`, status/dry-run |
| Baseline migration adoption | Applied to the existing development database |
| Fresh database path | `npm test` drops, migrates, seeds and passes 36/36 tests |
| Minimal seed + admin bootstrap | Verified on an isolated scratch database |
| Session time zone | Verified `@@session.time_zone = +05:30` across pooled connections |
| Production SPA serving | Verified `/` and `/login` return the built SPA; `/api/ready` returns 200 |
| Docker Compose YAML | Passed YAML validation |
| Docker image runtime | **Not verified** — Docker is not installed on this machine |
| Backup/restore drill | Documented in `docs/09_OPERATIONS.md`; execute before release |

---

## Phase 3 evidence

| Check | Result |
|-------|--------|
| Refresh-token migration | `0002_refresh_tokens.sql` applied before the seed; 11 tables on a fresh test database |
| Refresh cookie hardening | Verified `HttpOnly`, `SameSite=Lax`, `Path=/api/auth`; token absent from JSON |
| Rotation and reuse detection | Verified: old token replay returns 401 and revokes the family |
| Logout revocation | Verified: the access token is rejected immediately after logout |
| Device session management | Verified: session list marks the current device; revoking one device leaves the other signed in |
| Password change | Verified: other sessions are revoked, current session remains |
| CSRF origin guard | Verified: untrusted `Origin` receives 403; `CLIENT_ORIGIN` succeeds |
| Legacy bearer compatibility | Verified: a token without a `sid` claim still authenticates until expiry |
| Client storage | Access token moved to memory; `localStorage` no longer contains credentials |
| Full regression | `npm test` 44/44; `npm run build` 2,137 modules; lint 0 errors |

---

## Change history

| Date | Change |
|------|--------|
| 1 Dec 2026 | Approval recorded for Option B; decisions D-1 to D-10 established. |
| 1 Dec 2026 | Phase 0 complete: baseline tagged. Phase 1 complete: lint, coverage, verification script and CI added. |
| 1 Dec 2026 | Phase 2 complete: migrations, seed profiles, admin bootstrap, containers, readiness, business time zone and operations guide added. Fixed production `/` route to serve the SPA. |
| 1 Dec 2026 | Phase 3 complete: rotating refresh-token sessions, reuse detection, logout/password/device revocation, CSRF origin guard, in-memory access tokens and a profile session manager. 44/44 tests pass. |
