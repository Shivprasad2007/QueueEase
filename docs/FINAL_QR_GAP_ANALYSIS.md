# FINAL QR GAP ANALYSIS

Date: 2026-12-24
Branch: `feature/qr-token-system`
Base commit: `10b0b27`
Inputs reviewed in full:
- `docs/KILO_QR_TEST_REPORT.md`
- `QR_IMPLEMENTATION_REPORT.md`
- `docs/QR_FEATURE_IMPLEMENTATION_PLAN.md`

Current Git status: branch `feature/qr-token-system` with the existing uncommitted backend, frontend, test, configuration, report and documentation changes preserved. No files were modified, reset, deleted or cleaned as part of this analysis, and no database was reset. This analysis adds only this document.

## 1. Executive Summary

The backend QR implementation is substantially sound in the areas reviewed: HMAC signing with a dedicated secret, expiry and issue-time checks, unique nonces, ownership and role checks, counter/service authorization, transactional duplicate protection, concurrent-scan serialization, database unique constraints, validation and rate limiting are all present in source.

No **critical** authentication bypass, signature forge/tamper acceptance, cross-customer QR disclosure, or duplicate-success bug was confirmed in the current source. The existing backend test evidence (`75/75` reported independently by both reports) and the frontend QR E2E evidence reported by OpenCode (`2/2` targeted, `47 passed / 1 pre-existing skip` full suite) are consistent with the code as written.

However, the feature is **not yet production-ready** because of:

1. A practically unusable manual fallback path: staff must enter the complete signed JSON reference, but the customer UI offers no way to obtain that text (camera failure leaves no normal workflow).
2. The camera scanning path — the core staff workflow — has not been executed in any automated or documented manual verification.
3. Customer QR eligibility does not match staff scan eligibility: a customer can generate/download a QR for a waiting token whose queue is paused/closed or whose service is inactive, and staff scanning will always reject it.
4. Security/privacy and robustness gaps: signed QR references in a GET query string, in-memory/IP-keyed rate limiting, customer email/phone overexposure in the scan response/UI, and camera-stop cleanup failure paths.
5. Significant frontend/test coverage gaps (no frontend unit-test runner; camera, expiry UI, role gates, rate limits, service-inactive and CALLED-token success paths are untested).

Kilo’s report is primarily a test-execution summary, not an independent frontend/security source review. It correctly reports the tests it ran and the test-database reset guard, but it did not execute Playwright or audit the frontend components and therefore missed the issues below.

## 2. Comparison of the Two Reports

| Topic | Kilo report | OpenCode report | Source verification |
|---|---|---|---|
| Backend integration tests | `NODE_ENV=test npm test`: 9 files, 75 tests passed; QR file 9/9 | Same 75/75 reported | Test file `server/test/qr-scan.test.js` contains 9 tests matching the described coverage. Tests were not re-run in this analysis. |
| Lint | Passed | Passed | No lint-disablement beyond existing `eslint-disable-next-line` in `useLiveData`/StaffDashboard existing code; no source changes made in this analysis. |
| Frontend build | Passed (~10.89s) | Passed; lazy `StaffScanPage` and `qr-scanner` chunks | `client/vite.config.js` has `html5-qrcode` manual chunk; `App.jsx` lazy-loads `StaffScanPage`. Build was not re-run here. |
| E2E | Explicitly not run | QR workflow 2/2; full suite 47 passed, 1 existing conditional skip | E2E file covers customer display/download and staff manual reference entry only. Camera flow is not exercised. |
| Confirmed bugs | “No critical runtime failures observed”; reset-guard warning and operational reset risk noted | Claims frontend implemented and verified; acknowledges hardware camera untested and no frontend unit runner | No critical auth/replay bug confirmed, but several bugs/gaps listed below were missed by both reports. |
| Test DB reset guard | Noted as expected guard behavior | Report states helper reset only test DB | Confirmed: `server/test/helpers.js:7` requires `test` in DB name; `server/scripts/setup-db.js:14-20` refuses `--reset` under `NODE_ENV=test` unless DB name contains `test`. |
| QR secret separation | Noted distinct from JWT secret | Documented | Confirmed in `server/src/config/env.js` (`QR_SECRET` min 32, `superRefine` rejects equality with `JWT_SECRET`). `.env`/`.env.test` are git-ignored. |
| Readiness conclusion | Backend READY; frontend/E2E pending | Frontend implemented and verified except hardware camera | Backend core is credible; frontend and release readiness are blocked by the gaps in this document. |

