# QueueEase — Testing and Results

**Execution date:** 30 November 2026  
**Command:** `npm test` (workspace `server`)  
**Result:** **36 / 36 passed — 0 failed, 0 skipped**  
**Overall duration:** 35.88 s final cold regression (22.54 s warm run)

---

## 1. Test environment

| Item | Value |
|------|-------|
| OS | Windows (win32) |
| Node.js | v24.22.1 |
| npm | 11.19.1 |
| MySQL | 8.4.13 LTS (local instance, test port configured in `server/.env.test`) |
| Test runner | Vitest 5.1.2 |
| HTTP assertions | Supertest 7 |
| Realtime client | socket.io-client 4.8.x |
| Database | `queueease_test` (isolated from development database) |
| Test mode | `NODE_ENV=test`, global rate limiting disabled, short stack traces enabled |

---

## 2. Strategy

1. **Real database, no mocks.** Every suite runs against MySQL with the production schema and seed data.
2. **Deterministic setup.** `test/globalSetup.js` invokes `scripts/setup-db.js --reset` with `NODE_ENV=test`, dropping and recreating `queueease_test` before the run.
3. **Safety guard.** `test/helpers.js` throws if `DB_NAME` does not contain `test`, preventing accidental destruction of a development database.
4. **Sequential files.** `fileParallelism: false` avoids cross-suite interference on shared tables.
5. **Per-suite isolation.** Each file starts with `resetRuntimeData()`: truncate tokens/history/notifications/queues, reopen counters, restore cancellation and refresh settings.
6. **Behaviour-focused cases.** Tests assert HTTP status, business codes, persisted state, audit history, notifications and realtime payloads — not implementation details.
7. **Realtime verification.** A real HTTP server + Socket.IO server is started on an ephemeral port and exercised with a real client.

### Suite layout

| File | Tests | Focus |
|------|------:|-------|
| `test/auth.test.js` | 6 | Health/config, registration, login, role boundaries, profile/password, deactivation |
| `test/customer-token.test.js` | 8 | Catalogue, generation, active-token guard, ownership, cancellation, notifications |
| `test/staff-workflow.test.js` | 8 | Assignment scope, FIFO, call/recall/skip/complete, pause/close guards, stats |
| `test/admin.test.js` | 10 | Dashboard, users, services, counters, queue status, tokens, settings, analytics, CSV |
| `test/socket.test.js` | 4 | Handshake rejection/identity, queue broadcast, personal notification, status broadcast |
| **Total** | **36** | |

---

## 3. Recorded run

```
 RUN  v5.1.2 E:/QueueEase/server

Dropped database queueease_test.
Ensured database user queueease can access queueease_test.
Applied db/schema.sql.
Applied db/seed.sql.
QueueEase database "queueease_test" is ready (9 tables).

 ✓ test/admin.test.js (10 tests) 2799ms
 ✓ test/auth.test.js (6 tests) 2950ms
 ✓ test/staff-workflow.test.js (8 tests) 1845ms
 ✓ test/customer-token.test.js (8 tests) 1257ms
 ✓ test/socket.test.js (4 tests) 1018ms

 Test Files  5 passed (5)
      Tests  36 passed (36)
   Duration  35.88s
```

A warm re-run of the same suite completed in 22.54 s; timing varies with cold module import and machine load. All 36 assertions pass in both runs.

---

## 4. Test cases and results

### 4.1 Authentication and identity — `auth.test.js`

| ID | Test case | Verifies | Result |
|----|-----------|----------|--------|
| TC-AUTH-01 | reports service health and public configuration | `/api/health` reports database connected; public config exposes system name/refresh; at least four services include queue estimates | PASS |
| TC-AUTH-02 | validates registration input and rejects duplicate emails | Invalid payload → `400 VALIDATION_ERROR` with field issues; duplicate email → `409 EMAIL_IN_USE`; valid registration returns `CUSTOMER` + token | PASS |
| TC-AUTH-03 | signs in valid users and rejects invalid credentials | Login returns user/token without `password_hash`; wrong password → `401`; `/auth/me` returns the session user | PASS |
| TC-AUTH-04 | enforces authentication and role boundaries | Missing/invalid token → `401`; customer blocked from admin/staff APIs; staff/admin allowed on their own scopes | PASS |
| TC-AUTH-05 | updates profile details and rotates the password | Profile fields persist; wrong current password → `401`; new password works and old fails | PASS |
| TC-AUTH-06 | blocks deactivated accounts from signing in | Admin deactivates a user; login → `403` with deactivation message | PASS |

### 4.2 Customer token lifecycle — `customer-token.test.js`

