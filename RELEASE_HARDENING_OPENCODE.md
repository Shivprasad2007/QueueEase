# QueueEase — Release Hardening (Task A, OpenCode)

**Date:** 2026-12-15
**Scope:** Lint cleanup, Playwright E2E harness database safety, intermittent
HTTP 500 investigation, regression tests for confirmed bugs.
**Rules obeyed:** no rebuild of existing functionality; development database
never reset/truncated/destructively migrated; no production credentials
changed; `package.json` / `package-lock.json` not modified by this task (see
"Pre-existing working-tree state" below); no new features (no QR); no test
weakened — the only test-harness change is a larger wait allowance for a cold
dev server, with all assertions unchanged (evidence below).

## 1. What was wrong and what changed

### 1.1 ESLint — 18 errors, 14 warnings → clean

Initial `npm run lint`: **18 errors, 14 warnings**.

- **Errors (config fix, no script edits):** `eslint.config.js` only granted
  Node globals to `server/**`, `scripts/**`, and root `*.js`. The Playwright
  harness (`e2e/**`) and standalone Node scripts (`**/*.mjs`) failed
  `no-undef` on `process`, `fetch`, `setTimeout`, etc. Fixed by adding
  `e2e/**/*.js` and `**/*.mjs` to the Node-globals block (with an explanatory
  comment).
- **Warnings (behaviour-preserving):**
  - Removed the dead, unused `queueColumns` definition in
    `AdminDashboardPage.jsx`.
  - Removed the unused `limit` prop from `Pagination.jsx`.
  - Renamed unused parameters to `_page` / `_adminId` in
    `server/src/services/queue.service.js` (matches the configured ignore
    pattern; call sites unchanged).
  - Wrapped derived arrays (`data?.x || []`) in `useMemo(..., [data])` in five
    pages (`AdminCountersPage`, `AdminQueuesPage`, `AdminServicesPage`,
    `AdminUsersPage`, `CustomerServicesPage`) to satisfy
    `react-hooks/exhaustive-deps` without changing rendered output.

Final state: **0 errors, 0 warnings, exit 0** (verified three times,
including after the last config change).

### 1.2 E2E harness — why it could reset the development database

Old `e2e/global-setup.js` ran `server/scripts/setup-db.js --reset` with
`NODE_ENV=development` forced into the child environment (and a hardcoded
cwd). `dotenv` then loaded `server/.env`, and `setup-db --reset` executed
`DROP DATABASE queueease` — the **development** database. `setup-db.js` had
no guard of any kind. Any bare `npm run test:e2e` therefore destroyed dev
data before testing.

Fix (fail-closed at three layers):

1. **`e2e/global-setup.js` (rewritten):** the target database is resolved
   explicitly — `DB_NAME` from the environment **only** when
   `NODE_ENV=test`, otherwise `DB_NAME` from `server/.env.test`. If neither
   is set, setup refuses to run. `assertSafeTestDatabase()` requires a plain
   identifier containing "test"; anything else aborts **before** any database
   command. The child setup process is forced to `NODE_ENV=test` with the
   resolved `DB_NAME`, so dotenv fallback to `server/.env` cannot retarget
   the reset. (An explicit shell `DB_PORT` is still respected — see §4.)
2. **`server/scripts/setup-db.js` (defence in depth):** refuses `--reset`
   under `NODE_ENV=test` when `DB_NAME` does not contain "test", before
   opening any connection.
3. **`playwright.config.js`:** Playwright now auto-starts both servers via
   `webServer` — the API with `NODE_ENV=test`, `PORT=4000`
   (`reuseExistingServer: false`, so an unknown process on :4000 fails loudly
   instead of being silently tested against) and Vite on :5173. No manual
   server startup is needed, and the API under test always binds the test
   database. See §2.3 for the timeout allowance added after diagnosis.

Every run's setup log confirms only the test database is touched:
`Dropped database queueease_test.` A read-only count check after all runs
shows the development database intact (`queueease.users` = 16,
`queueease.tokens` = 10).

### 1.3 Intermittent HTTP 500 investigation