### Report accuracy issues

- OpenCode’s report says frontend QR behavior is covered by Playwright E2E. In reality the E2E covers **only** authenticated QR display/download and staff **manual** reference verification. Camera init/permission/start/stop/cleanup, expiry UI, download failure, copy, and scanner error UI states are not covered.
- `StaffScanPage.jsx:130` and the report’s security framing should not imply every attempt is audited. Invalid, expired, malformed, unauthenticated or validation-failed references are rejected before `validateTokenForScan` and are **not** written to `token_scans`; unknown token IDs also cannot be recorded because of the token foreign key.
- Kilo’s report does not review frontend source or security edge cases beyond the migration/tests; it should be treated as a verification log, not a clean bill of health.

## 3. Completed Functionality (Verified in Source)

### Backend
- **Signed, expiring, versioned QR payloads** — `server/src/services/qrcode.service.js`
  - Payload `{ v: 1, type: 'token', id, iat, exp, nonce, sig }`.
  - HMAC-SHA256 over canonical fields using dedicated `QR_SECRET`; timing-safe signature comparison.
  - 128-bit random hex nonce, configurable TTL (default 300s, env range 30–86400), future issue-time skew check, expiry check, strict field/format checks.
  - PNG data-URL generation through `qrcode`.
- **Customer QR endpoints** — `server/src/controllers/public.controller.js`, `server/src/routes/public.routes.js`
  - `GET /api/public/qr/generate/:tokenId`: authenticated `CUSTOMER`, rate-limited, positive integer param validation, ownership check, `WAITING`/`CALLED` status and today's-queue check, safe generation error.
  - `GET /api/public/qr/validate`: authenticated `CUSTOMER`, rate-limited, signed-reference verification, ownership/status/today checks.
- **Staff scan endpoint** — `server/src/controllers/staff.controller.js`, `server/src/routes/staff.routes.js`
  - `POST /api/staff/qr/scan` behind `authRequired` + `requireRole('STAFF')`, QR rate limiter, Zod body validation, signed-reference validation, structured success/error responses.
- **Transactional scan authorization/duplicate protection** — `server/src/services/qr.validation.service.js`
  - Locks the token row (`SELECT ... FOR UPDATE`) and serializes concurrent scans.
  - Enforces `STAFF` role, active counter assignment for the token's service, serving-counter ownership for called tokens, eligible token status, today's queue, and queue-open/service-active rules for waiting tokens.
  - Records failure attempts with bounded reasons where token exists; records success with nonce.
  - Unique constraints in `server/db/migrations/0003_token_scans.sql` and `server/db/schema.sql` enforce one success per token and per nonce while allowing multiple failure rows.
- **Validation, rate limiting, migration, configuration**
  - Strict Zod QR schemas in `server/src/validation/schemas.js`.
  - Dedicated `createQrRateLimiter` in `server/src/middleware/rateLimit.js`.
  - Migration `0003_token_scans` plus schema snapshot; test helper truncates `token_scans`.
  - `server/.env.example`, `deploy/.env.example`, `docker-compose.yml`, and `.github/workflows/ci.yml` updated for `QR_SECRET` and QR settings.
- **Intentional policy verified**
  - `ADMIN` accounts are rejected from staff scanning (`403 FORBIDDEN`); admin workflows remain on admin endpoints. This is tested and documented, not a bug.

