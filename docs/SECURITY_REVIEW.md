# QueueEase — Security Review

**Review date:** 24 December 2026
**Branch:** `feature/qr-token-system`
**Scope:** Review of the existing authentication/session system, RBAC, validation, database access, QR token system, public display, feedback, PWA/service worker, headers/CORS, dependency state and secrets hygiene. This is a code/config review plus executed automated tests, **not** a formal penetration test or compliance certification.

---

## 1. Executive Summary

QueueEase uses layered, server-side controls for authentication, authorization, input validation, transactional queue integrity and QR security. The final sprint added feedback, public display and PWA functionality while preserving these controls:

- The default Socket.IO namespace still requires a valid session-bound JWT.
- The public display uses a separate anonymous namespace and endpoint that expose only minimal queue labels/counters/counts and no customer PII, token IDs, feedback or signed QR references.
- Feedback is validated and limited to one submission per owned `COMPLETED` token.
- The service worker caches only public shell/static assets and does not cache `/api`, `/socket.io`, authenticated/credentialed requests, JSON or `no-store` responses. It is registered only in production builds.
- `GET /api/public/qr/validate` remains removed; signed QR references are never placed in URLs/query strings and access logs strip query strings.
- `npm audit --omit=dev` currently reports **0 vulnerabilities** after updating the lockfile `axios` resolution from `1.21.1` to `1.23.0`.

Remaining concerns are documented in §5; none is an unfixed critical/high code defect identified during this review. Production deployment still requires operational hardening (TLS, custom CSP, key management, removing demo accounts, monitoring, backups).

---

## 2. Verified Controls

### 2.1 Authentication, Passwords and Sessions

| Control | Evidence / behavior |
|---|---|
| Password hashing | bcrypt via `bcryptjs` with configurable `BCRYPT_ROUNDS` (4–15, default 10); `password_hash` is never returned by public/auth serializers. |
| Access tokens | Short-lived JWT (`ACCESS_TOKEN_TTL`, default 15m), signed with `JWT_SECRET` (min 32 chars), fixed `issuer: 'queueease'` and `audience: 'queueease-web'`; verified with algorithm from signer; includes `jti` and session `sid`. |
| Token storage on client | Access token is kept in memory only on the client; not persisted in localStorage. Logged-out bootstrap avoids speculative refresh requests. |
| Refresh tokens | Random 384-bit values; only SHA-256 hashes stored in `refresh_tokens`. Delivered only via `HttpOnly`, `SameSite=Lax`, `/api/auth`-scoped cookie (`Secure` by default in production). Rotation is transactional with `SELECT … FOR UPDATE`; reuse of a revoked token revokes the whole family. |
| Session revocation | Logout, logout-all, password change, device session revocation and account deactivation invalidate access to protected APIs. Access tokens carry `sid` bound to an active refresh-token family; inactive families are rejected by `authenticateToken`. |
| CSRF/origin checks | Cookie-backed state-changing auth routes use `trustedOrigin` (`Origin` allowlist or same-host check); CORS allowlist restricts browser origins with `credentials: true`; `SameSite=Lax` cookies add defense in depth. |
| Credential rate limiting | `/api/auth/register` and `/api/auth/login` are limited to 30 failed attempts per 15 minutes and skip successful requests. General API rate limit (600/15m) is enabled outside tests. |
| Demo accounts | Seed credentials are intentionally public for the academic demonstration only. They are clearly marked as demo-only and must be removed/rotated before any real deployment. |

### 2.2 Authorization and Role Isolation

- Route-level guards: `/api/customer/*` requires `CUSTOMER`; `/api/staff/*` requires `STAFF`; `/api/admin/*` requires `ADMIN`; default Socket.IO namespace rejects connections without/invalid access tokens.
- Ownership checks: customer token detail/cancel/feedback verify `tokens.customer_id = req.user.user_id`; feedback submission returns `403` for another customer's token.
- Staff scope: counter/service assignment is checked for counter workspace, call/recall/skip/complete/call-again, counter availability and QR scanning; a called token assigned to one counter cannot be scanned by staff assigned to another service/counter.
- Admin-only routes cover user management, services, counters, queue control, token oversight, settings, analytics, feedback listing and CSV exports.
- RBAC and ownership are covered by backend tests (`auth.test.js`, `admin.test.js`, `final-features.test.js`, `qr-scan.test.js`) and Playwright E2E (`error-handling.test.js`, `admin-journey.test.js`, `staff-journey.test.js`, `qr-workflow.test.js`).

