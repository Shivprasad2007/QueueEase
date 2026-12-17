# QueueEase — Phase 4 Regression Test Plan

**Status: PROPOSAL — tests are specified here, not yet implemented.**
Baseline to preserve: backend **44/44 Vitest tests** passing, frontend
production build succeeding (`client` has no unit-test harness today —
`dev`/`build`/`preview` only — so client-side items use build + scripted
browser checks, reusing the Phase 3 Playwright approach).

Test environments: backend Vitest against `queueease_test`
(`NODE_ENV=test` disables the rate limiter and morgan, and makes
`errorHandler` include stacks); browser checks against the dev stack
(frontend :5173 + backend :4000). No test in this plan resets the
development database; destructive cases run only against the test DB.

---

## §1 Issue 1 — HTTP 500 reliability

Automated/manual procedures (run on a freshly started backend; capture
server stdout/stderr to files — the Phase 3 evidence gap must not recur):

1. **Concurrent read burst:** 10 concurrent workers × 300 requests across
   `GET /api/admin/users?role=STAFF&limit=100`, `/api/admin/services`,
   `/api/admin/counters`, `/api/admin/queues`, `/api/admin/overview`,
   customer overview/services/notifications/tokens, staff overview,
   `/api/public/config`, `/api/health` (5 authenticated clients).
   *Pass:* 100% 2xx, zero entries in the server error log, p95 < 500 ms.
   (Phase 4 baseline result: 300/300 × 200, p95 85 ms.)
2. **Idle-eviction burst:** idle the backend 70 s (past mysql2's default
   60 s `idleTimeout`), repeat a 150-request burst.
   *Pass:* 100% 2xx. (Baseline: 150/150 × 200.)
3. **Socket churn:** 4 cycles × 60 Socket.IO connect→`connected`→clean
   disconnect (programmatic client, staff token), 40-read burst after each
   cycle; record backend handle count before/after.
   *Pass:* no 5xx (429 allowed only if the 600/15 min budget is exhausted —
   note it and rerun after window reset or in test env), handle count
   returns to baseline ±small delta. (Baseline: handles 221→225, no 5xx.)
4. **Soak (the aged-process regression):** 30–60 min of API-level mixed
   polling (per-client overview/services/notifications every 20 s to
   mimic `useLiveData`, plus a token write operation every few minutes on
   the *test* DB or with audit accounts), no browser restarts.
   *Pass:* zero 5xx; any 5xx must appear in the error log **with MySQL
   error code** (post-observability-fix) and be triaged before sign-off.
5. **Error-mapping check:** with the observability change, force a DB
   failure in test env (e.g. stop MariaDB or revoke a grant in a scratch
   setup) and confirm: response status/code mapping is as designed
   (connection failures → 503 `DATABASE_UNAVAILABLE`), and the log line
   carries the underlying code/errno. Restore DB afterwards.
6. **Existing suites:** full Vitest run (44 baseline + new) and frontend
   build both green; graceful shutdown (`SIGTERM`) still closes Socket.IO
   and the pool without hanging (manual check, 10 s force-exit intact).

## §2 Issue 2 — Database configuration

1. **Config validation:** `node -e` import of `server/src/config/env.js`
   succeeds and reports expected non-secret values (host/port/db/user) —
   never print passwords.
2. **Setup idempotency:** `npm run db:setup` (no `--reset`) run twice
   against a scratch/test database completes without error and leaves
   schema+seed stable (`schema_migrations` count unchanged on rerun).
3. **App-user smoke (the acceptance test):** backend started plain
   (`node src/server.js`, no env overrides) → `GET /api/health` 200,
   `POST /api/auth/login` with demo customer 200, one authenticated read
   per role 200. Confirm the process is *not* running as root by checking
   `CURRENT_USER()` from an app-equivalent connection equals the
   `queueease` account.
4. **Test-suite access:** Vitest passes against `queueease_test` as the
   `queueease` user (with only the documented overrides, if any remain).
5. **Docs check:** `.env.example` values and comments are consistent
   (port comment matches example value; Docker host-port 3307 stated
   where relevant); `git diff` shows no secret material in tracked files.

## §3 Issue 3 — Logged-out speculative refresh

Backend (Vitest, extend `server/test/session.test.js` / `auth.test.js`):

1. Login/register/refresh responses set `qe_session_hint` with the same
   expiry posture as `qe_refresh`; the hint is **not** HttpOnly and
   carries no user data.
