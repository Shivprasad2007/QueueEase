# QueueEase QR Security Hardening Report

Date: 2026-12-24
Branch: `feature/qr-token-system`
Scope: the nine hardening items requested on top of the five completed critical QR fixes.

## 1. Safety and Workspace Notes

- Inspected branch and `git status` before editing; all pre-existing uncommitted QR/config/test/report work was preserved. No reset, clean, force-push or destructive development-database operation was run.
- No `.env`/`.env.test` contents, credentials or secrets are reproduced here. Backend tests ran with `NODE_ENV=test`; backend tests and Playwright reset only the dedicated `queueease_test` database through the existing safety-guarded harness.
- Existing functionality and the earlier five critical fixes (manual fallback, camera lifecycle, shared eligibility policy, reliable MediaStream cleanup, server-provided expiry) were retained.

## 2. Hardening Summary

| # | Requested item | Status | Outcome |
|---|---|---|---|
| 1 | Review `GET /api/public/qr/validate?reference=...` | Done | Removed the genuinely unused query-string endpoint and its schema/handler. Signed references are never accepted in URLs; QR generation responses are `no-store`; access logs strip query strings; 404 errors do not echo query values. |
| 2 | Robust QR rate limiting for intended deployment architecture | Done | One shared in-process limiter keyed by authenticated account id (fallback IP) for customer generation and staff scanning. Buckets are isolated across accounts behind a shared IP, and the single-instance deployment constraint is documented. Added real HTTP 429 tests for both endpoints. |
| 3 | Remove customer email/phone from staff scan API/UI | Done | Staff scan response now uses a minimal `serializeStaffScanToken()` DTO (`customer: { name }` only). Scanner UI no longer renders customer phone. Tests assert email/phone absence. |
| 4 | Add queue position and token generation time | Done | Scan DTO returns safe `position` and `createdAt`; scanner UI displays **Queue position** and **Token created** with explicit `CALLED`/unavailable handling. Backend, unit and E2E coverage added. |
| 5 | Fix object URL lifecycle/revocation | Done | Added `createObjectUrlRevoker()`: download blob URLs are revoked after a 1000 ms grace period, failed clicks revoke immediately, and unmount/cleanup revokes any pending URLs and clears timers. Unit tests added. |
| 6 | Correct misleading scan-attempt messages | Done | `StaffScanPage` guidance now states that successful verifications and rejected attempts for valid QR references are audited, while malformed/expired codes are rejected before audit logging. Scanner success copy says the specific successful verification was recorded. |
| 7 | Missing/invalid QR states handled safely | Done | `QRCodeDisplay` validates the response object and PNG data URL (PNG signature/base64) before rendering. Missing (`MISSING_QR`) and invalid (`INVALID_QR_IMAGE`) images are distinct, retryable states; scanner result validation rejects incomplete/invalid responses safely. E2E and unit tests added. |
| 8 | Defensive payload TTL validation | Done | `generateQrPayload()` rejects non-integer, zero/negative, oversized (`> 86400s`) TTLs and unsafe timestamps. `validateQrCode()` enforces the same TTL bound and rejects extra/unknown JSON keys alongside strict canonical-field/signature checks. Unit tests added. |
| 9 | Expand tests | Done | Added/expanded tests for inactive services, CALLED-token success, role permissions, expiry, regeneration, HTTP 429 limits, scanner error states, missing/invalid QR responses, object URL cleanup, image validation, DTO PII removal and payload boundaries. |

## 3. Detailed Changes

### 3.1 Query-string validation endpoint removed; log hygiene
- `server/src/routes/public.routes.js`: removed `GET /api/public/qr/validate`; customer generation remains `GET /api/public/qr/generate/:tokenId` with only the numeric token id in the URL.
- `server/src/controllers/public.controller.js`: removed `qrValidate`; `qrGenerate` sets `Cache-Control: no-store` because its response contains a short-lived signed reference.
- `server/src/validation/schemas.js`: removed `qrValidateQuery`.
- `server/src/app.js`: overrides Morgan's `url` token to log the path without query strings, and exposes rate-limit headers through CORS.
- `server/src/middleware/errorHandler.js`: 404 messages use `req.path` rather than `req.originalUrl`, so legacy query values are not reflected.
- Backend test verifies the legacy route returns `404 ROUTE_NOT_FOUND` without reflecting a `reference` query value.

### 3.2 QR rate limiting
- `server/src/middleware/rateLimit.js`:
  - Exports a shared `qrRateLimiter` singleton backed by an explicit `MemoryStore`; `resetQrRateLimiter()` clears buckets for the test harness.
  - Key generator uses `user:<user_id>` now that the limiter runs after `authRequired`/`requireRole`; IP fallback remains only if ever mounted before auth.
  - Explicit `statusCode: 429`, `QR_RATE_LIMITED` JSON response with `RateLimit`/`Retry-After` headers.
  - Documented that the supported deployment is a single Node process (matching Socket.IO); a shared store can be injected if horizontal scaling is introduced.