### 2.3 Input Validation, SQL Safety and Error Handling

- Zod validates request bodies, params and query strings via `validate` middleware before controllers/services.
- Runtime environment values are schema-validated at startup (`env.js`), including DB name regex, secret minimum lengths, `QR_SECRET !== JWT_SECRET`, QR TTL max 86400s, and timezone format.
- SQL uses parameter placeholders (`?`) throughout services; dynamic identifiers are not built from user input. LIKE search terms are passed as parameters.
- JSON/form body size is limited to `100kb`; invalid JSON maps to a safe `400 INVALID_JSON`.
- Error handler returns a consistent envelope without stack traces in production. 5xx logs are single-line structured JSON with request id, method, path (query stripped), status/code and coarse DB fields only — no bodies, headers, cookies, query strings or PII.
- `morgan` access log token strips query strings so query parameters (e.g., legacy QR references) cannot leak into logs.
- Client renders server data through React escaping; no `dangerouslySetInnerHTML` usage was introduced. CSV cells are escaped/quoted by `csvCell` and prefixed with UTF-8 BOM.

### 2.4 QR Token Security

- **Signed references:** HMAC-SHA256 over canonical `[v,type,id,iat,exp,nonce]`; strict payload shape/version/type/positive safe-integer id/nonce/signature format; exact key-set allowlist rejects extra/smuggled fields; constant-time signature comparison (`timingSafeEqual`); max TTL 86400s, max reference length 1024, future-issue skew 60s; expired/invalid/malformed references return `QR_EXPIRED`/`INVALID_QR`.
- **No URL/query leakage:** `GET /api/public/qr/validate` remains removed (404). Signed references are sent in authenticated POST bodies for staff scanning and are never put in URLs; access logs strip queries; 404 handler echoes path only.
- **Consistent eligibility:** shared `evaluateQrEligibility()` used by customer generation and staff scanning; enforces WAITING/CALLED only, today's queue, open queue for WAITING, active service, and a serving counter for CALLED. Paused/closed queues and inactive services are rejected consistently (`400`/`409` with clear codes).
- **Scan authorization:** only active STAFF accounts assigned to active counters for the token's service may scan; called token counter ownership enforced. Customer/admin roles cannot call the staff scan endpoint.
- **Duplicate/concurrency protection:** one success per token and one success per nonce enforced by generated `token_scans.success_guard` unique indexes, plus transactional `SELECT … FOR UPDATE` row locks. Concurrent scans serialize; duplicates return `409 DUPLICATE_SCAN`.
- **Minimal response DTO:** `serializeStaffScanToken` exposes only id, label, status, position, createdAt, service/counter names and customer display name; customer email/phone are omitted.
- **Rate limiting:** dedicated QR limiter applied to customer QR generation and staff QR scanning, keyed by authenticated user id (`user:<id>`), falling back to IP only if unauthenticated. Limit config: `QR_RATE_LIMIT_MAX` per `QR_RATE_LIMIT_WINDOW_MS` (default 60 / 15 min). Exceeded returns `429 QR_RATE_LIMITED` with standard rate-limit headers.
- **Client safety:** server-supplied `expiresAt` is validated strictly; malformed/missing expiry hides the QR rather than treating it as indefinitely valid; expired QR can be regenerated when still eligible; object URLs are revoked after a grace delay and on cleanup; manual reference is obscured until explicitly shown/copied; camera tracks are stopped on all cleanup paths even if `scanner.stop()` or `clear()` fails.

### 2.5 Public Queue Display

- `GET /api/public/queue-display` is anonymous but returns only active service names/prefixes/avg minutes, queue status/counts, token labels, counter names and serving/next-up labels. It omits customer names, emails, phones, token IDs, notes, feedback and QR data; response is `Cache-Control: no-store`.
- Anonymous Socket.IO namespace `/public-display` emits only `queue:snapshot`/`queue:update` with the same minimal snapshot/`queue:unavailable`. It is isolated from the authenticated default namespace; JWT middleware on the default namespace is unchanged.
- Public display realtime broadcasts are best-effort and cannot break authenticated queue operations. E2E verifies cancellation updates the board and no customer name/email appears; backend tests assert absence of PII field patterns.

### 2.6 Customer Feedback