### Frontend
- **Customer QR display/download** — `client/src/components/domain/QRCodeDisplay.jsx`
  - Authenticated fetch through the shared `api` client; abort cleanup; loading skeleton; safe error-code messaging; permanent vs retryable errors; no payload/signature rendered.
  - Shows token number, status, service, queue date, time and validity; expiry countdown and regenerate action; hides expired QR.
  - Real PNG download via base64 → bytes → Blob; clipboard image copy with fallback toast.
- **Token detail integration** — `client/src/components/domain/TokenDetailModal.jsx`
  - Removed old unauthenticated `window.location.href` download; QR section only for customer scope with `WAITING`/`CALLED`.
- **Staff scanner** — `client/src/components/staff/QRScanner.jsx`
  - Dynamic `html5-qrcode` `Html5Qrcode` import; camera enumeration, rear-camera preference, selection before start; start/stop/unmount cleanup; first-decode lock; stop-before-POST; duplicate submission guards.
  - Manual signed-reference fallback with client validation and safe error copy.
  - Uses shared `api.post('/staff/qr/scan', { reference })`; maps scan error codes; renders verified result with token number, customer, service, counter, status, scan time.
- **Staff page, navigation, routing and chunks**
  - `client/src/pages/staff/StaffScanPage.jsx`: assigned counter/service context, guidance, refresh after scan.
  - `client/src/App.jsx`: STAFF-protected `/app/staff/scan` route with lazy page and accessible Suspense fallback.
  - `client/src/lib/navigation.js` and `StaffDashboardPage.jsx`: clear “Scan QR” navigation and dashboard action.
  - `client/vite.config.js`: separate `qr-scanner` chunk.
- **E2E and harness**
  - `e2e/qr-workflow.test.js`: customer authenticated QR display/download; staff manual verification, bare-label rejection, duplicate rejection, malformed reference rejection.
  - `playwright.config.js`: `navigationTimeout` raised to 60s for cold Vite startup.

## 4. Confirmed Bugs and Integration Problems

No **critical** bugs were confirmed. Findings are prioritized by production impact.

### High

#### H1 — Manual fallback cannot be completed in the normal product flow
- **Evidence:** `QRScanner.jsx:425-454` requires the full signed JSON reference; `QRScanner.jsx:597-622` describes pasting the “full content” and rejects bare token labels. `server/src/services/qrcode.service.js:76-117` only accepts signed JSON. Customer `QRCodeDisplay.jsx:184-234` offers only PNG download and image copy; it never exposes or copies the raw reference text, and the payload is intentionally not rendered. The E2E test bypasses this by reading the reference directly from the API (`e2e/qr-workflow.test.js:100-115, 193`).
- **Impact:** If a staff device has no camera, denied permission, or fails to start, there is no practical way for staff to obtain the required reference from the customer UI. The required “manual token entry fallback” is only usable with an external QR decoder or direct API access.
- **Fix options:** Add a staff-side QR image upload/scan using `html5-qrcode`'s `scanFile` on the downloaded PNG/screenshot (keeps the “do not expose internal payload” constraint), or define a deliberate backend-supported fallback. Do not simply reveal/accept bare token labels without revisiting the security model.

#### H2 — Customer QR eligibility diverges from staff scan eligibility
- **Evidence:** `public.controller.js:63-86` (`qrGenerate`) and `public.controller.js:116-146` (`qrValidate`) allow `WAITING` tokens for today's queue without checking `q.status === 'OPEN'` or `s.is_active`. `qr.validation.service.js:151-167` rejects `WAITING` scans with `QUEUE_NOT_OPEN` or `SERVICE_INACTIVE`.
- **Impact:** Customers can generate, download and see a countdown for a QR that staff scanning is guaranteed to reject. This conflicts with the requirement to generate/display QR codes for eligible tokens only and creates avoidable counter friction.
- **Fix:** Apply the same eligibility policy in generate/validate as scan (queue open and service active for `WAITING`; explicitly document/implement the policy for `CALLED`, which is currently exempt from queue-open/service-active checks during scan). Add regression tests for each state.

