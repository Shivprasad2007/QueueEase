# QueueEase — Phase 5 Test Results

**Date:** 2026-12-15 (runs executed 2026-12-14/15 local time)
Baseline = recorded before any Phase 5 change. After = final Phase 5 state.
No passwords, tokens or cookie values appear in this document (booleans and
statuses only). Companion: [`PHASE5_IMPLEMENTATION_REPORT.md`](./PHASE5_IMPLEMENTATION_REPORT.md).

---

## 1. Summary (before → after)

| Suite | Before (baseline) | After (Phase 5) | Verdict |
|---|---|---|---|
| Backend Vitest (`server`, `npm test`, `DB_PORT=3306` override for this machine's MariaDB) | **44/44 pass** (6 files, 36.59 s) | **50/50 pass** (7 files, 40.06 s) | ✅ 44 preserved + 6 new (3 session-hint/duplicate-semantics, 3 HTTP observability) |
| Frontend production build (`client`, `npm run build`) | Success (15.74 s) | Success (11.26 s) | ✅ |
| Staff E2E (`e2e/staff-journey.test.js`) | 10/10 (Phase 1 result) | **10/10 pass** | ✅ preserved |
| Customer E2E (`e2e/customer-journey.test.js`) | No automated run recorded in Phases 1–4 | **8 pass, 1 self-skipped, 0 fail** | ✅ (skip is pre-existing conditional in the test) |
| Admin E2E (`e2e/admin-journey.test.js`) | No automated run recorded in Phases 1–4 | **11/11 pass** | ✅ |
| Error-handling E2E (`e2e/error-handling.test.js`) | No automated run recorded in Phases 1–4 | **13/13 pass** | ✅ |
| Auth-session E2E (`e2e/auth-session.test.js`, new) | — (did not exist) | **3/3 pass** | ✅ new regression coverage |
| Load/soak (`server/scripts/soak-check.mjs`, new) | Phase 4 experiments only (450/450, ad-hoc scripts) | **150/150 ×200**; idle-eviction variant **60/60 ×200** | ✅ reproducible script |
| DB connectivity (plain dev env) | `queueease` auth **failed 1045** | Connects as `queueease@%`; plain backend health 200 + login 200 | ✅ fixed |

**Totals:** backend 50/50; browser E2E 45 passed + 1 skipped + 0 failed
(46 tests across 5 files); frontend build success; soak PASS.

---

## 2. Backend tests (detail)

Full Vitest run after all changes (`NODE_ENV=test`, test DB reset+seeded by
the suite's own global setup — test DB only):

- `test/admin.test.js` — 10 passed
- `test/auth.test.js` — 6 passed
- `test/session.test.js` — **11 passed** (8 pre-existing, incl. the unmodified
  “reused refresh token is theft” test, + 3 new below)
- `test/staff-workflow.test.js` — 8 passed
- `test/customer-token.test.js` — 8 passed
- `test/socket.test.js` — 4 passed
- `test/http-observability.test.js` — **3 passed** (new file)

**New tests added in Phase 5:**

| Test | Asserts |
|---|---|
| session: hint set on login + rotation, cleared on logout | `qe_session_hint=1`, not HttpOnly, `Path=/`; logout expires hint + refresh cookies |
| session: rejected refresh (no cookie, stale hint sent) | 401 **and** hint cleared in response |
| session: direct-API concurrent duplicate refresh ×3 | statuses exactly `[200, 401, 401]`; successor revoked — strict theft semantics preserved (no grace window). Legitimate browsers are protected client-side by Web Locks (proved by E2E below) |
| observability: correlation id | `X-Request-Id` minted; well-formed client id honoured; malformed/oversized replaced |
| observability: log record shape | contains requestId/method/path/status and MySQL `errorCode/errno/sqlState`; does **not** contain the error message, passwords, cookies or auth data (sentinel-string checked) |
| observability: 500 handling | exactly one structured JSON log line; public response stays generic `500 INTERNAL_ERROR` |

## 3. Frontend build

`npm run build` in `client/` — success (11.26 s), same Vite/Rollup chunking
as baseline. No new warnings treated as failures.

## 4. Database credential sync (Task 1 evidence)

- Sync script (throwaway, deleted): `before_matches_working=false` →
  single `DB_PASSWORD=` line replaced → `after_matches_working=true`
  (length only, value never printed). Re-run after all test suites:
  `before_matches_working=true`, no replacement (test-DB setup runs during
  Vitest/E2E keep the shared account aligned with both env files).
- `setup-db --no-seed` (admin=root in-process, no `--reset`): *“Ensured
  database user queueease can access queueease; migrations up to date;
  ready (11 tables)”*.
- Grants unchanged: `ALL PRIVILEGES ON queueease.*` (+ pre-existing
  `queueease_test.*`); hash redacted everywhere.
- **Dev DB counts identical before/after** (and again at the very end):

  | Count | Before sync | After sync | Final (post-E2E) |
  |---|---:|---:|---:|
  | users | 16 | 16 | 16 |
  | tokens (total / COMPLETED / CANCELLED) | 10 / 6 / 4 | 10 / 6 / 4 | 10 / 6 / 4 |
  | services | 4 | 4 | 4 |
  | counters | 4 | 4 | 4 |
  | audit users (`audit%@queueease.test`) | 4 | 4 | 4 |
  | audit tokens | 4 | 4 | 4 |

  (“Today's queue” reads empty only because the calendar rolled to
  2026-12-15 during the runs; totals above are date-independent and intact.)
- Plain backend (no env overrides): `GET /api/health` 200, demo login 200
  (token presence asserted, never printed).

## 5. Auth API smoke (Tasks 2–4, dev backend)

Throwaway fetch script (deleted after use), statuses/flags only:

- login 200 → `qe_refresh` HttpOnly `Path=/api/auth`; `qe_session_hint`
  **not** HttpOnly `Path=/`
- refresh 200 → hint re-set (`qe_session_hint=1`)
- logout 200 → both cookies expired (`qe_refresh=`, `qe_session_hint=`)
- rejected refresh (hint only, no session) 401 → both cookies expired
- `GET /api/health` 200 with `X-Request-Id` response header present

## 6. Load / soak (Task 4 evidence)

`node scripts/soak-check.mjs` against the plain dev backend (seeded demo
accounts, read-only endpoints, concurrency 5):

| Run | Result | Latency |
|---|---|---|
| Default: 150 requests, no idle | **150/150 ×200**, exit 0, `RESULT PASS` | p50 52 ms, p95 161 ms, max 254 ms |
| Idle-eviction: 60 requests, `--idle-seconds=65` (past mysql2's 60 s pool idle eviction) | **60/60 ×200** after idle, exit 0, `RESULT PASS` | p50 42 ms, p95 104 ms, max 130 ms |

Server error log empty throughout (no 5xx lines to correlate). This does
**not** prove the Phase 3 aged-process 500s cannot recur — it proves the
reproducible procedure passes and that any recurrence will now be logged
with correlation id + driver error codes. Cause remains unresolved
(Phase 4 RCA §1).

## 7. Browser E2E (Task 5 evidence)

**Method (important):** the default `playwright.config.js` global setup runs
`setup-db --reset` against the **development** database and was **not** used.
Instead: test DB (`queueease_test`) reset+seeded fresh before each file,
backend run with `NODE_ENV=test` on :4000 (rate limiter disabled), existing
Vite dev server on :5173, and a temporary Playwright config identical to the
default but **without** `globalSetup` (created for the runs, deleted after).
Each journey file was run standalone from a fresh seed (same isolation as the
Phase 1 staff run) to avoid cross-file state coupling. Chromium (Desktop
Chrome device profile), 1 worker.

| File | Result | Notes |
|---|---|---|
| `e2e/auth-session.test.js` (new) | **3/3 pass** (24.8 s) | logged-out: **0** refresh requests on `/login` and `/`; logged-in reload: **exactly 1** refresh + hint/refresh cookie flags asserted; two tabs concurrent reload: both stay on dashboard, total refreshes ≤2, session usable after |
| `e2e/customer-journey.test.js` | **8 pass, 1 skipped** (42.4 s) | skip = pre-existing conditional in the cancel-token test (no eligible demo token in that ordering) |
| `e2e/staff-journey.test.js` | **10/10 pass** (1.0 m) | identical to Phase 1 baseline |
| `e2e/admin-journey.test.js` | **11/11 pass** (45.7 s) | dashboard, users, services, counters, queue control, tokens, analytics, reports, settings, profile, route guard |
| `e2e/error-handling.test.js` | **13/13 pass** (21.5 s) | login/registration validation, RBAC, unauthenticated redirects, 404 |

Transparency note: the first auth-session run was 2/3 — the two-tab test
itself had a bug (second tab reloaded from `about:blank` without navigating
to the dashboard). The test was fixed (explicit navigation, then concurrent
reloads) and the rerun passed 3/3. No application change was made for that
failure; the application behaviour (Web Locks serialization) was what the
fixed test then verified.

## 8. Regression statement

- Backend: 44/44 baseline **preserved inside** 50/50 (no test removed or
  weakened; the theft-revocation test is byte-unchanged in intent and passes).
- Browser: staff journey identical to its Phase 1 green baseline (10/10);
  customer/admin/error journeys green on first automated execution here.
- Frontend build green before and after.
- Dev database: counts identical at every checkpoint; audit accounts/tokens
  retained; no reset performed at any point.
- Servers left running: MariaDB :3306, dev backend :4000 (plain start,
  health 200), Vite :5173.

## 9. Reproduce

```bash
# Backend (needs local MariaDB/MySQL with queueease_test; on this machine
# MariaDB is on 3306 while .env.test says 3307, hence the DB_PORT override):
cd server && npm test            # 50/50 expected

# Frontend build:
cd ../client && npm run build    # success expected

# Soak (dev backend running on :4000):
cd ../server && npm run soak:check
cd ../server && node scripts/soak-check.mjs --requests=60 --idle-seconds=65

# E2E (WARNING: playwright.config.js as-is resets the DEVELOPMENT database.
# Use a NODE_ENV=test backend + a config without globalSetup, as in §7,
# unless/until the default harness is made test-DB-safe):
npx playwright test --config <no-globalSetup-config> e2e/auth-session.test.js
```