- `server/src/routes/public.routes.js` and `server/src/routes/staff.routes.js`: mount the shared limiter after authentication/role checks.
- `server/test/helpers.js`: resets QR limiter buckets in `resetRuntimeData()`.
- `docs/08_DEPLOYMENT_GUIDE.md`: documented the per-account process-local QR limiter and shared-store requirement if scaled horizontally.
- Backend tests loop to the configured limit and assert HTTP 429 `QR_RATE_LIMITED`, `Retry-After`, and that a second account remains unaffected.

### 3.3 Minimal scan-result DTO and PII removal
- `server/src/services/qr.validation.service.js`: added `serializeStaffScanToken()` and returned its result from `validateTokenForScan()`. The DTO contains only:
  - `id`, `label`, `status`, `position`, `createdAt`
  - `service: { id, name }`, `counter: { id, name } | null`, `customer: { name }`
- Customer email, phone, customer id, queue internals, `calledBy` and other unnecessary fields are excluded from staff scan responses.
- `client/src/components/staff/QRScanner.jsx`: removed customer phone hint; displays customer name only.
- Backend tests assert `customer` has only `name`, and serialized scan response contains no test email/phone; E2E asserts the result panel contains neither customer email nor phone.

### 3.4 Queue position and token creation time
- Backend enriched token already provided `position` (WAITING position, 0 for CALLED) and `createdAt`; both are now included in the scan DTO.
- `client/src/lib/qrScan.js`: added `formatQueuePosition()`:
  - WAITING with positive integer position → `Position N in queue`
  - CALLED/position 0 → `Now serving at counter`
  - missing/invalid → `Not available`
- `client/src/components/staff/QRScanner.jsx`: added **Queue position** and **Token created** (`formatDateTime(createdAt)`) result items.
- Tests cover WAITING position, CALLED success with serving counter (`position: 0`), createdAt validity, formatting helpers and E2E display.

### 3.5 Object URL lifecycle
- New `client/src/lib/objectUrl.js` (`createObjectUrlRevoker`): schedules deferred revocation, cancels/reschedules duplicate URLs without double revocation, tolerates revocation errors, and exposes `revokeAll()`.
- `client/src/components/domain/QRCodeDisplay.jsx`:
  - Download uses the revoker with a 1000 ms grace period instead of an untracked timer/synchronous revoke.
  - On click/setup failure, the created URL is revoked immediately.
  - Unmount cleanup calls `revokeAll()`, clearing pending timers and revoking any still-pending URLs.
- New `client/src/lib/objectUrl.test.js` covers delayed revocation, unmount cleanup, duplicate scheduling and error handling with fake timers.

### 3.6 Corrected scan-attempt copy
- `client/src/pages/staff/StaffScanPage.jsx`: guidance now explains that successful verifications and rejected attempts for valid QR references are recorded, while malformed or expired codes are rejected before audit logging.
- `client/src/components/staff/QRScanner.jsx`: success copy states that this successful verification was recorded against the staff account (not every arbitrary scan attempt).

### 3.7 Safe missing/invalid QR states
- New `client/src/lib/qrImage.js` (`isValidQrDataUrl`): accepts only `data:image/png;base64,` strings with the PNG base64 signature, valid base64 characters and valid length.
- `client/src/components/domain/QRCodeDisplay.jsx`:
  - Rejects missing response data/`qrCode` as retryable `MISSING_QR`.
  - Rejects malformed/unsafe/non-PNG image data as retryable `INVALID_QR_IMAGE` before any image URL is rendered.
  - `qrDataUrlToBlob()` re-validates before decoding for download/copy.
  - Empty fallback state includes a retry action.
- New `client/src/lib/qrImage.test.js` covers valid PNG data URLs and missing/non-string/non-PNG/invalid-base64 inputs.
- `client/src/lib/qrScan.js` (`isCompleteScanResult`) rejects incomplete/invalid scan API responses; `QRScanner` shows the safe “Could not read scan result” error instead of rendering `undefined`/invalid dates.
- E2E tests cover missing image, invalid image (`javascript:`), malformed expiry, scanner 429, incomplete scan payload and network failure states.

### 3.8 Defensive payload TTL/key validation
- `server/src/services/qrcode.service.js`:
  - `generateQrPayload()` requires safe positive integer `iat`, safe integer `ttl` with `0 < ttl <= 86400`, and safe `iat + ttl`.
  - `validateQrCode()` enforces safe timestamps, `0 < exp - iat <= 86400`, strict nonce/signature formats, and an exact key set (`exp`, `iat`, `id`, `nonce`, `sig`, `type`, `v`), rejecting extra unauthenticated keys.
