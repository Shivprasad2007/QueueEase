# QueueEase — Phase 4 Root Cause Analysis

**Date:** 2026-12-14
**Stage:** Diagnosis only — no application source code or environment files
were modified during this investigation. Companion documents:
[`PHASE4_REMEDIATION_PLAN.md`](./PHASE4_REMEDIATION_PLAN.md) and
[`PHASE4_REGRESSION_TEST_PLAN.md`](./PHASE4_REGRESSION_TEST_PLAN.md).

Findings summary:

| # | Finding | Status |
|---|---------|--------|
| 1 | Intermittent HTTP 500s on read endpoints (aged backend process) | **Unresolved** — not reproduced; several hypotheses refuted by inspection/experiment |
| 2 | Database user mismatch in `server/.env` | **Confirmed** — password drift on an existing, granted account |
| 3 | Speculative refresh (401) when logged out | **Confirmed** — unconditional bootstrap refresh in `AuthProvider` |
| 4 | Refresh-token family revoked during re-login | **Confirmed** — concurrent-duplicate rotation is treated as theft reuse (deterministically reproduced) |

---

## Issue 1 — Intermittent HTTP 500 errors on admin/customer read endpoints

### 1.1 What was observed (Phase 3, audit pass 1)

Against the backend process that had been running since the Phase 1 test
session, the browser audit logged **46 HTTP 500 responses** on read
endpoints: `GET /api/admin/users?role=STAFF`, `GET /api/admin/services`,
`GET /api/admin/counters`, `GET /api/customer/overview`,
`GET /api/customer/notifications?limit=1`, `GET /api/public/config`.
Identical requests probed individually minutes later returned 200. The full
audit plus focused probes against a freshly restarted backend produced
**zero 5xx in ~247 API calls** (Phase 3) and again zero 5xx in Phase 4
experiments (below). Response bodies for the pass-1 500s were not captured,
and that process's console log (which would have contained the
`errorHandler` stack traces) was lost with its shell session.

### 1.2 Code inspection

**Pool creation** (`server/src/config/db.js`): `mysql2/promise` pool with
`connectionLimit: 10`, `waitForConnections: true`, `queueLimit: 0`, plus a
`pool.on('connection')` hook that fires an async `SET time_zone = ?` per new
connection. mysql2 3.12 defaults that apply (verified in
`node_modules/mysql2/lib/pool_config.js`): `maxIdle` defaults to
`connectionLimit`, `idleTimeout` defaults to **60,000 ms** (idle connections
are evicted/closed after 60 s and recreated on demand), and there is **no
acquire-timeout option** — with `waitForConnections: true` and
`queueLimit: 0`, excess requests queue indefinitely rather than failing.

**Connection acquisition/release:** the only place connections are acquired
explicitly is `withTransaction()` (`server/src/config/db.js:35-48`), which
releases in a `finally` block — including when `beginTransaction` or
`rollback` throws. Every `withTransaction` callback in
`queue.service.js`, `admin.service.js`, `auth.service.js`,
`session.service.js` and `setting.service.js` was checked: all queries
inside transactions run on the transaction `connection` executor
(including `createNotification(connection, …)` and
`ensureTodayQueue(connection, …)`); no callback acquires a second pool
connection while holding one. Notifications are *delivered* (socket emit)
only after commit. **No leak or self-starvation pattern exists in current
code.**

**Shutdown:** `server.js` handles SIGINT/SIGTERM with `io.close()` then
`closePool()` (`pool.end()`), with a 10 s force-exit timer. Shutdown cannot
explain mid-run 500s (the old process never received a signal during
pass 1).

**Read-endpoint error handling:** admin/customer read services are plain
`pool.query` SELECTs (no explicit transactions, no `SELECT … FOR UPDATE`)
wrapped by `asyncHandler`. `errorHandler`
(`server/src/middleware/errorHandler.js`) maps `error.status || 500`, maps
`ER_DUP_ENTRY`/`ER_NO_REFERENCED_ROW_2` to 409, and maps
`ECONNREFUSED`/`PROTOCOL_CONNECTION_LOST` to **503** — everything else,
including any other MySQL error or plain `Error`, becomes
`500 INTERNAL_ERROR` and is logged with its stack (`console.error`, skipped
only in test env). Therefore the pass-1 500s were **not** connection-refused
or mid-query connection-loss errors (those would have been 503s, and the
audit captured raw statuses).