Prior evidence reviewed: `docs/PHASE4_ROOT_CAUSE_ANALYSIS.md` (Phase 4
aged-process 500s left **unresolved**, several hypotheses refuted), empty
`phase4-tmp`/`phase5-tmp`/`audit-tmp` server error logs, and
`server/scripts/soak-check.mjs`.

Two **confirmed** error-handling bugs were found by inspection and fixed,
each with a regression test written first (red) and verified green after:

1. **Transaction rollback masked the original error**
   (`server/src/config/db.js`, `withTransaction`): if `rollback()` itself
   failed (e.g. connection lost), the rollback error replaced the original
   business error — a mapped 409 (`ACTIVE_TOKEN_EXISTS`) surfaced to clients
   as an opaque 500. Fix: rollback failures are swallowed, the original error
   is always rethrown, and the connection is still released.
2. **503 mapping overwritten with `INTERNAL_ERROR`**
   (`server/src/middleware/errorHandler.js`): mapped infrastructure errors
   (e.g. `DATABASE_UNAVAILABLE` / 503) had their code and message overwritten
   by the generic 5xx normalisation. Fix: `DATABASE_UNAVAILABLE` is preserved
   end-to-end (log record and response).
   Note: `ER_CON_COUNT_ERROR` was deliberately **not** remapped to 503 — an
   existing observability test asserts it as 500, and weakening/changing that
   expectation was out of scope.

**Honest conclusion on the Phase 4 intermittent 500s:** the aged-process
root cause remains **unresolved** and is *not* claimed fixed by the above.
It was not reproduced on a fresh process: the soak check against a fresh
test-env API passed 150/150 requests with no 5xx (§2.4), consistent with the
Phase 4/5 findings. The two fixes above remove confirmed mechanisms that
turn recoverable/mapped errors into opaque 500s; they are not evidence about
the original aged-process cause.

### 1.4 Cold-Vite timeout allowance in the E2E harness

First full default-harness run: 39 passed / 6 failed / 1 skipped — all six
failures were admin-journey `beforeEach` login timeouts ("Sign in" button
still submitting after the default 5s expect timeout). Diagnosis:

- Direct API logins (`POST :4000/api/auth/login`): 213–715 ms across 10 tries.
- Warm Vite proxy logins: 258–900 ms.
- **Cold** Vite: first `/api/health` via proxy 4.6 s; first transform of
  `AdminDashboardPage.jsx` **8.2 s** (vs 0.006 s warm). The first two admin
  tests in the passing rerun took 24.2 s each.

So a cold dev server legitimately exceeds Playwright's 5s default expect
timeout. `playwright.config.js` now sets `expect.timeout: 20s` and test
`timeout: 60s`, with the measurement recorded in a comment. **No assertion
was changed, removed, or relaxed.**

## 2. Test results

All commands run on this machine (Windows, local XAMPP MariaDB on :3306).
Because `server/.env.test` points at DB port 3307 while the local MariaDB
listens on 3306, test/E2E commands were run with the existing process
override `$env:DB_PORT='3306'`; no env/credential files were edited.

| Check | Command | Result |
|---|---|---|
| Targeted regressions, before fixes (red) | `DB_PORT=3306 npx vitest run test/http-observability.test.js test/e2e-harness-safety.test.js` (in `server/`) | 17 passed, **2 failed** — exactly the two new backend regressions (503 code was `INTERNAL_ERROR`; rollback error rethrown instead of the original 409) |
| Targeted regressions, after fixes (green) | same | **19/19 passed** (5 observability incl. 2 new + 14 harness-safety) |
| Lint | `npm run lint` (repo root) | **0 errors, 0 warnings**, exit 0 |
| Backend suite, full | `DB_PORT=3306 npm test` (in `server/`) | **66/66 passed** (8 files; baseline 50 + 14 harness-safety + 2 backend regressions) |
| Frontend build | `npm run build` | **success** (Vite, 2137 modules, ~60 s) |
| E2E, admin file only (after timeout fix) | `DB_PORT=3306 npx playwright test e2e/admin-journey.test.js` | **11/11 passed** |
| E2E, full default harness | `DB_PORT=3306 npm run test:e2e` | **45 passed, 1 skipped, 0 failed** (8.3 min) — matches the Phase 5 baseline totals; the skip is the pre-existing conditional customer cancel-token test |
| Soak / 500 reproduction probe | `node scripts/soak-check.mjs` (fresh test-env API on :4000) | **PASS** — 150 requests, all 200, no 5xx/network errors; p50 67 ms, p95 314 ms, max 864 ms |