| ID | Test case | Verifies | Result |
|----|-----------|----------|--------|
| TC-CUS-01 | lists active services with live queue information | Array of services; `waitingCount`, `estimatedWaitMinutes`, `openCounters` present | PASS |
| TC-CUS-02 | generates tokens and computes live position | `201`; `WAITING`; label `GEN-NNN`; position ≥ 1; estimate ≥ 0; queue state; owner id; second service token also succeeds | PASS |
| TC-CUS-03 | prevents a second active token for the same service | Duplicate request → `409 ACTIVE_TOKEN_EXISTS` mentioning the existing label | PASS |
| TC-CUS-04 | returns the live customer overview and token history | Two active tokens; today’s generated count; unread count; token detail `{ token, history }` with actions | PASS |
| TC-CUS-05 | prevents customers from reading another customer token | Other customer → `403 FORBIDDEN` | PASS |
| TC-CUS-06 | cancels a waiting token once and records the transition | `CANCELLED`; `CANCELLED_BY_CUSTOMER` history; second cancel → `409 INVALID_TRANSITION` | PASS |
| TC-CUS-07 | respects the administrator cancellation setting | Setting `allow_customer_cancel=false` → customer cancel `403` with “disabled”; re-enabled after | PASS |
| TC-CUS-08 | stored customer notifications for token events | “Token generated” and “Token cancelled” exist; read-all updates > 0; unread becomes 0 | PASS |

### 4.3 Staff workspace — `staff-workflow.test.js`

| ID | Test case | Verifies | Result |
|----|-----------|----------|--------|
| TC-STF-01 | exposes only counters assigned to the signed-in staff member | Overview contains exactly the two assigned counters; unassigned counter workspace → `403 FORBIDDEN` | PASS |
| TC-STF-02 | creates two waiting tokens in FIFO order | Token A number < B; workspace waiting list ordered A then B; A position 1 | PASS |
| TC-STF-03 | opens the counter and calls the first token | Availability update succeeds; call-next returns A as `CALLED` at the counter; second call → `409 CURRENT_TOKEN_ACTIVE` | PASS |
| TC-STF-04 | recalls and completes the active token | Recall returns the label; complete → `COMPLETED`; repeat complete → `409 INVALID_TRANSITION` | PASS |
| TC-STF-05 | skips a no-show and calls the same token again | B called → `SKIPPED`; call-again → `CALLED`; complete → `COMPLETED`; customer receives four matching notifications | PASS |
| TC-STF-06 | prevents staff from serving at another team member counter | Unassigned staff call-next → `403 FORBIDDEN` | PASS |
| TC-STF-07 | blocks calling tokens when the queue is paused or the counter is closed | Paused queue → `409 QUEUE_NOT_OPEN`; closed counter → `409 COUNTER_CLOSED`; reopen succeeds | PASS |
| TC-STF-08 | reports queue statistics after the workflow | Final stats: 2 completed, 0 skipped/cancelled/waiting; 2 recent completed; skipped list empty (B was recalled and completed) | PASS |

> Note: TC-STF-05 proves the intermediate `SKIPPED` state and the `SKIPPED → CALLED` transition. TC-STF-08 correctly reflects the **final** persisted state, where the recalled token is `COMPLETED`, so the live `SKIPPED` counter is 0. The earlier assertion expecting 1 was corrected after execution exposed the semantic mismatch.

### 4.4 Administrator — `admin.test.js`

| ID | Test case | Verifies | Result |
|----|-----------|----------|--------|
| TC-ADM-01 | returns the dashboard snapshot and queue board | Summary, five status buckets, ≥4 queues, recent tokens, queue fields | PASS |
| TC-ADM-02 | creates, searches, updates, deactivates and deletes staff accounts | 201 with counter assignment; role search; detail; rename/clear counters; duplicate email `409`; ADMIN creation `400`; self-deactivate `403`; deactivated login `403`; delete then `404` | PASS |
| TC-ADM-03 | creates customers but protects accounts that own token history | Admin-created customer can log in and generate; delete with history → `409 USER_HAS_HISTORY`; deactivate succeeds | PASS |
| TC-ADM-04 | creates, validates, updates and deletes services | Create; duplicate prefix `409 SERVICE_EXISTS`; invalid prefix `400`; update; delete in-use service `409 SERVICE_IN_USE` | PASS |
| TC-ADM-05 | manages counters, staff assignments and references | Create; duplicate name `409`; assign staff; reject customer assignment `400`; update availability; served token makes counter undeletable `409 COUNTER_IN_USE`; temporary counter/service deleted | PASS |
| TC-ADM-06 | pauses, closes and reopens a service queue | PAUSED blocks new tokens `409 QUEUE_NOT_OPEN`; CLOSED status; invalid status `400`; reopen `OPEN` | PASS |
| TC-ADM-07 | lists, filters, inspects and cancels tokens | Status/service/search filters; detail history; admin cancel; `CANCELLED_BY_ADMIN` audit; repeat cancel `409`; invalid status filter `400`; missing token `404` | PASS |
| TC-ADM-08 | reads and updates validated system settings | Read; update and restore; unknown key `400`; invalid value `400`; empty payload `400` | PASS |
| TC-ADM-09 | serves analytics across supported ranges | 30-day range, 30 series points, 5 statuses, 24 peak hours, generated ≥ 1; invalid range `400` | PASS |
| TC-ADM-10 | exports CSV reports for every dataset | Four report types: `text/csv`, attachment filename, UTF-8 BOM, expected header; invalid type `400` | PASS |

