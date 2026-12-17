# KILO_FINAL_SPRINT_REPORT.md

## Role and constraints
Independent backend/reporting engineer for QueueEase final sprint.
- Did NOT modify any OpenCode-owned source files.
- Did NOT modify package.json / package-lock.json.
- Did NOT reset the database or delete existing data.
- Did NOT implement duplicate functionality.
- Could NOT run automated tests: MySQL is not reachable on 127.0.0.1:3307 (ECONNREFUSED), so vitest globalSetup fails before any suite runs.

## 1. Notification infrastructure — reviewed (not modified)
Files inspected: `server/src/services/notification.service.js`, `server/src/realtime.js`, `server/src/socket/index.js`, `server/src/routes/customer.routes.js`, `server/src/controllers/customer.controller.js`, `server/src/services/queue.service.js`.

### What exists
- `createNotification(connection, …)` — persists a notification row inside the caller's transaction (used by queue.service for every state transition).
- `deliverNotification(row)` — emits `notification:new` to the Socket.IO room `user:<userId>` via `realtime.js`.
- `emitQueueUpdate(payload)` / `emitQueueStatus(payload)` — broadcast `queue:update` to the `authenticated` room.
- Socket handshake authenticates JWT and joins each socket to `authenticated`, `role:<role>`, and `user:<userId>` rooms.
- Customer HTTP routes: `GET /api/customer/notifications` (paginated + unread count), `PUT /api/customer/notifications/:id/read`, `POST /api/customer/notifications/read-all`.
- `markAsRead` enforces ownership; `markAllAsRead` bulk-updates.
- Notifications are created+delivered for: token generated, cancelled (customer/admin), called, recalled, skipped, called again, completed, and queue paused/closed (to all active tokens in the queue).

### Assessment
Infrastructure is complete and correct: persistence + realtime delivery are coupled inside transactions, ownership is enforced, and Socket.IO rooms target the right user. No missing core real-time customer notification flow for the five-state lifecycle.

### Gaps (documented future work, not in UML scope)
- No notification preferences / opt-out per type.
- No scheduled near-turn reminders (e.g. "your turn in ~10 min").
- No e-mail/SMS/push provider adapter (in-app only, per NFR-11 / D-10).
- No realtime broadcast when a notification is marked read (client must poll or rely on socket state).
- No dedicated `notification.test.js` or `analytics.test.js` file (notification covered indirectly by customer-token + socket tests; analytics covered indirectly by admin tests).

## 2. Analytics APIs and database queries — reviewed (not modified)
File inspected: `server/src/services/analytics.service.js`.

### What exists
- `getTodaySummary()` — token counts by status for `CURDATE()`, avg wait/service minutes, plus people/counters/queues counts.
- `getAnalytics(range)` — today summary + daily series, service breakdown, status distribution, peak hours (24 buckets) over `DATE_SUB(CURDATE(), INTERVAL ? DAY) .. CURDATE()`.
- All SQL parameterized; zero-days filled in JS so charts are continuous; `decimal()` rounding; `en-IN` labels.

### Assessment
Correct and complete for operational analytics. Queries join `tokens -> queues -> services` and aggregate from committed rows (no in-memory simulation). No advanced/predictive analytics (out of scope per D-10).

### Concerns
- `queue_date` / `CURDATE()` uses MySQL server local time; `BUSINESS_TIMEZONE_OFFSET` (`+05:30`) is validated in env but NOT applied to analytics or queue-day boundaries — multi-timezone correctness is not implemented (documented limitation).
- Reports run live against `tokens`; no caching / pre-aggregation (acceptable at course scale).

