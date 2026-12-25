# QueueEase QR Implementation Report

Date: 2026-12-24
Branch: `feature/qr-token-system`
Base commit: `10b0b27`

## 1. Scope and Outcome

The secure backend foundation and the customer/staff frontend integration for the QR feature are implemented and verified. Customer QR generation uses the authenticated backend endpoint, downloads are real PNG files, expiry is surfaced with regeneration, and staff can verify signed QR references by camera or manual reference entry through the shared API client.

A subsequent critical-fix pass (2026-12-24) resolved the five must-fix issues from `docs/FINAL_QR_GAP_ANALYSIS.md`: customer-provided manual references, camera failure/lifecycle hardening with mocked tests, shared eligibility rules, guaranteed MediaStream cleanup, and server-provided expiry handling. See `docs/QR_CRITICAL_FIX_REPORT.md` for the detailed fix log, file list, exact test results and remaining real-device checks.

No database reset or destructive operation was run against the development database. Existing modified and untracked workspace files were preserved.

## 2. Backend Changes

### Configuration and deployment
- `server/src/config/env.js`
  - Added required `QR_SECRET` (minimum 32 characters), independent from `JWT_SECRET`.
  - Added `QR_TOKEN_TTL_SECONDS` (default 300; allowed range 30–86400).
  - Added `QR_RATE_LIMIT_WINDOW_MS` (default 900000 ms) and `QR_RATE_LIMIT_MAX` (default 60).
- Updated `server/.env.example`, `deploy/.env.example`, `docker-compose.yml`, and `.github/workflows/ci.yml` with the new QR configuration.
- Added independent generated QR secrets to the git-ignored local `server/.env` and `server/.env.test` files so local development and tests can run. No secret values are recorded in this report or source control.

### QR signing and validation
- `server/src/services/qrcode.service.js`
  - Replaced the old deterministic token-ID HMAC with a versioned, expiring, nonce-bearing signed payload:
    `{ v: 1, type: "token", id, iat, exp, nonce, sig }`.
  - `sig` is HMAC-SHA256 over the canonical payload fields using the dedicated `QR_SECRET`.
  - `nonce` is 128-bit random hex (32 characters).
  - Added expiry checks, future issue-time skew checks, payload structure checks, and timing-safe signature comparison.
  - Kept QR PNG data-URL generation through `qrcode`.

### API controllers and routes
- `server/src/controllers/public.controller.js`
  - Added customer QR generation and validation handlers.
  - QR generation verifies token ownership and today's queue date, and delegates token/queue/service eligibility to the shared `server/src/services/qr.eligibility.service.js` policy.
  - QR validation verifies signature/expiry and ownership, then applies the same shared eligibility policy.
  - Shared eligibility requires `WAITING`/`CALLED`, today's queue, an `OPEN` queue and active service for `WAITING`, and an assigned serving counter for `CALLED`.
  - QR generation returns the opaque signed `reference`, `issuedAt` and absolute `expiresAt` metadata for the customer UI; QR image-generation failures return a generic `QR_GENERATION_ERROR` without internal details.
- `server/src/controllers/staff.controller.js`
  - Rewrote `POST /api/staff/qr/scan` to validate the signed reference and delegate to the transactional scan service.
  - Exceptions now flow through the shared API error handler instead of returning raw error messages or ad hoc status mappings.
- `server/src/routes/public.routes.js`
  - QR routes use `authRequired`, `requireRole('CUSTOMER')`, Zod validation, and the QR rate limiter.
  - Existing `/api/health` and `/api/ready` endpoints remain mounted in `app.js`; no duplicate public health routes were added.
- `server/src/routes/staff.routes.js`
  - Added QR-specific rate limiting and Zod body validation to `POST /api/staff/qr/scan`.
  - Route remains protected by the existing router-level `authRequired, requireRole('STAFF')`.