### Medium

#### M1 — Signed QR reference is sent in a GET query string and logged
- **Evidence:** `server/src/routes/public.routes.js:23-30` defines `GET /api/public/qr/validate` with `reference` as query parameter; `public.controller.js:111` reads `req.query.reference`. Morgan logging (`server/src/app.js:55-57`) logs request URLs including query strings in non-test environments. No frontend code calls this endpoint.
- **Impact:** A short-lived signed QR reference (a bearer-style credential) can leak into access logs, browser history and referrer/history surfaces. The endpoint is unused by the product UI and expands attack surface.
- **Fix:** Remove the unused endpoint or change it to POST with a body; add redaction/filtering for any signed reference query/body fields in logs; restrict/disable logging of sensitive query data.

#### M2 — QR rate limiter is in-memory, IP-keyed and untested
- **Evidence:** `server/src/middleware/rateLimit.js:9-23` uses `express-rate-limit` defaults (process-local memory store, IP key). `app.js:26` sets `trust proxy = 1`. No test references `QR_RATE_LIMITED`.
- **Impact:** Multiple API instances do not share counters; shared NAT/corporate IPs can collectively exhaust limits; an attacker distributing requests across instances or IPs is not bounded globally. Enforcement is also unverified by tests.
- **Fix:** Use a shared store for multi-instance deployments (or document single-instance constraint), consider authenticated-user keying where appropriate, and add 429 behavior tests for public generate/validate and staff scan.

#### M3 — Camera stop failure can leak an active camera stream
- **Evidence:** `QRScanner.jsx:218-234`: `stopCamera` clears `scannerRef.current` before `scanner.stop()` and swallows stop errors, then calls `scanner.clear()`. In `html5-qrcode` v2.3.9, `clear()` throws while scanning, so if `stop()` fails/rejects the reference is lost, the UI reports idle, and the media stream may remain open.
- **Impact:** Privacy/resource issue (camera stays active after UI says stopped/unmounted) on transient stop failures or device/browser errors.
- **Fix:** Retain the scanner reference until stop succeeds, fall back to explicitly stopping rendered media tracks, surface or log cleanup failure, and add a failure-path test/mock.

#### M4 — QR expiry countdown uses TTL at receipt instead of server expiry; malformed payload disables expiry
- **Evidence:** `QRCodeDisplay.jsx:122-131` computes `expiresAt = Date.now() + (payload.exp - payload.iat) * 1000`, ignoring the actual server `exp` and any delay; if payload is missing/invalid it sets `expiresAt = null` and the QR has no expiry state (`QRCodeDisplay.jsx:158-171, 280-342`), remaining displayed indefinitely.
- **Impact:** The displayed QR can remain visible slightly past server expiry (network latency), and a server response with a valid `qrCode` but malformed/missing `payload` never expires client-side. Staff scanning correctly rejects it, but the customer sees a misleading valid QR.
- **Fix:** Return/consume an explicit remaining lifetime or expiry instant from the authenticated response, account for receipt delay, and treat missing/invalid expiry metadata as an error/retryable state rather than an indefinite QR.

#### M5 — Staff scan response exposes more customer data than required
- **Evidence:** `queue.service.js:58-63` serializes `customer.email` and `customer.phone`; `staff.controller.js:64-70` returns the full serialized token; `QRScanner.jsx:685-690` renders customer name and phone. Email is not displayed by the scanner.
- **Impact:** Unnecessary PII exposure in the scan API payload beyond the stated scanner display requirements; widens the impact of any client/logging/screenshot leak.
- **Fix:** Build a minimal scan-result DTO (token number, customer display name, required contact field if business-approved, service, counter, status, position, timestamps). Remove email/phone from scan response unless explicitly required.