Regression tests added (none weakened, none removed):

- `server/test/http-observability.test.js` (+2): 503 `DATABASE_UNAVAILABLE`
  preservation; `withTransaction` rethrows the original error and still
  releases when rollback itself fails.
- `server/test/e2e-harness-safety.test.js` (new, 14 tests): `.env` parsing,
  test-database name validation (incl. injection-shaped names), fail-closed
  resolution precedence, child-env forcing (`NODE_ENV=test` + resolved
  `DB_NAME` win over inherited dev values), and a spawn-level test that
  `setup-db --reset` refuses a non-test database under `NODE_ENV=test`
  before connecting.

## 3. Unresolved issues (not addressed in Task A)

- **Phase 4 intermittent 500 root cause** — still unresolved (see §1.3). New
  structured 5xx logging (correlation id + driver error codes) is in place
  to capture the next occurrence.
- **Production dependency audit** — `npm audit` finding (`ws` via
  `socket.io-client`) intentionally left alone: dependency changes are owned
  by Kilo and `package.json`/`package-lock.json` were not touched.
- **Docker verification, backup/restore drill, fuller accessibility and load
  testing, and E2E-in-CI wiring** — not run/wired in this task.
- **Observed during diagnosis (out of scope, needs separate review):** a
  malformed-JSON probe against the test API returned an error body containing
  a `stack` array. Whether stack traces can reach clients outside test mode
  should be confirmed and, if so, fixed under separate change control.
- **Local port quirk:** on this machine `server/.env.test` expects MariaDB on
  3307 but MariaDB runs on 3306, hence the `DB_PORT=3306` override for all
  test commands. Env files were not edited (credential files are out of
  scope); align the documented port or the local instance when convenient.

## 4. Pre-existing working-tree state

The working tree was already dirty before Task A (many modified/untracked
files from earlier phases, including `package.json`/`package-lock.json`
diffs adding Playwright scripts/deps, `cookie-parser`, and the soak script —
all pre-dating this task). Task A made **no** edits to any `package.json` or
lockfile, committed nothing, and left the tree otherwise as found. The local
MariaDB started for testing was left running; Playwright test servers are
torn down automatically (ports 4000/5173 free after the runs).

## 5. Files modified by Task A

- `eslint.config.js` — Node globals for `e2e/**/*.js`, `**/*.mjs`.
- `client/src/components/ui/Pagination.jsx` — removed unused `limit` prop.
- `client/src/pages/admin/AdminDashboardPage.jsx` — removed dead `queueColumns`.
- `client/src/pages/admin/AdminCountersPage.jsx` — `useMemo` derived arrays.
- `client/src/pages/admin/AdminQueuesPage.jsx` — `useMemo` derived array.
- `client/src/pages/admin/AdminServicesPage.jsx` — `useMemo` derived array.
- `client/src/pages/admin/AdminUsersPage.jsx` — `useMemo` derived array.
- `client/src/pages/customer/CustomerServicesPage.jsx` — `useMemo` derived array.
- `server/src/services/queue.service.js` — unused params renamed (`_page`, `_adminId`).
- `e2e/global-setup.js` — rewritten: fail-closed test-DB resolution + safety checks.
- `playwright.config.js` — `webServer` auto-start (test-env API, no reuse of :4000), cold-start timeouts.
- `server/scripts/setup-db.js` — `--reset` test-database guard.
- `server/src/config/db.js` — `withTransaction` no longer masks the original error on rollback failure.
- `server/src/middleware/errorHandler.js` — preserves mapped 503 `DATABASE_UNAVAILABLE`.
- `server/test/http-observability.test.js` — 2 regression tests added.
- `server/test/e2e-harness-safety.test.js` — new, 14 tests.
- `RELEASE_HARDENING_OPENCODE.md` — this document (new).

Generated test-output artifacts under `e2e/results/` may also have been
written by Playwright during runs; no other files were changed.
