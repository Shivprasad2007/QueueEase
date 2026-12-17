# QueueEase — Phase 4 Remediation Plan

**Status: PROPOSAL — nothing in this plan is implemented yet.** Implementation
begins only after review/approval. Each issue lists: confirmed cause (or
hypothesis), files likely to change, proposed fix, risk, and the tests that
must pass (detail in [`PHASE4_REGRESSION_TEST_PLAN.md`](./PHASE4_REGRESSION_TEST_PLAN.md)).
The backend baseline to preserve throughout: **44/44 Vitest tests passing**,
frontend production build succeeding.

Suggested sequencing: **Issue 2 → Issue 3 → Issue 4 → Issue 1**
(credential alignment first so all later verification runs without the root
workaround; observability for Issue 1 lands early but its code fix is gated
on reproduction).

---

## Issue 1 — Intermittent HTTP 500s on aged backend process

- **Cause:** *Unresolved.* Refuted by inspection/experiment: pool
  exhaustion (no acquire timeout exists in mysql2 3.12 — requests queue,
  not error), transaction leaks (none found; `finally` release, executors
  confined), stale-connection errors (would map to 503, not 500), read-path
  locks (none taken). Not reproduced under 10-way concurrent reads (450
  req), 70 s idle eviction, or 240 socket churn cycles. Remaining
  candidates are aged-process/environment transients
  (`EMFILE` on new pool connections, MariaDB connection-count rejection,
  OS socket pressure from Phase 1's killed browsers) — see RCA §1.4.
- **Files likely to change:**
  - `server/src/config/db.js` — only *if* evidence indicts pool settings:
    make `idleTimeout`/`maxIdle` explicit, consider `enableKeepAlive`
    (connection config), optionally surface pool stats.
  - `server/src/middleware/errorHandler.js` — structured logging of MySQL
    error codes (rate-limited sampling) so any recurrence is diagnosable;
    optionally map `ER_CON_COUNT_ERROR` / lock-timeout codes to 503 with a
    retryable message instead of a generic 500.
  - `server/src/server.js` — no change expected (shutdown already closes
    Socket.IO then the pool); verify only.
  - New: a soak script (kept outside `src/`, e.g. `scripts/soak-check.mjs`
    proposal) for the reproduction procedure in the test plan.
- **Proposed fix (two stages):**
  1. *Observability (do regardless):* log `${code} ${errno} ${sqlState}`
     for every 5xx in `errorHandler` (already logs the error object outside
     test env — ensure codes survive any future logger migration), and add
     a lightweight pool-connection gauge to the `/api/ready` response or a
     debug log line. This converts any recurrence from anecdote to data.
  2. *Configuration (only if stage 1/soak evidence points there):* set
     explicit `idleTimeout` (e.g. 30–60 s, matching current implicit
     behaviour), `maxIdle` ≤ `connectionLimit`, and
     `enableKeepAlive: true` with a keep-alive interval below MariaDB's
     `wait_timeout` — all behaviour-preserving hygiene, not a guessed cure.
     If `EMFILE`/connection-count evidence appears instead, the fix moves
     to process supervision (fd limits) / separating test churn from the
     dev server, documented at that time.
- **Risk:** Low for observability; low for explicit pool settings (values
  equal current implicit defaults except keep-alive). Main risk is *wasted
  effort* if settings change without evidence — hence the staging.
- **Tests required:** concurrent-burst, idle-eviction, socket-churn and
  30–60 min soak procedures (Test Plan §1) with zero-5xx acceptance;
  existing 44 backend tests green; error-logging unit check (forced DB
  error produces a coded log line and mapped status).

## Issue 2 — Database user mismatch in `server/.env`

- **Cause:** *Confirmed.* Account `queueease@%` exists with grants on
  `queueease.*` and `queueease_test.*`, but the `.env` password no longer
  authenticates (1045). `setup-db.js` aligns password+grants when run with
  admin credentials; it evidently wasn't re-run after the password changed.
- **Files likely to change:**
  - `server/.env` — **not edited by hand**; aligned by running
    `npm run db:setup`.
  - `server/.env.example` — fix the misleading comment (example value
    `DB_PORT=3306`, comment speaks of 3307) and state both supported local
    options (host MariaDB on 3306 vs Docker on host-port 3307).
  - `server/.env.test` — align `DB_PORT` with the chosen local convention
    or document the override where tests are introduced (tests currently
    need `DB_PORT=3306` on this machine).
  - Setup docs (`README.md` / deployment guide) — add the "password drift?
    re-run `npm run db:setup`" troubleshooting step.
- **Proposed fix:**
  1. Verify seed idempotency of `db/seed.sql` (read before running).
  2. Run `npm run db:setup` (no `--reset`, no `--no-seed` change) with
     admin credentials for the local root account supplied via process
     environment for that invocation only. This `ALTER USER`s `queueease`
     to the `.env` password, re-grants, applies pending migrations.
  3. Restart the backend **plain** (`node src/server.js`, no overrides) and
     confirm `/api/health` 200 as the `queueease` user.
  4. Fix the `.env.example` comment and document the two supported local
     setups (host MariaDB / Docker). Do not print passwords in either.
- **Risk:** Low-medium. `ALTER USER` changes the credential immediately —
  anything else using the old password (none known; the running backend
  currently uses root) would break, which is the point. Seed re-application
  is the step to verify first (duplicate-key failures would surface loudly
  and abort before migrations? — migrations run before seed in
  `setup-db.js`, so check seed SQL for `INSERT IGNORE`-style safety).
  Rollback: re-run setup with the previous password value.
- **Tests required:** setup smoke (health 200 as app user, login works,
  `queueease_test` access for the test suite), backend test suite green
  against `queueease_test` without port overrides (or with the documented
  one), and a grep that no new secret entered docs/logs.

## Issue 3 — Speculative logged-out refresh (401 noise)

- **Cause:** *Confirmed.* `AuthProvider` refreshes unconditionally on
  mount (`client/src/context/AuthContext.jsx:22-43`); per-tab
  single-flight exists (`client/src/lib/api.js:55-62`) but logged-out
  visitors have no session to restore.
- **Files likely to change:**
  - `server/src/utils/cookies.js` — add `qe_session_hint` (non-HttpOnly,
    `SameSite=lax`, path `/`, same expiry/`Secure` policy as the refresh
    cookie): `setSessionHintCookie` / `clearSessionHintCookie`.
  - `server/src/services/auth.service.js` + auth controller/routes —
    set the hint wherever the refresh cookie is set (login, register,
    refresh rotation), clear it wherever the refresh cookie is cleared
    (logout), and clear it on refresh-rejection responses (reuse/invalid)
    so a dead session doesn't leave a stale hint.
  - `client/src/lib/api.js` — export `hasSessionHint()` (reads
    `document.cookie`); clear the hint client-side on logout/401 paths as
    belt-and-braces (server remains authoritative).
  - `client/src/context/AuthContext.jsx` — bootstrap effect: if no hint,
    skip `refreshSession()` and settle `loading=false` as logged-out;
    if hint present, refresh as today. Interceptor-driven refresh
    (expired access token mid-session) unchanged.
  - Multi-tab: listen for the existing session-clear broadcast/storage
    events so logging out in one tab prevents a stale-hint refresh storm
    in others (they will 401 once and clear the hint — acceptable).
- **Proposed fix:** as above. Hint cookie value carries no information
  (`1`); it is purely a presence signal, so its visibility to JS is safe.
- **Risk:** Low. Worst case is a divergence (hint without valid refresh
  cookie) costing one 401 then self-clearing — strictly better than today.
  Do **not** gate the interceptor or socket auth on the hint (server-side
  checks remain authoritative).
- **Tests required:** logged-out first load issues zero `/auth/refresh`
  calls (browser test with request interception); logged-in reload issues
  exactly one and restores the session; logout clears hint and the next
  load issues none; expired-access mid-session still refreshes via the
  interceptor; backend tests assert hint set/clear on login/logout/
  rejected refresh (Test Plan §3).

## Issue 4 — Concurrent duplicate refresh revokes the whole family

- **Cause:** *Confirmed and reproduced.* `rotateRefreshToken`
  (`server/src/services/session.service.js:80-86`): after the
  `FOR UPDATE` serialization, the second presenter of the same token sees
  `revoked_at` set and revokes the entire family — including the
  just-minted successor. Experiment A: 3 concurrent refreshes → 1×200,
  2×401 reuse, successor already dead. Legitimate triggers: multi-tab
  concurrent refresh (single-flight is per-tab), reload during an
  in-flight refresh (rotation committed, `Set-Cookie` lost), client
  retries. (Secondary: a refresh resolving after `logout()` can
  `setSession()` — resurrecting state — because `requestRefresh` has no
  epoch/cancellation check, `client/src/lib/api.js:41-49`.)
- **Files likely to change:**
  - `client/src/lib/api.js` — (a) wrap `refreshSession()` in a Web Locks
    critical section (`navigator.locks.request('qe-refresh', …)`) with a
    timeout/fallback to today's behaviour when unavailable; (b) epoch
    guard: capture a generation counter at refresh start, increment on
    `clearSession()`/logout; ignore `setSession` from a stale generation.
  - `client/src/context/AuthContext.jsx` — `logout()` ordering: bump the
    epoch *before* awaiting the logout request (via the `api.js` guard);
    no other change expected.
  - `server/src/services/session.service.js` — grace-window duplicate
    handling in `rotateRefreshToken`: when the presented token is revoked
    **and** `replaced_by_hash` is set **and** it was rotated within the
    grace window (proposed 10 s, constant named/documented) **and** the
    successor is still the family's active token and has not itself been
    used for a further rotation, mint a continuation token (revoke the
    unused successor, insert a new active token, return it) instead of
    revoking the family. All other revoked presentations keep today's
    theft path (family revoke). Log a distinct metric/event on grace hits.
  - `server/src/utils/errors.js` / auth controller — reuse/grace responses
    keep the existing 401 envelope; ensure the hint+refresh cookies are
    cleared on true-reuse rejections (ties into Issue 3).
  - `server/test/session.test.js` — the existing theft test
    ("treats a reused refresh token as theft…") must be adapted: age the
    rotated token's `revoked_at` beyond the grace window (fixture update)
    before replaying, preserving its intent; add the concurrent-duplicate
    and successor-used cases (Test Plan §4).
- **Proposed fix:** client lock first (eliminates same-browser duplicates —
  the common case — with zero server-semantics change), server grace
  second (covers reload-lost-response and non-cooperating clients),
  epoch guard third (logout race). Ship order: epoch guard + Web Locks
  (pure client, no security-posture change) → server grace behind the
  documented trade-off below.
- **Risk:** Medium for the server grace window — it *intentionally*
  narrows theft detection: a predecessor token replayed within the grace
  window (and only while its successor is unused) mints a continuation
  instead of killing the family. Mitigations: keep the window short
  (≤10 s), require successor-unused, log/metric every grace hit, and keep
  full family-revoke for stale or post-use replays. Client Web Locks:
  low risk (Chromium/Edge/Firefox/Safari ≥16.4 support it; fallback path
  preserves current behaviour). **The grace semantics change needs
  explicit product/security approval before implementation.**
- **Tests required:** concurrent duplicates (×3 same-token parallel refresh
  → no family death, final cookie valid, session usable), stale replay →
  family revoked (adapted existing test), replay after successor used →
  family revoked, reload-during-refresh simulation, two-tab browser test,
  logout-during-refresh epoch test, plus the full 44-test baseline
  (Test Plan §4).

---

## Sequencing, rollback, and acceptance

1. **Issue 2** (credential alignment + `.env.example` comment) — unblocks
   override-free local runs for everything after. Rollback: re-run
   `db:setup` with the prior password.
2. **Issue 3** (session-hint cookie) — small, independent, reduces log
   noise that otherwise masks Issue 4 signals. Rollback: client ignores
   the hint (server cookie harmless).
3. **Issue 4 client parts** (Web Locks + epoch guard) — no server change.
4. **Issue 4 server grace** — only after explicit approval of the
   trade-off; rollback = revert `rotateRefreshToken` branch (cookies in
   flight remain valid; behaviour returns to strict reuse).
5. **Issue 1 observability** — land with step 2/3 timeframe; configuration
   changes only on evidence from the soak procedure.

**Acceptance for the phase:** backend suite green (44 baseline + new
session/cookie tests), frontend build green, Phase 3 browser smoke flows
(auth, token lifecycle, realtime) still passing, zero 5xx in the soak
procedure, and a plain `node src/server.js` start healthy as the
`queueease` DB user. No schema changes are required by any item except
possibly an index on `refresh_tokens(family_id)` if grace queries need it
(check existing indexes first during implementation).