### Staff scan authorization and transaction handling
- `server/src/services/qr.validation.service.js`
  - Added transactional scan processing with a row lock on the token.
  - Enforces:
    - `STAFF` role only; `ADMIN` scanning is intentionally denied.
    - Assignment to an active counter supporting the token's service.
    - `CALLED` tokens must be assigned to the serving counter and scanned by staff assigned to that counter.
    - Token status `WAITING` or `CALLED`.
    - Token belongs to today's queue.
    - `WAITING` tokens additionally require an `OPEN` queue and active service.
    - `CALLED` tokens additionally require an assigned serving counter.
    - Eligibility uses the same shared `evaluateQrEligibility()` policy as customer generation/validation.
    - At most one successful scan per token.
  - Records `FAILURE` scan attempts with a bounded failure reason where possible, and records successful scans with the QR nonce.
  - Duplicate scans, including concurrent races, return `409 DUPLICATE_SCAN`; failures are committed while successful processing is atomic with token locking and unique constraints.

### Validation and rate limiting
- `server/src/validation/schemas.js`
  - Added strict QR schemas:
    - Positive integer `tokenId`.
    - Required string `reference`, trimmed, 1–1024 characters.
- `server/src/middleware/rateLimit.js`
  - Added a dedicated QR rate limiter returning structured `429 QR_RATE_LIMITED` responses.
  - Public QR routes share one limiter instance; staff scan has its own limiter instance.

### Database migration and schema
- `server/db/migrations/0003_token_scans.sql`
  - Added `token_scans` with:
    - `scan_id BIGINT UNSIGNED` primary key/auto-increment.
    - `token_id` FK to `tokens(token_id)` with `ON UPDATE CASCADE ON DELETE CASCADE`.
    - `scanned_by` FK to `users(user_id)` with `ON UPDATE CASCADE ON DELETE CASCADE`.
    - `nonce CHAR(32) NULL`, `result ENUM('SUCCESS','FAILURE')`, `failure_reason VARCHAR(64) NULL`, `scanned_at DATETIME`.
    - Stored generated `success_guard` (`1` for `SUCCESS`, `NULL` for `FAILURE`).
    - Unique keys `(token_id, success_guard)` and `(nonce, success_guard)` to allow multiple failure attempts with `NULL` guard values while enforcing one successful scan per token and per nonce.
    - Indexes `(token_id, scanned_at)` and `(scanned_by, scanned_at)`.
- `server/db/schema.sql` updated with the same `token_scans` snapshot definition.
- `server/test/helpers.js` updated so `resetRuntimeData()` truncates `token_scans` as part of test cleanup.

## 3. API Summary