- Only the owning customer may submit (`403` otherwise).
- Only `COMPLETED` tokens may receive feedback (`409 TOKEN_NOT_COMPLETED`).
- One submission per token enforced in service + unique DB constraint (`409 FEEDBACK_EXISTS`), including race handling for duplicate key.
- Rating must be integer `1..5`; comment max 1000 chars, trimmed, optional; whitespace-only becomes `NULL`.
- Admin listing requires `ADMIN`; search/service/rating filters are parameterized; summary is computed from DB rows.

### 2.7 PWA and Caching

- Service worker is registered only when `import.meta.env.PROD`; development/E2E runs do not register it.
- Cache logic:
  - precache only public shell (`/`), manifest, favicon and icons;
  - cache-first only for precached paths and hashed `/assets/` URLs;
  - bypasses non-GET, cross-origin, `/api*`, `/socket.io*`, any request with `Authorization`, and credentialed non-shell requests;
  - refuses to cache responses that are non-OK/non-basic, `no-store`/`private`, or JSON;
  - navigation uses network-first and falls back to cached public shell; navigation responses are not cached keyed by route/auth.
- Client unit test executes `sw.js` in a Node VM against synthetic requests, asserting bypass and caching behavior, and verifies manifest/icons/HTML links and production-only registration.

### 2.8 Headers, CORS and Runtime

- `helmet` applied with `crossOriginResourcePolicy: cross-origin` (needed for static assets); `x-powered-by` disabled.
- CORS restricted to configured `CLIENT_ORIGIN` origins, `credentials: true`, explicit methods/headers, exposed download/rate-limit headers.
- `trust proxy` is set to 1 for reverse-proxy deployments; operators must configure the proxy to overwrite/sanitize `X-Forwarded-For` and not expose the Node port directly.
- Request IDs accept only `[A-Za-z0-9._-]{1,64}` and are echoed via `X-Request-Id`.
- No file upload endpoint exists in the application (CSV is generated server-side; camera scanning uses browser media streams, not server uploads).

### 2.9 Secrets and Repository Hygiene

- `.gitignore` ignores `.env`, `.env.test`, `.env.local`, logs, `server/uploads/`, coverage and build output. Verified with `git check-ignore -v server/.env server/.env.test` (both ignored).
- Only `.env.example` files are tracked; placeholders are non-secret. No real JWT/QR secrets or database passwords were added to documentation or source.
- Documentation and examples use placeholders (e.g., `<strong-password>`, `<at-least-32-random-characters>`).
- Existing uncommitted user work was preserved; no `git reset`, `git clean`, force push or destructive development-database command was run.

### 2.10 Dependencies

| Check | Result |
|---|---|
| `npm audit --omit=dev` before fix | 1 moderate advisory: `axios@1.0.0–1.21.1` `allowAbsoluteUrls` bypass (`GHSA-26pv-57r2-4g6r`). |
| Remediation | `npm audit fix` updated lockfile resolution to `axios@1.23.0` and removed `proxy-from-env`. |
| `npm audit --omit=dev` after fix | **0 vulnerabilities**. `npm ls axios` confirms `axios@1.23.0`. |
| Re-verification after fix | Lint, backend 97/97, client 33/33, production build, targeted Playwright 11/11 passed. |

---

## 3. Security Test Evidence

| Area | Tests executed | Result |
|---|---|---|
| Auth, role boundaries, password/profile/deactivation | `server/test/auth.test.js` (6) | Passed |
| Session rotation/reuse/revocation/device/CSRF | `server/test/session.test.js` (11) | Passed |
| Customer ownership/token guards/cancellation | `server/test/customer-token.test.js` (8) | Passed |
| Staff assignment/queue state transitions | `server/test/staff-workflow.test.js` (8) | Passed |
| Admin RBAC/management/analytics/reports | `server/test/admin.test.js` (10) | Passed |
| Socket authentication + anonymous public display isolation | `server/test/socket.test.js` (5) | Passed |
| QR generation/scanning/signatures/expiry/assignment/duplicates/concurrency/rate limits | `server/test/qr-scan.test.js` (15), `server/test/qrcode.service.test.js` (9) | Passed |
| Feedback ownership/completed/duplicate/validation/admin RBAC; public display PII absence/no-store; analytics/reports | `server/test/final-features.test.js` (6) | Passed |
| Public display no PII + mobile layout, PWA policy, feedback UI/admin review, reports | `e2e/final-features.test.js` (4) | Passed |
| QR E2E incl. RBAC, error handling, manual fallback, expiry | `e2e/qr-workflow.test.js` (7) | Passed |
| RBAC route restrictions in browser | `e2e/error-handling.test.js` (13), `admin-journey` / `staff-journey` restrictions | Passed |
| PWA service-worker cache policy | `client/src/lib/pwa.test.js` (VM-executed `sw.js`) | Passed |

