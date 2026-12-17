# QueueEase — Phase 5 Implementation Report (Controlled Remediation)

**Date:** 2026-12-15
**Scope:** Implementation of the Phase 4 remediation plan for the four audit
findings — one issue at a time, minimal changes, existing behaviour and UML
scope preserved. Companion: [`PHASE5_TEST_RESULTS.md`](./PHASE5_TEST_RESULTS.md);
diagnosis basis: [`PHASE4_ROOT_CAUSE_ANALYSIS.md`](./PHASE4_ROOT_CAUSE_ANALYSIS.md),
[`PHASE4_REMEDIATION_PLAN.md`](./PHASE4_REMEDIATION_PLAN.md).

**Constraints honoured:** development database never reset/dropped;
no password/token/secret printed in code, docs, logs or this report;
`.env`/`.env.example` not overwritten blindly (single targeted line/comment
changes only); existing tests preserved (44/44 baseline intact), regression
tests added; no new features; no schema/migration changes.

> Note on diffs: this working tree already contained pre-existing uncommitted
> modifications before Phase 3. The file table below lists only the
> incremental Phase 5 edits, by reason — whole-file diffs against HEAD also
> include that earlier work.

---

## Task 1 — Database credential synchronization ✅

**Cause (Phase 4, confirmed):** account `queueease@%` existed with grants on
`queueease.*` + `queueease_test.*`, but the dev `server/.env` password had
drifted (1045). The account's live password matched `server/.env.test`
because every Vitest run re-runs `setup-db --reset` (test DB) which
`ALTER USER`s the shared account to the test-env password.

**What was verified before acting:** `server/scripts/setup-db.js` — without
`--reset` it never drops anything; it only `CREATE DATABASE IF NOT EXISTS`,
ensures the app user (`CREATE USER IF NOT EXISTS` + `ALTER USER … IDENTIFIED
BY <DB_PASSWORD>` + `GRANT … ON <db>.*`), runs idempotent migrations, and
(lastly) seeds. With `--no-seed` the seed step is skipped entirely.
`server/db/seed.sql` contains only idempotent upserts anyway (no
DELETE/TRUNCATE/DROP), but `--no-seed` was still used for a minimal effect.

**Changes:**
1. `server/.env` (untracked/ignored): replaced **only** the `DB_PASSWORD=`
   line with the account's current working credential (single-line targeted
   edit performed by a throwaway script that printed only booleans/length).
   No other line touched.
2. Ran `setup-db --no-seed` with local-root admin supplied in-process
   (`DB_ADMIN_USER=root`, empty admin password for this XAMPP MariaDB):
   output confirmed user ensured, migrations up to date, 11 tables.
3. `server/.env.example`: fixed the misleading port comment (example value
   is 3306; comment spoke of 3307). Now states 3306 for standard local/CI
   and 3307 only for host→Docker-Compose. Example values unchanged.

**Verification:** dev-DB counts identical before/after (16 users, 10 tokens,
4 services, 4 counters, 4 audit users/tokens); connecting as `queueease`
with the plain dev `.env` succeeds; backend restarted **plain**
(`node src/server.js`, no env overrides) → health 200, demo login 200.
Least-privilege grants unchanged (`queueease.*` only, plus pre-existing
`queueease_test.*`). Re-verified after all later test runs: dev/test
passwords still match, dev counts still intact (see test results).

**Rollback:** re-run `db:setup` with the previous password value.

## Task 2 — Logged-out refresh handling (session-hint cookie) ✅

**Cause (confirmed):** `AuthProvider` called `refreshSession()` on every
mount, so every logged-out visit POSTed `/api/auth/refresh` → expected 401.

**Changes:**
- `server/src/utils/cookies.js`: added `qe_session_hint=1` — non-HttpOnly,
  `SameSite=Lax`, `Path=/`, same `Secure` policy/expiry as the refresh
  cookie. `setRefreshCookie` now also sets the hint; `clearRefreshCookie`
  also clears it, so **every** existing call site (login, register, refresh
  rotation, logout, logout-all) stays consistent with no site able to drift.
  The refresh cookie itself is untouched: still HttpOnly, `Path=/api/auth`.
- `server/src/controllers/auth.controller.js`: the no-cookie refresh branch
  now clears cookies before rejecting, so a stale hint cannot survive a
  rejected refresh (reuse/invalid rejections already cleared via the
  controller catch → now also clears the hint).
- `client/src/lib/api.js`: `hasSessionHint()` (presence check only; the hint
  carries no user data).
- `client/src/context/AuthContext.jsx`: bootstrap skips `refreshSession()`
  when the hint is absent and settles logged-out immediately. When present,
  behaviour is exactly as before. The axios interceptor's mid-session
  refresh-on-401 path is unchanged.