### `GET /api/public/qr/generate/:tokenId`
- Auth: authenticated `CUSTOMER` session; QR rate limited.
- Params: `tokenId` positive integer.
- Checks: token exists, belongs to caller, and satisfies the shared eligibility policy (status `WAITING`/`CALLED`, today's queue, `OPEN` queue and active service for `WAITING`, serving counter for `CALLED`).
- Success `200`:
  ```json
  {
    "success": true,
    "data": {
      "tokenId": 123,
      "qrCode": "data:image/png;base64,...",
      "reference": "{\"v\":1,\"type\":\"token\",...,\"sig\":\"...\"}",
      "issuedAt": "2026-12-24T12:00:00.000Z",
      "expiresAt": "2026-12-24T12:05:00.000Z",
      "payload": {
        "v": 1,
        "type": "token",
        "id": 123,
        "iat": 1766550000,
        "exp": 1766550300,
        "nonce": "<32 hex chars>",
        "sig": "<64 hex chars>"
      }
    }
  }
  ```
- Relevant errors: `400 VALIDATION_ERROR`, `400 INELIGIBLE_TOKEN`, `400 QUEUE_NOT_OPEN`, `400 SERVICE_INACTIVE`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 TOKEN_NOT_FOUND`, `429 QR_RATE_LIMITED`, `500 QR_GENERATION_ERROR`.

### `GET /api/public/qr/validate` (removed in security hardening)
- The unused query-string validation endpoint was removed so signed QR references are never accepted in URLs, browser history or access logs.
- Customer QR generation remains `GET /api/public/qr/generate/:tokenId` (the URL carries only the numeric token id; the signed reference is returned in the `Cache-Control: no-store` response body).
- Staff verification uses `POST /api/staff/qr/scan` with the reference in the request body.
- Legacy `/api/public/qr/validate` requests now return `404 ROUTE_NOT_FOUND` without reflecting query values. See `docs/QR_SECURITY_HARDENING_REPORT.md`.

### `POST /api/staff/qr/scan`
- Auth: authenticated `STAFF` only. `ADMIN` and `CUSTOMER` accounts receive `403 FORBIDDEN`.
- Body: `{ "reference": "<signed QR reference>" }`.
- Flow: verify signature/expiry with `QR_SECRET`, then transactionally authorize and record the scan.
- Success `200`:
  ```json
  {
    "success": true,
    "message": "Token AB-101 verified.",
    "data": {
      "token": {
        "id": 123,
        "label": "AB-101",
        "status": "WAITING",
        "position": 2,
        "createdAt": "2026-12-24T12:00:00.000Z",
        "service": { "id": 1, "name": "General Inquiry" },
        "counter": null,
        "customer": { "name": "Customer Name" }
      },
      "scan": {
        "id": 1,
        "result": "SUCCESS",
        "scannedAt": "2026-12-24T12:30:00.000Z"
      }
    }
  }
  ```
- Relevant errors: `400 VALIDATION_ERROR`, `400 INVALID_QR`, `400 QR_EXPIRED`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 TOKEN_NOT_FOUND`, `409 TOKEN_NOT_ELIGIBLE`, `409 TOKEN_EXPIRED`, `409 QUEUE_NOT_OPEN`, `409 SERVICE_INACTIVE`, `409 DUPLICATE_SCAN`, `429 QR_RATE_LIMITED`.

### Admin scan policy
Staff scanning is restricted to `STAFF`. `ADMIN` accounts are intentionally rejected with `403 FORBIDDEN`; administrators continue to use existing admin token-management endpoints rather than counter-assignment scanning. This behavior is covered by the integration tests.

## 4. Migration Status

`0003_token_scans` was applied to both databases without resetting the development database:

| Database | Purpose | `0001_baseline` | `0002_refresh_tokens` | `0003_token_scans` |
|---|---|---|---|---|
| `queueease` | Development | applied | applied | applied |
| `queueease_test` | Dedicated test DB | applied | applied | applied |

`SHOW CREATE TABLE token_scans` on the development database confirmed the expected generated column, both unique keys, both secondary indexes, and both foreign keys.

The test runner rebuilds only the dedicated test database via `setup-db.js --reset` with `NODE_ENV=test`; its existing guard refuses to reset non-test databases.

## 5. Security Measures Implemented

- Dedicated QR signing secret required from environment; startup validation rejects secrets shorter than 32 characters and rejects reuse of `JWT_SECRET`.
- Versioned HMAC-SHA256 signed QR payloads with server-issued issue/expiry timestamps and random 128-bit nonces.
- Expiry rejection, future issue-time skew rejection, strict payload shape validation, and timing-safe signature comparison.
- Replay/duplicate processing prevention:
  - QR validation rejects expired/invalid references.
  - Staff scanning locks the token row and prevents a second successful scan, including concurrent requests.
  - Database unique constraints provide a second line of defense for token and nonce uniqueness on successful scans.
- Shared auth/session middleware validates active accounts and session revocation; QR endpoints enforce customer ownership or staff role as appropriate.
- Staff scan authorization checks role, active counter assignment, matching service, serving counter ownership, token status, queue date, queue state, and service state.
- Dedicated configurable QR rate limiting on public QR and staff scan routes.
- Strict Zod validation for params/query/body with bounded reference length.
- No raw QR secret, stack trace, or internal error message is returned by QR endpoints; unexpected failures use generic client messages through the shared error handler.
- Failed scan attempts are recorded with bounded failure reasons (`WRONG_SERVICE`, `WRONG_COUNTER`, `DUPLICATE_SCAN`, `STALE_QUEUE`, `QUEUE_NOT_OPEN`, `SERVICE_INACTIVE`, status-based reasons), while tokens that do not exist cannot be recorded because of the token foreign key.

## 6. Backend Tests

New integration test file: `server/test/qr-scan.test.js`.

Coverage included:
- Invalid scan parameters, missing auth, non-integer token IDs, and prohibited roles (`CUSTOMER`, `ADMIN`) on staff scan.
- Customer ownership and role restrictions on public QR endpoints.
- Wrong service staff assignment and wrong serving-counter assignment.
- Cancelled and completed tokens on public validation and staff scanning.
- Paused/closed queue and inactive-service eligibility enforced consistently across generation, validation and staff scanning.
- Stale queue date eligibility.
- Expired QR payloads, tampered signatures, malformed payloads, and unknown token IDs.
- Customer-provided manual reference metadata (`reference`, `issuedAt`, `expiresAt`) and manual submissions for valid, invalid, expired and duplicate cases.
- Valid staff scan response shape, token details, and persisted success/nonce.
- Duplicate scanning of the same QR and a freshly generated QR for an already-scanned token.
- Concurrent scans of one token serialized so exactly one succeeds (`200`) and the other gets `409 DUPLICATE_SCAN`, with exactly one `SUCCESS` row.

Actual executed results after the critical-fix pass:
- `npm test -w client` — **passed**: 2 files, 15 unit tests (camera lifecycle/failure/selection helpers and expiry metadata helpers).
- `npm run lint` — **passed** with no errors.
- `$env:NODE_ENV='test'; npm test -w server` — **passed**: 9 files, 77 tests, including `test/qr-scan.test.js` (11 tests). Only the dedicated `queueease_test` database was reset by the test harness.
- `npm run build -w client` — **passed**; production build produced separate lazy `StaffScanPage` and `qr-scanner` chunks.
- `npx playwright test e2e/qr-workflow.test.js` — **passed**: 5 tests (customer display/download, staff manual verify/duplicate/invalid, customer→staff manual reference flow, mocked camera permission denial, server expiry/malformed metadata).
- `npm run test:e2e` — **passed**: 50 tests passed, 1 existing conditional skip, 0 failed (before final reader-container capture hardening; targeted QR E2E re-run after the final change passed 5/5).

Not applicable / not run:
- Real camera hardware capture: not performed; only mocked/denied media device tests and helper unit tests were run. See `docs/QR_CRITICAL_FIX_REPORT.md` for the required real-device checklist.
- `npm audit`.

## 7. Frontend Integration Changes

### Customer QR display and download
- `client/src/components/domain/QRCodeDisplay.jsx`
  - Replaced the broken component with an authenticated loader using the shared `api` client: `GET /public/qr/generate/:tokenId`.
  - Handles loading, retryable errors, and permanent errors with safe messages for `INELIGIBLE_TOKEN`, `QUEUE_NOT_OPEN`, `SERVICE_INACTIVE`, `FORBIDDEN`, `TOKEN_NOT_FOUND`, `UNAUTHORIZED`, `QR_RATE_LIMITED`, `VALIDATION_ERROR`, `QR_GENERATION_ERROR`, missing QR data and `INVALID_QR_EXPIRY`.
  - Displays token number, status badge, service, queue date, generated time, and validity time.
  - Uses the server-provided absolute `expiresAt` timestamp (validated by `client/src/lib/qrExpiry.js`), not local receipt time plus TTL; missing/malformed metadata fails closed, expired QRs hide the image and offer “Generate new QR code”.
  - Added a hidden-by-default manual verification section with **Show manual code** and **Copy reference** controls so customers can supply the exact opaque signed reference to staff without exposing secrets or customer PII.
  - Downloads a real PNG from the base64 data URL using a Blob and temporary anchor with a safe filename (deferred URL revocation), and supports clipboard copy with a clear fallback message.
  - Aborts stale requests on token change/unmount and cleans up expiry/copy timers.
  - Uses the existing `useToast()` context and design-system components.
- `client/src/components/domain/TokenDetailModal.jsx`
  - Removed the duplicate unauthenticated `window.location.href` “Download QR Code” action that navigated away and bypassed bearer authentication.
  - Passes token metadata, queue date, generated time, and status into `QRCodeDisplay`; the QR section remains limited to customer scope and `WAITING`/`CALLED` tokens.

### Staff QR scanner and navigation
- `client/src/components/staff/QRScanner.jsx` and `client/src/lib/qrCamera.js`
  - Rewritten with `html5-qrcode` v2.3.9's `Html5Qrcode` class, dynamically imported when the staff member starts the camera.
  - Enumerates cameras, selects a valid explicit choice or prefers a rear/back/environment camera (`selectPreferredCamera`), allows camera selection before starting, and supports start/stop controls.
  - Stops and clears the camera after the first successful decode, on stop, on unmount, on failed/stale starts, and during error paths; guards against duplicate decode callbacks and concurrent submissions.
  - Captures the reader container while mounted so unmount cleanup can still stop media tracks after React detaches the container from the document.
  - `releaseScanner()` stops every MediaStream track before/after `scanner.stop()`, handles rejected/thrown/hung stop with a bounded timeout, attempts `clear()` safely, and unmount cleanup stops tracks synchronously before async teardown.
  - Maps camera permission denied, missing camera, busy/in-use, overconstrained, unsupported and secure-context failures to actionable alerts.
  - Provides manual QR reference fallback requiring the exact opaque signed reference supplied by the customer UI (bare token labels are rejected by client validation and by the backend), with bounded length and required-field messages; manual and camera paths use the same `POST /staff/qr/scan` call.
  - Submits `POST /staff/qr/scan` through the existing shared `api` client as `{ reference }`.
  - Maps backend scan errors to clear states: `INVALID_QR`, `QR_EXPIRED`, `DUPLICATE_SCAN`, `TOKEN_NOT_ELIGIBLE`, `TOKEN_EXPIRED`, `QUEUE_NOT_OPEN`, `SERVICE_INACTIVE`, `TOKEN_NOT_FOUND`, `QR_RATE_LIMITED`, `VALIDATION_ERROR`, `FORBIDDEN`, and `UNAUTHORIZED`.
  - Renders successful results with token number, customer, service, counter (or unassigned state), token status, and scan time; the scanned reference is not rendered back in the UI.
- `client/src/pages/staff/StaffScanPage.jsx`
  - New staff scan page using the existing layout/design-system components, assigned counter/service context from `/staff/overview`, scanner results, guidance, and refresh after a successful scan.
- `client/src/App.jsx`
  - Added the STAFF-protected `/app/staff/scan` route, lazy-loading the scan page behind a `Suspense` spinner.
- `client/src/lib/navigation.js`
  - Added “Scan QR” to STAFF navigation and the page-title map.
- `client/src/pages/staff/StaffDashboardPage.jsx`
  - Added a clear “Scan QR” action in the staff workspace header.
- `client/src/vite.config.js`
  - Added a dedicated `qr-scanner` production chunk so the camera library is not bundled into the initial vendor chunk.

### E2E coverage and harness
- `e2e/qr-workflow.test.js`
  - Covered customer QR display from the authenticated API, metadata display, absence of the old unauthenticated download button, and download of a valid PNG file.
  - Covered staff navigation to Scan QR, assigned counter context, manual entry rejection of a bare token label, successful verification with the full signed reference and rendered result details, duplicate scan rejection, and malformed QR rejection.
  - Added customer→staff manual reference flow (reveal, clipboard copy and staff verification), mocked camera permission-denied handling with manual fallback, and server-expiry/malformed-expiry UI handling including regeneration.
  - Restores the General Inquiry queue state after the QR tests to keep later journey tests stable.
- `client/vitest.config.js` and client test files
  - Added Node-environment Vitest coverage for QR camera selection/failure mapping/lifecycle cleanup and expiry metadata parsing.
- `playwright.config.js`
  - Increased `navigationTimeout` to 60 seconds to accommodate cold Vite first-load transforms on Windows; assertions themselves were not weakened.

## 8. Remaining Issues and Limitations

1. **Hardware camera capture is not verified.** Headless Playwright has no real camera, so camera permission/start/stop/cleanup and camera selection are covered by mocked/denied tests and helper unit tests, but must still be manually verified on physical desktop and mobile devices. See the real-device checklist in `docs/QR_CRITICAL_FIX_REPORT.md`.
2. **Client unit tests are helper-level.** The client now has a Vitest runner for pure camera/expiry helpers, but no jsdom/React component-test setup; React integration relies on Playwright E2E.
3. **One pre-existing E2E conditional skip remains.** The full Playwright run reported `50 passed`, `1 skipped`, `0 failed`; the skipped test is the existing customer cancel-token test when no active waiting token is available.
4. **QR security hardening completed separately.** The unused `GET /api/public/qr/validate` query-string endpoint was removed, QR rate limiting is per-account for the single-instance architecture with 429 tests, scan results expose a minimal DTO plus queue position/token creation time, and further scanner/expiry/regeneration/error-state tests were added. Remaining operational items (real camera hardware verification, scan-audit retention policy, horizontal scaling store) are recorded in `docs/QR_SECURITY_HARDENING_REPORT.md`.
