# QueueEase – Final Sprint Plan

**Purpose:** Bring the project to a release‑ready state without rebuilding existing functionality. The plan focuses on fixing the release gate, making the E2E harness safe, and clearing deployment blockers so the app can be deployed and verified today.

---

## 1. Inspection Summary (from the latest review)

| Category | Status |
|----------|--------|
| **Customer workflows** | Fully implemented – token generation, live dashboard, history, notifications, profile/password management. |
| **Staff workflows** | Fully implemented – counter assignment, call‑next, recall, skip, complete, call‑again, availability, live queue position. |
| **Admin workflows** | Fully implemented – CRUD for users/services/counters/queues, analytics, reports, settings, profile, active sessions. |
| **QR token functionality** | **Missing** – no QR dependency, no QR route/component/endpoint. (Deliberately deferred per D‑10.) |
| **In‑app notifications** | Implemented – persisted DB rows + Socket.IO `notification:new` to `user:<id>` room. No external channels (e‑mail/SMS/push) or scheduled reminders. |
| **External notifications** | **Missing** – no e‑mail/SMS/WhatsApp gateway, no scheduled “your‑turn‑in‑N‑minutes” reminder. |
| **Analytics & reports** | Partially implemented – operational dashboards (7/30‑day series, status distribution, peak hours, per‑service breakdown) + CSV exports. No predictive modelling, no saved/custom date‑range views, no staff‑counter performance UI beyond CSV. |
| **Authentication & authorization** | Fully implemented – bcrypt register/login, rotating HttpOnly refresh JWT family, role‑based route guards, CSRF trusted‑origin check, rate limiting, X‑Request‑Id correlation, session revocation. |
| **Socket.IO real‑time** | Fully implemented – JWT‑authenticated handshake, rooms (`authenticated`, `role:<role>`, `user:<id>`), emits `queue:update` and `notification:new` after transaction commit. Resilience (reconnect, polling fallback) present but not explicitly tested. |
| **Database schema & migrations** | Fully implemented – MySQL 8 InnoDB, 9 domain tables + `refresh_tokens`. Versioned migrations (`0001_baseline.sql`, `0002_refresh_tokens.sql`) with drift detection. |
| **Lint, test, production build** | Lint **fails** (18 `no‑undef` errors + 14 warnings). Production audit **fails** (2 high‑severity `ws` advisories via `socket.io-client`). E2E harness is destructive (resets dev DB, no `webServer` block). Backend Vitest passes 50/50. Production build green. |
| **Deployment configuration** | Dockerfile/Compose/Nginx exist but **never executed** end‑to‑end. CI defined but would currently fail at lint + audit. Working tree is dirty (many modified/untracked files). |

---

## 2. Exact Missing Features (not present at all or incomplete)

| Feature | State |
|---------|-------|
| **QR‑code token generation / check‑in** | No QR dependency, no QR route/component/endpoint. (Deferred per roadmap Phase 6C.) |
| **External notifications (e‑mail/SMS/push)** | Only in‑app persisted notifications + Socket.IO push. No gateway, no scheduled reminders. |
| **Password‑reset by e‑mail, MFA, account lockout** | Not implemented. |
| **Appointments / time‑slot booking, payments/billing** | Not in scope. |
| **Multi‑tenant / multi‑branch** | Not implemented. |
| **Native mobile / PWA installability & offline** | Not implemented. |
| **i18n / RTL** | Not implemented. |
| **Bulk CSV import, global audit‑log export/view, data‑retention/archival** | Not implemented. |
| **Horizontal scaling (Redis Socket.IO adapter, shared rate‑limit store, caching)** | Not implemented – single‑process only. |
| **Automated backups, monitoring/alerting stack** | Not implemented. |
| **Documentation drift (test‑count stale values, limitation claims)** | Needs reconciliation. |
| **Refresh‑cookie race residual** | Client‑side Web Locks + epoch guard cover normal multi‑tab use; reload‑abort can force re‑login. |
| **Intermittent HTTP 500 root cause** | Diagnosable via new correlation‑ID logs, but not yet fixed. |

---

## 3. Files Requiring Changes (to achieve a green release gate)

| File | Change needed | Owner / risk |
|------|---------------|--------------|
| `eslint.config.js` (root) | Extend Node globals (`process`, `console`, etc.) to `e2e/**/*.js` and `server/**/*.js|mjs` so lint errors `no‑undef` in `e2e/global-setup.js` and `server/scripts/soak-check.mjs` disappear. | Low risk – only adds globals; existing rules unchanged. |
| `server/scripts/soak-check.mjs` | Either add `/* eslint‑env node */` at top or scope‑ignore the `no‑undef` errors; or restructure to use `import`‑only patterns. | Low risk – script logic unchanged. |
| `e2e/global-setup.js` | Point at `queueease_test` database (never dev). Remove hard‑coded `cwd: 'E:/QueueEase'`. | Medium – must not reset the development database. |
| `playwright.config.js` | Add `webServer` block for test‑mode (Vite/preview) and remove the destructive global‑setup reset. | Medium – must keep CI deterministic. |
| `package.json` (root) | Update `verify` script to reflect new order; possibly add `audit` fix flag with explicit risk acceptance. | Low risk. |
| `server/package.json` | Upgrade `socket.io-client` from `^4.8.1` to a non‑advisory version (e.g., `4.8.2` or later) or record a risk acceptance. | Medium – must re‑run `socket.test.js` + E2E to verify no breakage. |
| `.env.example` / `server/.env*` | Ensure `JWT_SECRET` is strong, `COOKIE_SECURE=true` for production, DB passwords not the Compose defaults. | Low risk – env‑only. |
| `docs/07_LIMITATIONS_AND_FUTURE_WORK.md` / `README.md` | Reconcile test‑count numbers (36 → 50) and limitation claims. | Low risk – documentation only. |
| Git working tree | `git commit` / `git tag` from a clean tree. | Process‑level. |