**Verification:** API smoke (login/refresh set hint, logout clears, rejected
refresh clears); new backend tests; new browser test proving **zero**
refresh requests on logged-out `/login` and `/`. Existing logged-in sessions
from before this deploy have a refresh cookie but no hint and will simply
sign in once more — documented, benign divergence.

**Rollback:** client ignores the hint if the bootstrap check is reverted;
the extra cookie is harmless.

## Task 3 — Concurrent refresh protection (client-only) ✅

**Cause (confirmed + reproduced in Phase 4):** two tabs (per-tab single-flight
only), a reload during an in-flight refresh, or a retry could present the
same refresh token twice; the server correctly treats the second presentation
as reuse and revokes the family. **No server grace window was added** — per
the Phase 5 instruction and the reviewed trade-off: a grace window would let
a stolen predecessor token mint a continuation inside the window, weakening
theft detection. Server rotation/reuse semantics are byte-for-byte unchanged
(`server/src/services/session.service.js` not modified), and the existing
theft-revocation test passes unmodified.

**Changes (client only):**
- `client/src/lib/api.js`:
  - **Web Locks cross-tab serialization:** the actual refresh POST runs
    inside `navigator.locks.request('qe-refresh', …)` where supported, so
    tabs rotate sequentially with the latest cookie instead of racing the
    same token. Per-tab single-flight (shared promise) retained. Fallback
    where Web Locks is unavailable: previous per-tab behaviour.
  - **Epoch/stale-response guard:** `sessionEpoch` increments on every
    `clearSession()`; a refresh captures its starting epoch and refuses to
    apply its result (throws `SESSION_SUPERSEDED`) if the epoch changed
    while waiting for the lock or while the request was in flight. This
    also fixes the Phase 4 secondary race where a refresh resolving after
    logout could resurrect client state via `setSession`/bootstrap.
    `clearSession()` also drops the shared in-flight promise so the next
    refresh starts in the new epoch.
  - Uses plain `axios` for the refresh call (not the `api` interceptor), so
    holding the lock while refreshing cannot recurse into another refresh.
- `client/src/context/AuthContext.jsx`: `logout()` ordering documented (the
  logout request is initiated, then `clearSession()` synchronously bumps
  the epoch before any in-flight refresh can resolve). No behaviour change
  beyond the epoch effect.

**Verification:** backend test asserting direct-API concurrent duplicates
still get strict theft semantics (1×200, 2×401, family revoked) — i.e. the
server did **not** weaken; browser two-tab test (both tabs reload
concurrently, both stay authenticated, ≤1 refresh per tab, session usable
afterwards). Residual: a hard page reload that aborts a refresh *response*
in flight can still lose the `Set-Cookie` and present the predecessor on
next load, which strict reuse will revoke — closing that last race needs
the server grace window decision, explicitly deferred (see Remaining risks).

## Task 4 — HTTP 500 observability + soak test ✅

Root cause of the Phase 3 intermittent 500s remains **unresolved** (Phase 4
refuted pool exhaustion/leaks/stale connections and could not reproduce
under load/idle/churn). Per instructions, **no speculative pool changes**
were made (`server/src/config/db.js` untouched); instead the next occurrence
must be diagnosable from logs.

**Changes:**
- `server/src/app.js`: correlation-id middleware first in the chain —
  honours a well-formed client `X-Request-Id` (`^[A-Za-z0-9._-]{1,64}$`),
  otherwise mints a UUID; echoed as `X-Request-Id` response header and
  allowed/exposed via CORS.
- `server/src/middleware/errorHandler.js`: every 5xx now emits **one
  structured JSON log line** (`timestamp, level, event, requestId, method,
  path` [no query string]`, status, code, errorName, errorCode, errno,
  sqlState, syscall` — the last fields only when shaped safely). It never
  logs bodies, headers, cookies, query strings, credentials or error
  messages (MySQL messages can embed data). Public 5xx responses remain the
  generic `INTERNAL_ERROR` envelope; status mappings (409s, 503) unchanged.
- `server/scripts/soak-check.mjs` (new) + `server/package.json`
  (`npm run soak:check`): bounded, reproducible load/soak — concurrent read
  bursts across admin/customer/staff/public endpoints, optional idle gap
  (`--idle-seconds=65` reproduces the pool-eviction path), latency
  percentiles, non-zero exit on any 5xx/network error. Prints no tokens,
  passwords or bodies; rate-limit aware by default bound.

**Verification:** new unit/integration tests (correlation header honoured/
minted/replaced; log record contains codes but no secrets; 500 path logs one
structured line and keeps the public response generic). Soak runs: 150/150
×200 (p95 161 ms) and 60/60 ×200 after a 65 s idle; server error log empty.

---

## Every file changed in Phase 5 (with reason)