#### M6 — Staff result omits queue position and token generation/booking time from the plan
- **Evidence:** Plan display requirements (`docs/QR_FEATURE_IMPLEMENTATION_PLAN.md:51-57`) include queue position and booking/generation time. Backend returns enriched `position` and `createdAt` for the scanned token (`queue.service.js:195-220`; `serializeToken` includes `createdAt`), but `QRScanner.jsx:633-715` renders only token number, customer, service, counter, status and scan time.
- **Impact:** Staff lack plan-specified context at verification time.
- **Fix:** Render `result.token.position` (with sensible handling for `CALLED`/null) and `formatDateTime(result.token.createdAt)`; add E2E/manual assertion.

### Low

#### L1 — Object URL revoked synchronously immediately after download click
- **Evidence:** `QRCodeDisplay.jsx:184-209` calls `URL.revokeObjectURL(url)` immediately after `anchor.click()`.
- **Impact:** Some browsers (notably Safari/Firefox variants) can cancel or fail the download if the blob URL is revoked before the download begins. Chromium E2E passes.
- **Fix:** Revoke in a `setTimeout` after click (and clean up on unmount if needed).

#### L2 — UI copy falsely claims every scan attempt is recorded
- **Evidence:** `StaffScanPage.jsx:130` says “Every scan attempt is recorded against your staff account.” In reality `staff.controller.js:59-62` validates signature/expiry first; invalid, expired, malformed, unauthenticated or validation-failed attempts never reach `validateTokenForScan`; unknown tokens are not recorded because of the FK (`qr.validation.service.js:65-67`).
- **Impact:** Misleading audit/compliance expectations for staff.
- **Fix:** Reword to “Verified scan attempts are recorded against your staff account” or record all attempts if audit requirements genuinely demand it (would need nullable token FK/design change).

#### L3 — Missing QR response is mislabeled as missing token and made permanently non-retryable
- **Evidence:** `QRCodeDisplay.jsx:38-48` maps `MISSING_QR` to `MISSING_TOKEN`; both are in `PERMANENT_ERROR_CODES` (`lines 18-24`). The displayed message says “Token details are missing” even when token details loaded and only the QR image was omitted.
- **Impact:** Misleading error and no retry for a potentially transient malformed response.
- **Fix:** Keep `MISSING_QR` distinct, retryable, with accurate copy.

#### L4 — Defensive payload bounds are slightly permissive
- **Evidence:** `qrcode.service.js:51` rejects `ttl === 0` but not negative TTL (API env bounds prevent this, so not externally reachable); `validateQrCode` validates required fields but does not reject extra JSON keys (signature only covers canonical fields, so extra keys are ignored).
- **Impact:** Internal misuse/defense-in-depth only; no confirmed external exploit.
- **Fix:** Reject `ttl <= 0`, and consider rejecting unknown payload keys for strictness.

#### L5 — Audit table has no retention/cleanup policy
- **Evidence:** `token_scans` records all success/failure attempts with no pruning job or retention config.
- **Impact:** Unbounded growth over time, operational footprint.
- **Fix:** Add retention/archival policy and monitoring for scan volume/failures.

#### L6 — Customer QR “Time” displays token creation time, not QR generation time
- **Evidence:** `TokenDetailModal.jsx:162` passes `token.createdAt` as `generatedAt`; `QRCodeDisplay.jsx:312-327` labels the field “Time”. Actual QR `iat` is available server-side but not surfaced as a separate timestamp.
- **Impact:** Minor ambiguity for customers/operators; the QR validity window is separate.
- **Fix:** Clarify label (“Token created”) or surface server QR generated/expires times.

## 5. Security Findings