- New `server/test/qrcode.service.test.js` (9 tests) covers zero/negative/fractional/oversized/unsafe TTLs, invalid ids/timestamps, canonical field set, malformed inputs, extra keys, invalid nonce/signature, tampering, future-clock skew, exact expiry boundary and expiry rejection.

## 4. Files Changed

### New files
- `client/src/lib/qrImage.js`
- `client/src/lib/qrImage.test.js`
- `client/src/lib/objectUrl.js`
- `client/src/lib/objectUrl.test.js`
- `client/src/lib/qrScan.js`
- `client/src/lib/qrScan.test.js`
- `server/test/qrcode.service.test.js`
- `docs/QR_SECURITY_HARDENING_REPORT.md`

### Modified files
- `server/src/middleware/rateLimit.js`
- `server/src/routes/public.routes.js`
- `server/src/routes/staff.routes.js`
- `server/src/controllers/public.controller.js`
- `server/src/services/qr.validation.service.js`
- `server/src/services/qrcode.service.js`
- `server/src/validation/schemas.js`
- `server/src/app.js`
- `server/src/middleware/errorHandler.js`
- `server/test/helpers.js`
- `server/test/qr-scan.test.js`
- `client/src/components/domain/QRCodeDisplay.jsx`
- `client/src/components/staff/QRScanner.jsx`
- `client/src/pages/staff/StaffScanPage.jsx`
- `e2e/qr-workflow.test.js`
- `docs/08_DEPLOYMENT_GUIDE.md`
- `QR_IMPLEMENTATION_REPORT.md`
- `docs/QR_CRITICAL_FIX_REPORT.md`

## 5. Verification Results

All commands were run from `E:\QueueEase` on 2026-12-24. No real camera hardware verification was performed.

| Command | Result |
|---|---|
| `npm run lint` | **Passed** — no lint errors or warnings emitted. |
| `npm test -w client` | **Passed** — 5 test files, 27 tests passed (includes new `qrScan.test.js`, `qrImage.test.js`, `objectUrl.test.js`). |
| `$env:NODE_ENV='test'; npm test -w server` | **Passed** — 10 test files, 90 tests passed; `test/qr-scan.test.js` 15/15 and `test/qrcode.service.test.js` 9/9 passed. Harness reset only dedicated `queueease_test`. |
| `npm run build -w client` | **Passed** — Vite production build completed; lazy `StaffScanPage` and `qr-scanner` chunks emitted. |
| `npx playwright test e2e/qr-workflow.test.js` | **Passed** — 7/7 tests passed (1.8m), covering download, manual reference flow, role gates, scanner 429/incomplete/network errors, camera permission denial, expiry/regeneration and missing/invalid QR images. |
| `npm run test:e2e` | **51 passed, 1 skipped, 1 failed (transient timeout)** — 53 tests, 1.8h. All 7 QR workflow tests passed. The skipped test is the pre-existing `customer can cancel an eligible (WAITING) token`. The failed test, `staff can recall a called token` (`e2e/staff-journey.test.js:228`), timed out during `POST /api/auth/login`/context teardown after a long suite stall (accompanied by Vite proxy `ECONNABORTED` warnings). Its isolated re-run (`npx playwright test e2e/staff-journey.test.js -g "staff can recall a called token"`) **passed** (48.8s). |

## 6. Remaining Limitations and Follow-Ups

1. **Real camera hardware remains unverified.** Headless Playwright uses mocked camera permissions and pure helper tests; real camera start/stop, device selection and physical stream shutdown still require manual desktop/mobile verification (checklist in `docs/QR_CRITICAL_FIX_REPORT.md`).
2. **QR rate limiting is process-local by design for the supported single-instance deployment.** If QueueEase is horizontally scaled, configure a shared `express-rate-limit` store (for example Redis) together with Socket.IO scaling support/sticky sessions; otherwise each Node process keeps an independent bucket.
3. **Audit semantics are intentionally bounded.** Valid signed references reaching `validateTokenForScan()` are recorded on success/failure for existing tokens; malformed, tampered, expired or unknown-token references are rejected before audit insertion (unknown tokens are constrained by the `token_scans` foreign key). `token_scans` retention/archival remains an operational follow-up.
4. **Client tests remain helper-level Vitest tests** (Node environment); DOM/component behavior is covered by Playwright E2E rather than jsdom component tests.
5. **Full E2E suite had one non-QR transient timeout** during the 1.8h run (`staff can recall a called token` at login); the test passed on isolated re-run. The pre-existing skipped cancel test remains skipped. No QR workflow test failed in either the full suite or the targeted run.