| File | Type | Reason |
|---|---|---|
| `server/.env` | modified (1 line) | Task 1: align `DB_PASSWORD` to the live account credential (value never printed) |
| `server/.env.example` | modified (comment) | Task 1: fix misleading DB_PORT comment; values unchanged |
| `server/src/utils/cookies.js` | modified | Task 2: session-hint cookie set/clear alongside refresh cookie |
| `server/src/controllers/auth.controller.js` | modified | Task 2: clear stale hint on no-cookie rejected refresh |
| `client/src/lib/api.js` | modified | Tasks 2–3: `hasSessionHint()`, Web Locks cross-tab lock, epoch guard |
| `client/src/context/AuthContext.jsx` | modified | Task 2: skip bootstrap refresh without hint; Task 3: logout/epoch note |
| `server/src/app.js` | modified | Task 4: `X-Request-Id` correlation middleware + CORS allowance |
| `server/src/middleware/errorHandler.js` | modified | Task 4: structured safe 5xx JSON logging |
| `server/scripts/soak-check.mjs` | **new** | Task 4: reproducible bounded load/soak check |
| `server/package.json` | modified (1 script) | Task 4: `soak:check` npm script |
| `server/test/session.test.js` | modified (+3 tests) | Tasks 2–3: hint lifecycle; strict direct-API duplicate semantics preserved |
| `server/test/http-observability.test.js` | **new** (+3 tests) | Task 4: correlation ids + safe structured logging |
| `e2e/auth-session.test.js` | **new** (+3 tests) | Tasks 2–3 browser regression (logged-out zero-refresh; reload = 1 refresh; two-tab concurrency) |
| `PROGRESS.md`, `DEVELOPMENT_ROADMAP.md`, `docs/05_TESTING_AND_RESULTS.md` | modified (appended Phase 5 sections) | Task 6 documentation |
| `docs/PHASE5_IMPLEMENTATION_REPORT.md`, `docs/PHASE5_TEST_RESULTS.md` | **new** | Task 6 documentation |

**Deliberately not changed:** `server/src/services/session.service.js`
(rotation/reuse — no grace window), `server/src/config/db.js` (pool — no
speculative tuning), no migrations/schema, no `playwright.config.js` /
`e2e/global-setup.js` (pre-existing dev-DB reset hazard left untouched and
documented as a remaining risk; Phase 5 E2E used a temporary config without
`globalSetup`, deleted afterwards). Temporary Phase 5 scripts/configs under
`phase5-tmp/` and `playwright.phase5.config.js` were removed after use; only
empty dev-server logs remain there. `phase4-tmp/` untouched.

## Remaining risks / unresolved issues

1. **Issue 1 root cause still unresolved.** Observability + soak are in
   place; if 500s recur, the structured log line carries MySQL/Node error
   codes to identify them. No pool/settings change was made without evidence.
2. **Reload-lost-response race (residual).** Web Locks + epoch guard cover
   cross-tab concurrency and logout-overwrite, but a reload that aborts a
   refresh response in flight can still lose the new cookie; the next load
   presents the predecessor and strict reuse revokes the family (user must
   sign in again). Closing this needs a server grace window — a security
   trade-off (stolen predecessor usable briefly) that needs explicit
   product/security approval. Not implemented in Phase 5.
3. **Web Locks fallback.** Browsers without Web Locks (rare now) keep only
   per-tab single-flight; the two-tab race remains possible there.
4. **One-time sign-in after deploy** for sessions issued before the hint
   cookie existed (hint absent → bootstrap skips refresh).
5. **Shared DB account.** Dev and test env files use the same `queueease@%`
   account (grants on both DBs). Now consistent, but a test-DB credential
   rotation would drift dev again; re-running `db:setup` per env is the fix.
   Restricting the account host from `%` and/or splitting accounts remains
   optional hardening.
6. **Pre-existing E2E hazard:** `playwright.config.js` → `e2e/global-setup.js`
   still resets the **development** database (`setup-db --reset`). Do not run
   the default harness as-is; Phase 5 ran E2E via a temporary no-`globalSetup`
   config against a test-DB backend. Making the default harness test-DB-safe
   (and adding `webServer`) is recommended follow-up, out of Phase 5 scope.
7. **Customer E2E self-skip:** one pre-existing conditional skip in
   `customer-journey.test.js` (cancel-token test skips when no eligible
   demo-customer token exists in that run order). Pre-existing test design,
   unchanged.

## Acceptance

Backend 50/50 (44 baseline preserved + 6 new), frontend build green, all
journeys green in browser (45 passed, 1 self-skipped, 0 failed), soak green,
plain dev backend healthy as least-privilege `queueease`, dev DB intact.
Details and before/after numbers: [`PHASE5_TEST_RESULTS.md`](./PHASE5_TEST_RESULTS.md).