### 1.3 Reproduction experiments (Phase 4, no browser killing)

All experiments ran against a freshly restarted backend (same code, request
log captured; error log empty throughout):

| Exp | Procedure | Result |
|-----|-----------|--------|
| B1 | 10-way concurrent read burst, 300 requests across admin/customer/staff/public endpoints (5 authenticated clients) | 300/300 × 200, p95 latency 85 ms, max 193 ms |
| B2 | 70 s idle (past mysql2's 60 s `idleTimeout` eviction), then 150-request burst | 150/150 × 200 — eviction path is clean |
| C | 240 programmatic Socket.IO connect/disconnect cycles (clean disconnects, 4×60), 40-request read burst after each cycle | All reads 200 until the expected global rate limit (429) at the budget edge; backend OS handle count flat (221 → 225); **zero 500s** |

### 1.4 Hypotheses evaluated

| Hypothesis | Verdict | Reasoning |
|---|---|---|
| Pool exhaustion causes 500s | **Refuted as a 500 mechanism** | mysql2 3.12 pool has no acquire timeout; with `queueLimit: 0` excess requests wait, they don't throw. Exhaustion would surface as latency/client timeouts, not HTTP 500 responses. |
| Transaction connection leak / nested-pool starvation | **Refuted by inspection** | `finally` release in `withTransaction`; all transaction callbacks confined to their connection (see 1.2). |
| Stale connections after MariaDB `wait_timeout` | **Refuted for the observed signature** | Local `wait_timeout` is 28,800 s (8 h); and a lost-connection failure maps to 503 in `errorHandler`, not the observed 500. The old process had not been idle anywhere near 8 h. |
| Lock-wait timeouts / deadlocks on reads | **Unlikely** | Read paths take no locks (consistent-read SELECTs). Concurrent write transactions in pass 1 (staff ops) cannot block plain SELECTs under MVCC in a way that errors them. |
| OS file-descriptor / socket exhaustion in the aged process | **Unresolved** | Experiment C (clean disconnect churn) showed no handle growth. Abrupt browser kills in Phase 1 could leave server-side sockets in `TIME_WAIT`, but this was not reproduced (and per instructions was not re-simulated by killing contexts). A new-pool-connection failure (`EMFILE`) would surface as an unmapped plain error → 500, which fits the signature. |
| MariaDB connection-count rejection (`ER_CON_COUNT_ERROR`) | **Unresolved** | `max_connections` is 151; an aged process plus setup/test scripts holding connections could transiently saturate it, and that error is unmapped → 500. No evidence either way; `Threads_connected` was 3–8 during Phase 3/4 checks. |
| Transient environment (machine load, AV interference, MariaDB hiccup) | **Unresolved** | The pass-1 process had endured hours of Phase 1 E2E churn (repeated browser kills, test-DB resets through separate pools) before the audit. Can't be reconstructed after the fact. |

### 1.5 Conclusion

**Root cause unresolved.** The evidence positively excludes the pool
configuration, transaction handling, and read-endpoint code as *direct*
causes, and the failure does not reproduce under concurrent load, idle
eviction, or connection churn on a fresh process. The differentiator in
pass 1 remains "aged process after heavy test churn," but the specific
error objects were lost with that process's console. The remediation plan
therefore sequences **observability first** (structured error logging with
MySQL error codes, pool metrics), then a bounded soak test, and only then
any pool-configuration change if evidence emerges — changing pool settings
blindly would be guessing.

---

## Issue 2 — Database user mismatch in `server/.env`

### 2.1 Confirmed root cause: credential drift on an existing account

- The configured account **exists**: MariaDB contains `queueease@%` with
  `ALL PRIVILEGES` on both `queueease.*` and `queueease_test.*`.
- Authentication with the password from `server/.env` **fails** (error
  1045, both via `127.0.0.1` and `localhost` TCP). The account and grants
  are fine; the stored password no longer matches `.env`. (Password values
  are never reproduced in these documents.)
- `server/scripts/setup-db.js` is the mechanism that keeps them in sync:
  when run with distinct `DB_ADMIN_*` credentials it executes
  `CREATE USER IF NOT EXISTS … IDENTIFIED BY <DB_PASSWORD>` **and**
  `ALTER USER … IDENTIFIED BY <DB_PASSWORD>`, then grants. Drift therefore
  means setup-db was last run against this datadir with a different
  `DB_PASSWORD` than the current `.env` contains (e.g. the datadir was
  seeded on another machine/Docker volume and copied, or `.env` was
  regenerated afterwards without re-running setup).

### 2.2 Why three different conventions coexist

| Source | DB user | Port (host-mapped) | Notes |
|---|---|---|---|
| `server/.env` (this machine) | `queueease` | 3306 (host MariaDB) | Password has drifted (above) |
| `server/.env.example` | `queueease_app` | 3306 | Comment says "development database listens on 3307" while the example value is 3306 — misleading |
| `docker-compose.yml` | `queueease_app` (defaults) | 3307 → container 3306, MySQL 8.4 | Self-consistent via `${DB_USER:-queueease_app}` defaults |
| `server/.env.test` | `queueease` | 3307 | On this machine the tests need a `DB_PORT=3306` process override (MariaDB here is on 3306, and `queueease_test` already exists with grants) |

Each convention works in its intended environment; the failure is only
that this machine's `.env` password no longer matches its MariaDB account.

### 2.3 Safest local development configuration (recommendation)

**Keep the host MariaDB (XAMPP) path and re-align the password once:**
run `npm run db:setup` in `server/` (without `--reset`) with the admin
credentials pointing at local root (empty password locally — supply via
process environment for that one command if `.env`'s admin password also
differs). setup-db will `ALTER USER` the `queueease` account to the `.env`
password, apply any pending migrations, and re-apply the seed (seeds are
idempotent inserts — verify before running). Afterwards the app runs as
the least-privilege `queueease` user on 3306 with no overrides, exactly as
`.env` intends. This is a **data-plane credential alignment on an existing
account — no schema change, no data loss** — but it changes a MariaDB
account password, so it is scheduled in the remediation plan for explicit
approval, not done here.

Alternatives considered: (a) running the app as root via process override —
works today but violates least privilege and caused the empty-password
Windows-env quirk during Phase 3; keep only as a temporary diagnostic. (b)
Standardizing on Docker Compose (MySQL 8.4 on host port 3307,
`queueease_app`) — cleanest for fresh clones/CI parity, but a bigger
workflow change for this workspace and would strand the existing XAMPP
`queueease`/`queueease_test` datadirs. Optional hardening for later:
restrict the app account from `'%'` to `'localhost'`/`'127.0.0.1'` since
the API only ever connects locally in dev.

---

## Issue 3 — Speculative refresh requests when logged out (401 noise)

### 3.1 Confirmed mechanism

`AuthProvider` (`client/src/context/AuthContext.jsx:22-43`) unconditionally
calls `refreshSession()` on mount. Because the provider wraps the whole app
(including landing/login pages), **every logged-out page load** POSTs
`/api/auth/refresh` with no cookie, receives
`401 No active session was found`, and logs a red console error. Phase 3
captured this on every fresh browser context.

`refreshSession()` (`client/src/lib/api.js:55-62`) is single-flighted
*per tab* (shared in-flight promise), so this is one wasted request per
load — not a storm, and not a security issue. It is, however, pure noise:
a logged-out visitor provably has no HttpOnly refresh cookie to rotate.

### 3.2 Fix design (for the remediation plan)

Add a non-HttpOnly **session-hint cookie** (e.g. `qe_session_hint=1`) set
and cleared alongside the refresh cookie (`server/src/utils/cookies.js`):
set on login/register/refresh, cleared on logout (and whenever the server
clears the refresh cookie). The client bootstrap then skips the refresh
call when the hint is absent and settles to logged-out immediately. The
axios interceptor path (`api.js:77-86`, refresh after a 401 on a protected
request) is unchanged and still single-flighted. Divergence cases are
benign: hint present but refresh cookie expired/revoked → one 401 and the
client should clear the hint on any refresh 401; hint absent but cookie
present (edge: cookie set by a non-JS flow) → user simply signs in again.

---

## Issue 4 — Refresh-token family revoked during legitimate re-login

### 4.1 Confirmed root cause (code + deterministic reproduction)

Rotation (`server/src/services/session.service.js:64-160`) serializes on
`SELECT … FOR UPDATE`, but **any** later presentation of an
already-rotated token — however legitimate — hits the `revoked_at` branch
(lines 80–86) and revokes the **entire family**, including the successor
token minted moments earlier. The client single-flight prevents
duplicates *within one tab only*; legitimate duplicate presentations the
server cannot distinguish from theft include:

- two tabs of the same browser bootstrapping/expiring at the same moment
  (each tab is its own JS context; the cookie jar is shared),
- a page reload while a refresh is in flight: the server commits the
  rotation but the `Set-Cookie` response is lost on unload, so the next
  load presents the now-revoked predecessor,
- any client/proxy retry of the refresh POST.

**Reproduction (Phase 4, Experiment A):** logged in as the sacrificial
audit customer B, then presented the *same* refresh cookie in 3 concurrent
`POST /api/auth/refresh` requests. Result: 1×200 (rotated), 2×401
*"This session was already used. All sessions in the family have been
revoked."* — and the newly issued cookie from the successful rotation
**also** returned 401 on next use. Database confirmation: that family has
2 token rows, 0 active. This is exactly the message captured for audit
customer A during Phase 3 pass 2. A secondary race compounds it:
`requestRefresh()` calls `setSession()` unconditionally on success
(`client/src/lib/api.js:47`), so a refresh resolving after `logout()` has
cleared the session can briefly resurrect client state until the next 401.

### 4.2 Fix direction (detailed in the remediation plan)

1. **Client cross-tab single-flight** — wrap `refreshSession()` in a
   Web Locks (`navigator.locks`) critical section so tabs serialize and
   only one actually POSTs; losers re-read the (shared) cookie outcome.
   This eliminates the dominant legitimate-duplicate source with no server
   semantics change.
2. **Server grace window for concurrent duplicates** — if a revoked token
   was rotated very recently (short window, e.g. ≤10 s) *and* its successor
   has not yet been used to rotate further, treat the presentation as a
   concurrent duplicate: mint a continuation token instead of revoking the
   family. Replay of a token rotated long ago, or after its successor has
   been used, remains theft → family revoke (existing test intent
   preserved; that test's fixture must age the token past the grace window
   to keep expressing "theft").
3. **Client epoch guard** — a logout clears any in-flight refresh outcome
   so it cannot resurrect the session.

The security trade-off of (2) is explicit: an attacker who obtained a
predecessor token could replay it within the grace window after a
legitimate rotation. The window is seconds, the refresh cookie is
HttpOnly, and the existing theft path (stale replay) is unchanged;
grace-window hits should be logged/monitored. This trade-off needs product
approval before implementation.

---

## Task 4 — Data safety verification (no reset performed)

Read-only verification on 2026-12-14 (after Phase 3 audit and Phase 4
experiments). **No customer history or token records were deleted.**

**Audit customer accounts remaining in the dev database (4):**

| user_id | Name | Email | Created |
|---|---|---|---|
| 14 | Audit Customer A | `audit.a.mxnk4alxj55b@queueease.test` | 2026-12-14 23:10 |
| 15 | Audit Customer B | `audit.b.mxnk4alxj55b@queueease.test` | 2026-12-14 23:10 |
| 17 | Audit Customer A | `audit.a.mxnkl1xp076u@queueease.test` | 2026-12-14 23:22 |
| 18 | Audit Customer B | `audit.b.mxnkl1xp076u@queueease.test` | 2026-12-14 23:22 |

All active, role `CUSTOMER`. (The `mxnkl…` pair holds the Phase 3 tokens
below; the `mxnk4…` pair is from the first, script-bugged pass.)

**Tokens generated by the audit (all terminal states — nothing live):**

| Token | Customer | Status | Created |
|---|---|---|---|
| GEN-007 | audit.a…mxnkl1xp076u | COMPLETED | 23:22:29 |
| GEN-008 | audit.b…mxnkl1xp076u | CANCELLED | 23:22:31 |
| GEN-009 | audit.a…mxnkl1xp076u | CANCELLED | 23:26:04 |
| GEN-010 | audit.b…mxnkl1xp076u | CANCELLED | 23:26:07 |

**Queue/counter state:** today (2026-12-14) General Inquiry = OPEN,
Technical Support = PAUSED (restored after the Phase 3 pause/open test);
**0 WAITING/CALLED/SKIPPED tokens today**. Counters 1–4 all
available+active with their original single staff assignments
(staff→Counter 1/2, staff2→Counter 3/4). Probe staff/service/counter from
Phase 3 were deleted through the UI and are absent. Phase 4 experiments
added only `refresh_tokens` rotation rows for the audit accounts (each
login/rotation is a row by design) — no new users, tokens, services or
counters. The four audit accounts are retained as evidence; removing them
later requires deactivation (deletion is blocked by design once token
history exists) — a user decision, not performed here.