2. Logout clears both cookies (`Set-Cookie` expirations present).
3. Rejected refresh (no cookie / invalid / reused) clears the hint.

Browser (Playwright, request interception on `/api/auth/refresh`):

4. Fresh logged-out load of `/`, `/login`, `/register` → **zero**
   `/auth/refresh` requests; app settles logged-out; no 401 console noise
   from the bootstrap path.
5. Logged-in reload → exactly **one** refresh request; session restored.
6. Mid-session access-token expiry (accelerate by waiting out the 15 min
   TTL in a test build, or by clearing the in-memory token via devtools
   evaluation) → interceptor still refreshes once and the pending request
   succeeds.
7. Logout in tab A → tab B makes no refresh attempt on its next reload
   (hint cleared); an already-open tab B receiving a 401 clears its state
   (existing `queueease:unauthorized` path) without a refresh storm.
8. Regression: Phase 3 auth flows (register, wrong password, duplicate
   email, guards) unchanged; backend suite + frontend build green.

## §4 Issue 4 — Refresh-token rotation races

Backend (Vitest, `server/test/session.test.js`; test DB only). Existing
case *"treats a reused refresh token as theft and revokes the whole
family"* is **adapted, not deleted**: before replaying, age the rotated
token's `revoked_at` beyond the grace window via fixture update, so it
continues to assert stale-replay theft. New cases:

1. **Concurrent duplicate (the Phase 4 reproduction):** login, then fire
   3 parallel `POST /api/auth/refresh` with the *same* cookie.
   *Pass (new semantics):* every response is either 200-with-new-cookie or
   a retryable 401 that does **not** revoke the family; a follow-up
   refresh with the latest issued cookie returns 200; the access token
   from any 200 remains valid at `GET /api/auth/me`.
2. **Stale replay (theft):** rotate, age `revoked_at` past the grace
   window, replay predecessor → 401 *"already used…revoked"*; successor
   refresh and its access token both 401. (Adapted existing test.)
3. **Replay after successor used:** rotate T1→T2, use T2 to rotate
   T2→T3, then replay T1 (even inside the original grace window) → family
   revoked (successor-used condition fails). Access token from T3's
   rotation → 401.
4. **Grace minted token is single-use chain:** duplicate-predecessor
   grace-mint → new token T2′; presenting T2 (the superseded successor)
   afterwards behaves per rules (it is revoked-by-grace-rotation; if
   within its own grace and T2′ unused, continuation is allowed — assert
   the family ends with exactly one active token and the client-visible
   cookie settles valid).
5. **Logout revokes:** refresh after logout → 401; hint+refresh cookies
   cleared in that response (ties to §3.2).
6. **Metrics/logging hook:** if a grace-hit log/metric is added, assert it
   fires exactly once per grace mint in case 1 and not in case 2.

Browser (Playwright):

7. **Two tabs, one context:** open two pages on the dashboard, force both
   to bootstrap-refresh concurrently (simultaneous reloads); *pass:* both
   tabs end authenticated, no family-revoked toast/redirect, subsequent
   API calls in both tabs succeed. (Pre-fix this is the flaky failure.)
8. **Reload during refresh:** start a refresh, reload the page aborting
   the response (route interception delay+abort), then reload again;
   *pass:* session survives (predecessor presented within grace → new
   cookie issued) with no forced re-login.
9. **Logout during refresh (epoch guard):** trigger a delayed refresh,
   log out before it resolves; *pass:* the late refresh resolution does
   not resurrect the session (UI stays logged-out, no authenticated
   socket, next navigation lands on `/login`).
10. **Regression:** existing session tests (rotation, sign-out revocation,
    device listing, password-change revocation, origin checks, legacy
    tokens) all pass; full 44-test baseline green (count grows with new
    cases); frontend build green; Phase 3 token-lifecycle + realtime
    smoke still passes.

## §5 Cross-cutting regression gate

Before sign-off, in order:

1. `server`: `npm test` — all green (44 baseline preserved; the one
   adapted theft test justified in §4.2).
2. `client`: `npm run build` — succeeds, no new warnings treated as errors.
3. Dev stack smoke: Phase 3 audit spot-flows (register → token → call →
   skip/call-again → complete → history; notifications mark-read; queue
   pause/open) pass in the browser; server error log stays empty of 5xx.
4. `git status` review: only intended files changed (per Remediation
   Plan), no `.env` secret material in any tracked diff, development
   database **not** reset (audit accounts/tokens from Phase 3 still
   present per RCA Task 4).