## 3. Security and concurrency — reviewed (not modified)
### Authentication / sessions (already implemented and tested)
- Access token: JWT with `sub`, `role`, `jti`, optional `sid`; issuer/audience enforced; short TTL (`ACCESS_TOKEN_TTL`, default 15m). Returned in JSON body (accessible to JS — XSS exposure documented).
- Refresh token: 48-byte random, SHA-256 hash stored only, HttpOnly `qe_refresh` cookie (SameSite=Lax, path `/api/auth`, Secure in production), rotation serialized with `SELECT ... FOR UPDATE`, reuse revokes the whole family, family revoked on sign-out/password-change/deactivation.
- CSRF: `trustedOrigin` middleware on cookie-backed endpoints.
- Deactivation checked per request in `authenticateToken` and `rotateRefreshToken`.
- Legacy bearer tokens without `sid` remain valid until expiry (backwards compat).

### Queue concurrency
- `withTransaction` + `SELECT ... FOR UPDATE` on service, queue, token, counter rows in every mutation.
- `active_guard` generated column enforces at most one WAITING/CALLED token per customer per queue at the DB level.
- Invalid transitions return HTTP 409, never persisted; every accepted transition writes `token_history` audit row.

### Gaps / residual risks
- Rate limiting is in-memory per process (not shared across instances).
- No refresh-token revocation by device beyond family rotation (implemented); no access-token denylist beyond session revocation (access tokens valid until expiry unless family revoked).
- No CSP beyond Helmet defaults.
- Demo seed credentials are public (academic; must be rotated before production).

## 4. QR token API requirements — reviewed
- NOT implemented. Deliberately out of scope (DECISIONS.md D-10; docs/07 LIMITATIONS; roadmap Phase 6C est. 24–40 h).
- No QR dependency in `client/package.json` or `server/package.json`; no QR route/controller/service/component; tokens rendered as text labels only (`TokenDetailModal.jsx`).
- `grep QR` hits only planning docs. Confirmed absent from code.

## 5. Test status
Test files present (6 suites): auth, customer-token, staff-workflow, admin, socket, session.
- Last recorded result: 45 integration tests passing (auth 6, customer-token 8, staff 8, admin 10, socket 4, session 9).
- Earlier reviews citing "36 tests" are stale; session.test.js adds 9.
- `npm test` could not run in this session: MySQL unavailable on port 3307 → `globalSetup.js` `ECONNREFUSED`. No code-level test failure can be attributed to the dependency update.

## 6. Dependency/security hardening (Task B, completed separately)
- `npm audit` initially: 2 high (`ws` GHSA-37g9-w4hg-h9qr via `engine.io-client` ← `socket.io-client`).
- `npm audit fix` applied (no --force): removed 1 package, changed 1 package → **0 vulnerabilities**.
- `npm run build` (Vite) succeeded after update.
- `RELEASE_HARDENING_KILO.md` documents this.

## 7. Completed changes (this sprint)
None to application source — no OpenCode-owned files were modified. Deliverable is this report only.

## 8. Unresolved issues / recommendations
| # | Issue | Severity | Recommendation |
|---|-------|----------|----------------|
| 1 | MySQL unavailable; tests cannot run | High | Start MySQL on 127.0.0.1:3307 (or update `.env` DB_PORT) and rerun `npm test` before release. |
| 2 | `BUSINESS_TIMEZONE_OFFSET` validated but unused | Medium | Apply offset to `queue_date` boundaries and analytics `CURDATE()` calls, or document server-local-time assumption. |
| 3 | Access token in JSON body (XSS-readable) | Medium | Consider short access TTL + refresh rotation (already 15m default) and CSP hardening. |
| 4 | In-memory rate limiting | Medium | Redis-backed store for multi-instance deploys (documented future work). |
| 5 | No dedicated notification/analytics test files | Low | Add `notification.test.js` and `analytics.test.js` for direct coverage. |
| 6 | QR token API | Out of scope | Per D-10; do not implement unless scope changes. |
| 7 | Demo seed credentials public | High (prod only) | Rotate/remove before any production deployment. |

## Conclusion
Backend notification, analytics, security, and concurrency implementations are complete and UML-aligned. QR is correctly out of scope. The only blocker to verifying correctness is the unavailable MySQL instance; no source changes are required from this review.