Backend full suite: 97/97 across 11 files. Client unit: 33/33 across 6 files. Full and targeted Playwright results are recorded in `docs/FINAL_TEST_REPORT.md`.

---

## 4. Confirmed Security Improvements in This Sprint

1. Added database-enforced one-feedback-per-token with ownership/completed-only service checks and parameterized admin filtering.
2. Added an isolated anonymous public-display channel/endpoint returning PII-free, `no-store` snapshots; authenticated realtime channel unchanged.
3. Added a conservative service worker with explicit bypasses for API/socket/auth/credentialed/non-GET/cross-origin requests and no caching of sensitive/JSON responses; production-only registration.
4. Added QR-generation/scan rate limiting keyed per authenticated account and standardized `429 QR_RATE_LIMITED` responses with tests.
5. Kept signed QR references out of URLs, logs and error messages; removed legacy validate route remains absent; scan DTO stays minimal.
6. Added strict QR payload allowlist/signature/expiry handling, server-supplied expiry validation and camera/object-URL cleanup fixes (from prior sprint, verified).
7. Resolved the moderate `axios` dependency advisory; lockfile now resolves `1.23.0` with 0 audit findings.
8. Added strict NODE_ENV=test database-name guard tests (14) preventing destructive resets against non-test databases.

---

## 5. Remaining Risks and Operational Hardening

| Item | Risk / limitation | Recommended action |
|---|---|---|
| Demo seed credentials | Public demo accounts are intentional for the course demonstration; leaving them active is unsafe for real deployments. | Remove or rotate demo accounts, use `seed.minimal.sql` + `db:create-admin`, and enforce strong unique secrets in production. |
| TLS termination | App expects HTTPS at a reverse proxy; `Secure` cookies default in production but require HTTPS. | Terminate TLS at a trusted proxy; set `COOKIE_SECURE=true` (default), HSTS and redirect HTTP→HTTPS. |
| CSP | Helmet defaults are enabled, but no strict custom Content-Security-Policy was tuned for Vite/Recharts/Socket.IO assets. | Define and test a deployment-specific CSP with `connect-src` for API/socket origin and allowlisted static sources. |
| Single-instance state | Socket.IO state and in-memory rate limits (general, credential, QR) are process-local. | Run one Node instance or add a Socket.IO adapter (e.g., Redis) and shared rate-limit store + sticky sessions before horizontal scaling. |
| No MFA / password reset | Account takeover protection relies on password + session controls; no self-service reset/2FA. | Add email verification/password reset with expiring tokens and optional TOTP/WebAuthn. |
| Timing/account enumeration | Login uses a generic error, but missing-user and wrong-password paths may differ in bcrypt cost/timing; registration reports `EMAIL_IN_USE`. | Add dummy bcrypt comparison for unknown emails if timing resistance is required; consider neutral registration messaging for privacy-sensitive deployments. |
| No WAF/DDoS/pen-test | Application-level rate limiting only; no formal penetration test performed. | Add reverse-proxy/WAF controls, request-size/timeouts, alerting and a pre-production security assessment. |
| Sensitive exports | Admin CSV exports include customer names/emails/phone on an ADMIN-only route. | Restrict admin accounts, protect downloads/monitoring, define retention and encrypt backups at rest. |
| PWA offline scope | Service worker is production-only and intentionally does not cache API/socket data; offline queue data is unsupported. Production SW install/offline browser lifecycle not exercised in Playwright (VM policy test only). | Verify production installation/offline shell manually over HTTPS; do not add API caching without a sensitive-data review. |
| External notifications absent | In-app + Socket.IO only; no SMS/email/push that could leak data to third parties. | If added, use provider-agnostic adapter with secrets in env and minimal notification content. |
| Backup/restore drills | Not automated in-app. | Configure encrypted MySQL backups, restore drills and monitoring. |

---

## 6. Conclusion

The application is **demonstration-ready** with security controls appropriate for its scope and is suitable for local/controlled hosting with TLS and production configuration. Before public production use, complete the operational hardening items in §5 (remove demo credentials, TLS/HSTS/custom CSP, secrets management, backup/monitoring and a formal security assessment) and adopt shared stores if scaling beyond one Node process.