---

## 4. Implementation Order (what to do **today**)

1. **Fix lint gate** – edit `eslint.config.js` to grant Node globals to `e2e/**/*.js` and `server/**/*.js|mjs`; add `/* eslint‑env node */` to `soak-check.mjs`. Run `npm run lint` and confirm **0 errors**.
2. **Fix production audit** – upgrade `socket.io-client` to the latest `4.8.x` (run `npm install socket.io-client@latest --save-exact`), then run `npm run test:watch` (or `socket.test.js`) to confirm no regressions. If upgrade is risky, add a formal risk‑acceptance comment in `package.json` and document it.
3. **Make E2E safe** – update `e2e/global-setup.js` to use `NODE_ENV=test` and point at the `queueease_test` database (never dev). Add a `webServer` block to `playwright.config.js` that starts the Vite preview server in test mode. Remove the hard‑coded `cwd`. Run the safe harness and verify **46/46** tests pass (or fix the 1 conditional customer skip).
4. **Reconcile documentation** – update `docs/07_LIMITATIONS_AND_FUTURE_WORK.md` test counts and `README.md` references so they match the actual 50 integration tests and 46 E2E tests.
5. **Commit & tag** – `git add .`, `git commit -m "release‑candidate: gate‑green"`, `git tag v1.0‑release‑candidate`. Ensure the working tree is clean before tagging.
6. **Optional Docker smoke test** – if Docker is available, run `docker compose up --build` with the minimal seed and execute a quick login → token → analytics flow against the published port. Document results; not required if Docker is unavailable.

---

## 5. Risks and Dependencies

| Risk | Mitigation |
|------|------------|
| **Lint changes break existing rules** | Only add globals; no rule removal. Run full lint after change. |
| **socket.io-client upgrade introduces API changes** | Run the existing socket test suite (`socket.test.js`) and the full Vitest suite after upgrade. If failures appear, pin to a compatible minor version and document. |
| **E2E harness change inadvertently resets production DB** | The updated `global-setup.js` explicitly checks `NODE_ENV === 'test'` and uses the `DB_NAME` that contains `test`; it refuses to run against a non‑test DB. |
| **Docker unavailable locally** | Document the blocker; the sprint can still finish without Docker execution. |
| **Undocumented env‑var changes cause runtime errors** | Keep `.env.example` in sync; any new required variables are added with defaults and clearly marked. |
| **Missing external notification gateway** | Out of scope for this sprint; will be a future phase (roadmap Phase 6C). |

---

## 6. Test Requirements (must pass before release)

| Test suite | Command | Success criteria |
|------------|---------|------------------|
| **Backend Vitest integration** | `npm run test` (inside `server`) | **50/50** tests green (auth, session, customer‑token, staff‑workflow, admin, socket, http‑observability). |
| **Frontend production build** | `npm run build` (inside `client`) | Green, produce `client/dist` with vendor/charts/icons/realtime chunks. |
| **Lint** | `npm run lint` (root) | **0 errors**, ≤ 14 warnings (warnings tolerated if pre‑existing). |
| **Production dependency audit** | `npm audit --omit=dev` | **0 high‑severity** advisories (or formal risk acceptance recorded). |
| **E2E (safe harness)** | `npm run test:e2e` (or `playwright test` with updated config) | **46/46** passed (or the 1 conditional customer skip is productised and documented). |
| **Soak/check script** | `node server/scripts/soak-check.mjs` | Should exit 0 (currently passes on recorded runs). |

---

## 7. Deployment Blockers (must be resolved before any production deploy)

1. **Release gate red** – `npm run verify` fails on lint (18 `no‑undef` errors) and on audit (2 high `ws` advisories). Must be fixed first.
2. **Unsafe default E2E harness** – currently resets the dev DB and has no `webServer` block; must be made test‑DB‑safe and deterministic.
3. **Unverified container path** – Dockerfile/Compose/Nginx exist but have never been executed end‑to‑end; no registry/host evidence.
4. **Seeds / secrets hygiene** – demo accounts with public credentials and Compose weak‑password defaults must be replaced before any shared deployment.
5. **Working tree not clean** – many modified/untracked files; release must be cut from a committed, tagged tree.
6. **Doc drift** – stale test‑count claims in `docs/07_LIMITATIONS_AND_FUTURE_WORK.md` and `README.md` mislead examiners/deployers.
7. **Intermittent HTTP 500 root cause** – still open; monitor `X‑Request‑Id`‑correlated 5xx logs after deploy.

**Non‑blockers for a demo/course deployment:** the app runs correctly locally (backend 50/50 on real MySQL, build green, browser journeys green under the safe harness), serves the SPA in production mode, and has health/ready probes.

---

## 8. Quick‑Start Checklist (what to run today)

```
# 1. Lint fix
npm run lint                     # should exit 0

# 2. Audit fix (upgrade socket.io-client)
npm install socket.io-client@latest --save-exact
npm run test:watch              # verify socket tests still pass

# 3. E2E safe harness
#    - edit e2e/global-setup.js → use test DB
#    - edit playwright.config.js → add webServer block, remove cwd
npm run test:e2e                # should pass 46/46

# 4. Reconcile docs
#    - update test counts in docs/07_LIMITATIONS_AND_FUTURE_WORK.md and README.md

# 5. Commit & tag
git add .
git commit -m "release‑candidate: gate‑green"
git tag v1.0-release-candidate
```

---

**End of FINAL_SPRINT_PLAN.md**