### Controls verified as present
- Dedicated `QR_SECRET` required (>=32 chars), must differ from `JWT_SECRET`; local `.env`/`.env.test` are git-ignored and untracked.
- HMAC-SHA256 signature verification over canonical fields with timing-safe comparison; tampered/malformed/expired/future-skewed payloads rejected.
- Customer ownership enforced on both public QR endpoints; `CUSTOMER` role required.
- Staff scan restricted to active `STAFF` accounts (session revocation/active account checked by shared `authRequired`); customer/admin roles denied.
- Staff authorization checks active counter assignment for the token's service, serving-counter ownership for called tokens, token status, today's queue, queue state and service state for waiting tokens.
- Transactional token row lock plus unique DB constraints prevent duplicate successful scans and serialize concurrent scans; failures are recorded without blocking multiple attempts.
- Strict Zod validation, bounded reference length (1–1024), JSON body limit, rate limiting and generic error responses in production; no QR payload/secret echoed in backend error messages.
- Frontend does not render QR payload/signature; only standard metadata is displayed.

### Security/privacy concerns to address
1. **Signed reference in GET query/logs (M1)** — remove/move endpoint to POST body and redact sensitive query logging.
2. **Rate limiting scalability and keying (M2)** — shared store and tests; IP-only limits can be both bypassed across instances and unfair behind NAT.
3. **PII minimization in scan response (M5)** — remove unused email and unnecessary phone exposure from scan DTO unless required.
4. **Unused `GET /api/public/qr/validate` surface** — either use it intentionally with safe transport or remove it; no frontend consumer exists.
5. **Audit record completeness vs UI claim (L2)** — document actual audit semantics; if compliance needs all attempts, redesign recording (e.g., nullable token reference with hash/prefix, bounded representation).
6. **Camera stream cleanup failure (M3)** — ensure camera is always stopped on error/unmount to avoid privacy exposure.
7. **Client-side expiry fail-open (M4)** — do not display a non-expiring QR if expiry metadata is absent.
8. **Existing test-only stack traces** — `server/src/middleware/errorHandler.js:90` appends a short stack only when `env.isTest`; production does not. Keep production behavior unchanged and ensure no test environment is deployed publicly.

## 6. Missing Functionality

1. **Practical manual/offline fallback (H1)** — staff cannot obtain the required full signed reference from the customer UI when the camera is unavailable. Image-upload scanning or another backend-supported fallback is needed.
2. **Queue position and booking/generation time in staff results (M6)** — required by the implementation plan and already returned by the API, but not displayed.
3. **Customer QR generation timestamp/expiry clarity (L6, M4)** — no explicit QR generation instant displayed; expiry calculation is approximate and fails open on missing metadata.
4. **Frontend automated tests for scanner/QR states** — no unit-test runner/scripts exist in `client/package.json`; camera and several UI states have no automated coverage.
5. **Rate-limit verification and multi-instance strategy (M2)** — implemented but untested and process-local.
6. **Retention/cleanup for scan audit records (L5)**.
7. **Optional resilience enhancement** — automatic QR refresh shortly before expiry or after expiry (currently manual regenerate only); upload QR image fallback for staff.

## 7. Test Coverage Gaps

### Existing reported coverage (not re-run in this analysis)
- Backend (`server/test/qr-scan.test.js`, 9 tests): invalid parameters/unauthenticated; prohibited roles (`CUSTOMER`, `ADMIN`); ownership/role on public endpoints; wrong service/wrong counter; cancelled/completed tokens; paused queue/stale queue; expired/tampered/malformed/unknown payloads; valid scan response and persisted nonce; duplicate scan (same QR and fresh QR); concurrent scans.
- E2E (`e2e/qr-workflow.test.js`, 2 tests): customer QR display/download PNG magic bytes and metadata, old unauthenticated download absent; staff navigation, bare label rejection, full signed reference success + rendered fields, duplicate blocked, malformed reference error.
- Full suite reported: 47 passed, 1 pre-existing conditional skip, 0 failed.
- Kilo independently reported backend 75/75, lint, build; did not run Playwright.

