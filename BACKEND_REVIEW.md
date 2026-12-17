# BACKEND_REVIEW.md

## Test run
- Command: `npm test` (server workspace)
- Result: 6 test files, 44 tests, all passing (latest run).
- README documents 44 tests (36 baseline + 8 session-security).

## 1. Database schema and relationships
- 11 tables: users, services, queues, counters, counter_staff, tokens, token_history, notifications, system_settings, schema_migrations, refresh_tokens.
- FKs with appropriate ON DELETE policies; unique constraints enforce daily token numbers and one active token per customer per queue via generated `active_guard`.
- Versioned migration runner: `0001_baseline.sql` (frozen), `0002_refresh_tokens.sql` (frozen), checksum drift detection, `GET_LOCK` advisory lock, status/dry-run commands.
- Tested: setup/reset, schema apply, seed, migration status/apply on fresh and existing databases.

## 2. Authentication and authorization
- bcrypt password hashing; short-lived JWT access tokens (default 15m) with issuer/audience/sid/jti claims; deactivation checked per request.
- Rotating refresh tokens stored as SHA-256 hashes, grouped into login families. Reuse detection revokes the whole family.
- Refresh cookie: `HttpOnly`, `SameSite=Lax`, `Path=/api/auth`, `Secure` in production. Never returned in JSON.
- Access token kept in browser memory only (not localStorage).
- RBAC guards on all private routes; staff scoped to assigned counters.
- Legacy bearer tokens without a `sid` claim remain valid until expiry (backwards compatibility).
- CSRF origin validation on cookie-backed endpoints (`CLIENT_ORIGIN` allow-list or same host).
- Tested: auth.test.js (6) + session.test.js (8).

## 3. API endpoints
- Public, auth, customer, staff, admin routers; consistent JSON envelope.
- Auth endpoints: register, login, refresh, logout, logout-all, me, sessions (list), sessions (delete all others), sessions/:familyId (revoke one).
- Tested across auth, customer-token, staff-workflow, admin, socket, session suites.

## 4. Security
- Parameterized SQL; Zod validation; Helmet/CORS; credentialed CORS; rate limiting (in-memory, per process).
- Access tokens in memory only; refresh token in HttpOnly cookie; session revocation on logout/password change/device revoke.
- No critical bugs found.

## 5. Queue logic
- Transactions + `SELECT ... FOR UPDATE` row locking on every token transition (generate, call, recall, skip, complete, cancel).
- Invalid transitions return 409; `token_history` audit rows written inside transactions.
- Tested: customer-token, staff-workflow.

## 6. All 44 test names and what they verify
### auth.test.js (6)
1. reports service health and public configuration — health/config/ready.
2. validates registration input and rejects duplicate emails — validation/duplicate.
3. signs in valid users and rejects invalid credentials — login.
4. enforces authentication and role boundaries — RBAC.
5. updates profile details and rotates the password — profile/password.
6. blocks deactivated accounts from signing in — deactivation.

### session.test.js (8)
1. issues HttpOnly refresh cookie and refreshes into new access token.
2. treats reused refresh token as theft and revokes whole family.
3. revokes access token immediately on sign-out.
4. lists active sessions and revokes specific device.
5. revokes other sessions after password change.
6. rejects cookie-backed requests from untrusted origin.
7. keeps legacy bearer tokens without session claim working.
8. rejects malformed session identifiers.

### customer-token.test.js (8)
1. lists active services with live queue information.
2. generates tokens and computes live position.
3. prevents a second active token for the same service.
4. returns live customer overview and token history.
5. prevents customers from reading another customer token.
6. cancels a waiting token once and records transition.
7. respects administrator cancellation setting.
8. stored customer notifications for token events.

### staff-workflow.test.js (8)
1. exposes only counters assigned to signed-in staff.
2. creates two waiting tokens in FIFO order.
3. opens counter and calls first token.
4. recalls and completes active token.
5. skips no-show and calls same token again.
6. prevents staff from serving at another team member counter.
7. blocks calling tokens when queue paused or counter closed.
8. reports queue statistics after workflow.

### admin.test.js (10)
1. returns dashboard snapshot and queue board.
2. creates, searches, updates, deactivates and deletes staff accounts.
3. creates customers but protects accounts that own token history.
4. creates, validates, updates and deletes services.
5. manages counters, staff assignments and references.
6. pauses, closes and reopens a service queue.
7. lists, filters, inspects and cancels tokens.
8. reads and updates validated system settings.
9. serves analytics across supported ranges.
10. exports CSV reports for every dataset.

### socket.test.js (4)
1. rejects sockets without a valid token.
2. announces authenticated identity and role.
3. broadcasts queue updates and personal notifications in real time.
4. broadcasts administrator queue status changes.

## 7. Bugs / warnings / untested
- No critical bugs found.
- Untested: browser E2E, load/concurrency stress, socket reconnection after network drop, CSV cell-level reconciliation, Docker runtime (Docker not installed locally).
- Documentation note: README, docs/DECISIONS.md, docs/09_OPERATIONS.md, docs/05_TESTING_AND_RESULTS.md all updated to reflect 44-test suite and Phase 3 session security.

## Tested vs inspected
- Tested: all 44 integration tests above against real MySQL.
- Inspected only: schema SQL, controllers/services source, security middleware, docs; no manual runtime beyond tests/build.