### 4.5 Realtime — `socket.test.js`

| ID | Test case | Verifies | Result |
|----|-----------|----------|--------|
| TC-SOC-01 | rejects sockets without a valid token | Anonymous connection receives `connect_error` matching “authentication” | PASS |
| TC-SOC-02 | announces the authenticated identity and role | `connected` payload has customer `userId`, role `CUSTOMER`, timestamp | PASS |
| TC-SOC-03 | broadcasts queue updates and personal notifications in real time | Token creation emits `queue:update` (`TOKEN_GENERATED`, same queue, waiting ≥ 1) and `notification:new` (“Token generated”, token id, unread) | PASS |
| TC-SOC-04 | broadcasts administrator queue status changes | Admin PATCH emits `queue:update` with `QUEUE_STATUS` and `PAUSED`; queue reopened afterward | PASS |

---

## 5. Manual and end-to-end verification

Performed against the running development stack (Express on 4000, Vite on 5173):

| Check | Result |
|-------|--------|
| `GET http://localhost:4000/api/health` | `200` `{ status: "ok", database: "connected" }` |
| `GET http://localhost:5173/` | `200`, QueueEase HTML served by Vite |
| Vite proxy `GET /api/health` | `200`, same health payload |
| Login through proxy as admin | `200`, role `ADMIN`, JWT length 215 |
| Admin overview through proxy | `200`, summary and 4 service queues returned |
| Customer registration through proxy | `201`, session returned |
| Generate token through proxy | `201`, `GEN-002`, `WAITING`, position 1, estimate 0 min |
| Cancel generated token | `200`, `CANCELLED` |
| Customer notifications | 3 notifications, latest “Token cancelled” |
| Production client build | Success, 2,137 modules, chunked assets (see §6) |
| Production dependency audit | `npm audit --omit=dev` → **0 vulnerabilities** |

---

## 6. Production build result

`npm run build -w client` (Vite 6.4.6):

| Asset | Size | Gzip |
|-------|------|------|
| `index-*.js` (application) | 196.64 kB | 46.69 kB |
| `vendor-*.js` (React/Router/Axios) | 338.40 kB | 114.98 kB |
| `charts-*.js` (Recharts/D3) | 351.18 kB | 87.98 kB |
| `realtime-*.js` (Socket.IO client) | 31.45 kB | 9.79 kB |
| `icons-*.js` (Lucide) | 33.92 kB | 6.51 kB |
| CSS | 47.06 kB + 2.03 kB | 8.90 kB |

The manual chunk configuration removed the previous single-bundle (>500 kB) warning and lets unchanged vendor/chart code stay cached across releases.

---

## 7. Requirements covered by automated tests

| Requirement group | Covered by |
|-------------------|------------|
| FR-01, FR-02, FR-03 | TC-AUTH-02/03/05/06 |
| FR-04, FR-05, FR-06 | TC-CUS-01/02/03 |
| FR-07, FR-08, FR-09 | TC-CUS-04/06/07/08 |
| FR-10, FR-11, FR-12 | TC-STF-01…08 |
| FR-13, FR-14, FR-15 | TC-ADM-02/03/04/05 |
| FR-16, FR-17 | TC-ADM-06/07 |
| FR-18, FR-19, FR-20 | TC-ADM-08/09/10 |
| FR-21 | TC-SOC-03/04 |
| FR-22 | TC-AUTH-04, TC-CUS-05, TC-STF-01/06, TC-SOC-01 |

Full mapping: [06_RTM.md](06_RTM.md).

---

## 8. Known gaps in automated coverage

These are documented rather than implied:

1. **No browser E2E suite.** UI behaviour was verified by production build + manual smoke checks, not Playwright/Cypress. Component-level tests are a future enhancement.
2. **No load/stress test.** Uniqueness and locking are enforced by schema/transactions and exercised functionally, but throughput under hundreds of concurrent clients is not measured.
3. **External gateways are out of scope.** SMS/e-mail/WhatsApp delivery is not implemented, so no delivery tests exist.
4. **Socket reconnection/recovery path** is configured (`connectionStateRecovery`) but not explicitly tested after a forced disconnect.
5. **Report content** is validated by headers/BOM/format; exhaustive row-value reconciliation against SQL is not automated.
6. **Cross-browser/device matrix** is not automated; the responsive layout was checked in a desktop Chromium environment.
7. **Accessibility** is implemented structurally but not audited with axe or a screen reader.

---

## 9. How to reproduce

```bash
# 1. Configure a test database whose name contains "test"
#    (see server/.env.test; NODE_ENV=test)
# 2. From the repository root:
npm test
```

Expected: 5 files, 36 tests, all passing. The test database is dropped and reseeded automatically on every run.