### Gaps (prioritized)
| Priority | Gap | Why it matters |
|---|---|---|
| High | **Camera path never executed** (start, permission granted/denied, device selection, stop, unmount cleanup, stale-start race, first-decode lock, duplicate decode guard) | The main staff scanning workflow and the dynamic `html5-qrcode` integration are unverified at runtime. Headless no-camera test is not sufficient evidence; manual device verification and mocked/fake-camera tests are required. |
| High | **No end-to-end test of manual fallback getting its reference from the customer UI** | Current E2E seeds the reference out-of-band, masking H1. |
| High | **Eligibility parity untested** | No test that generating/validating a QR for a paused/closed queue or inactive service is rejected; no test for `SERVICE_INACTIVE` at all. |
| High | **No E2E for `/app/staff/scan` role gate** | Customer/admin access to `/app/staff/scan` and unauthenticated redirect are not explicitly tested, though the route uses `RoleGate roles={['STAFF']}`. |
| Medium | No test for successful scan of a `CALLED` token by the correct serving-counter staff | Only WAITING success is tested; CALLED success and serving-counter enforcement success path are not directly covered. |
| Medium | No QR rate-limit tests (`429 QR_RATE_LIMITED`) for public generate/validate and staff scan | Limiter behavior/route ordering/config unverified. |
| Medium | No tests for QR secret/config validation (short secret, `QR_SECRET === JWT_SECRET`, TTL bounds) | Startup guard could regress silently. |
| Medium | No frontend tests for QR expiry UI, countdown/regenerate, loading skeleton, retryable vs permanent errors, 429/401/403/ineligible states, clipboard copy, download failure | Core UX/error handling is unverified beyond happy-path display/download. |
| Medium | No E2E for CALLED token results (counter display), no-assigned-counter staff state, or scan network/server failure states | Scanner UI states are largely untested. |
| Medium | No unit tests for `validateQrCode` boundary cases (future `iat` skew, `exp === now`, nonce/sig format, extra keys, negative TTL) | Security service edge cases rely on integration paths only. |
| Low | Failure audit assertions only cover `WRONG_SERVICE`, `WRONG_COUNTER`, `DUPLICATE_SCAN`; not `QUEUE_NOT_OPEN`, `SERVICE_INACTIVE`, `STATUS_*`, stale queue | Audit completeness for all reasons unverified. |
| Low | Full-suite one conditional skip remains (`customer can cancel an eligible (WAITING) token` when no active waiting token is available); unrelated to QR but hides a skipped path | Pre-existing; note for suite health. |
| Low | No tests for duplicate-scan DB unique-constraint fallback independently of row lock | Defense-in-depth relied upon in code. |

## 8. Prioritized Implementation Plan

> Do not reset the development database. All destructive test setup must target the dedicated test database only; do not commit `.env` contents or secrets.

### P0 — Release blockers

1. **Fix the manual fallback workflow (H1)**
   - Preferred low-risk fix: add staff-side QR image upload using `html5-qrcode`'s `scanFile`/`scanFileV2` on the downloaded PNG/screenshot, feeding decoded text into the existing `processReference()` flow. Add file validation, size limits, busy-state guards, and error mapping.
   - Alternative: product-approved backend-supported fallback that does not accept bare labels without security review.
   - Add E2E/component tests proving a camera-disabled staff member can verify a customer QR using the downloaded image.

2. **Verify and harden the camera workflow (H2/M3)**
   - Manual test on real desktop and mobile browsers over HTTPS/localhost: permission prompt/deny, no camera, multiple cameras/rear selection, start/stop, first decode stops camera, unmount while scanning, unmount while starting, API failure after decode, restart after failure.
   - Add automated browser tests with mocked `getUserMedia`/`Html5Qrcode` or Chromium fake-camera flags.
   - Fix `stopCamera` so the reference is retained until stop resolves; explicitly stop media tracks on failure; never claim idle while stream remains active.

3. **Align customer QR eligibility with staff scan eligibility (H2)**
   - In `qrGenerate` and `qrValidate`, enforce queue `OPEN` and service active for `WAITING` tokens (mirroring `qr.validation.service.js`), and explicitly decide/verify CALLED-token policy.
   - Return meaningful existing error codes (`QUEUE_NOT_OPEN`/`SERVICE_INACTIVE` or documented `INELIGIBLE_TOKEN`) and map them in `QRCodeDisplay`.
   - Add backend and E2E tests for paused/closed queue and inactive service on generate/validate/scan.

4. **Ensure QR expiry cannot fail open (M4)**
   - Return explicit expiry/lifetime metadata from generate API (or use payload fields deterministically accounting for response receipt) and treat missing/invalid expiry metadata as retryable error.
   - Add tests for expiry countdown, regenerate, and malformed metadata.

### P1 — High-value production hardening

5. **Remove signed QR references from URL query strings/logs (M1)**
   - Remove unused `GET /api/public/qr/validate` or migrate to POST body; add log redaction for `reference` if retention is needed; test no reference appears in server logs.

6. **Harden rate limiting (M2)**
   - Add shared store configuration for multi-instance deployment or explicitly document single-instance limitation; review IP vs user keying; add automated 429 tests for both public and staff endpoints.

7. **Minimize scan result PII (M5)**
   - Replace full serialized token with a focused scan-result DTO; remove email and unnecessary phone; update frontend/tests accordingly.

8. **Complete plan-specified staff result fields (M6)**
   - Display queue position and token generation/booking time; handle `CALLED`/null positions clearly. Add E2E assertions.

9. **Fix low-severity correctness/UX items**
   - Defer `URL.revokeObjectURL` (L1).
   - Correct scan-attempt audit copy or implement complete audit recording (L2).
   - Separate `MISSING_QR` from `MISSING_TOKEN` and allow retry (L3).
   - Add `ttl <= 0`/strict-key defensive validation if desired (L4).
   - Clarify token creation time vs QR generation time (L6).

### P2 — Test expansion and operational readiness

10. **Backend test expansion**
    - `SERVICE_INACTIVE` waiting scan; CALLED success by assigned serving-counter staff; all failure audit reasons; rate-limit 429; env config validation; `validateQrCode` unit edges (future `iat`, exact expiry, malformed nonce/sig, extra keys, negative TTL); unknown-token logging semantics.

11. **E2E expansion**
    - QR expired UI + regenerate + countdown; loading/error/retry/ineligible/429/401 states; download failure/copy fallback; role gates for `/app/staff/scan` (customer, admin, unauthenticated); staff with no assigned counters; CALLED scan showing counter; API/network failure in scanner; camera-permission mock/fake media; manual fallback via uploaded image.

12. **Add frontend test runner**
    - Introduce Vitest + React Testing Library (or document and approve an E2E-only policy) and cover `QRCodeDisplay`, `QRScanner`, `TokenDetailModal` states; do not weaken existing lint rules.

13. **Operational hardening**
    - `token_scans` retention/archival job + monitoring for scan volume/failure spikes; rate-limit observability; secret rotation runbook; verify CI has `QR_SECRET` and migration `0003` in all environments.

### Suggested verification commands after changes

- `npm run lint`
- `npm test -w server` (dedicated test DB only; never development `queueease`)
- `npm run build -w client`
- `npx playwright test e2e/qr-workflow.test.js`
- `npm run test:e2e`
- New unit/component tests once the frontend test runner is added.

## 9. Production Readiness Conclusion

The backend QR security core is credible and covered by reported passing tests; no critical security bypass was confirmed. The feature should **not** be called production-ready until at least the P0 items are resolved and verified: manual fallback usability, real camera workflow verification/cleanup, eligibility parity, and fail-closed expiry handling. P1 items (query-string reference removal/log redaction, rate-limit scalability, PII minimization, result completeness, low-severity fixes) should follow before a production rollout, with P2 test expansion to prevent regressions.
