# QueueEase QR Critical Fix Report

Date: 2026-12-24
Branch: `feature/qr-token-system`
Scope: the five must-fix issues from `docs/FINAL_QR_GAP_ANALYSIS.md`.

## 1. Safety and Workspace Notes

- Inspected `git branch --show-current` and `git status --short` before editing; the existing uncommitted QR, documentation, test and configuration work was preserved.
- No `git reset`, `git clean`, force push or destructive development-database command was run.
- No environment variables, credentials, secrets or `.env` contents are recorded here.
- Test runs used the dedicated test database guard/harness; the backend and Playwright harnesses recreated only `queueease_test` as configured by the existing safety guards.
- No migration or database schema change was needed for these fixes.

## 2. Fix Summary

| Must-fix item | Status | Key outcome |
|---|---|---|
| 1. Manual QR fallback | Fixed | Customer QR screen can show or copy the exact opaque signed reference; staff paste it into the existing manual field, which uses the same `POST /api/staff/qr/scan` backend validation/authorization as camera scanning. |
| 2. Camera scanning | Fixed (code + mocked tests) | Permission-denied, unavailable, busy, unsupported and insecure-context failures map to clear guidance; device selection is shared/tested; camera startup/stop/error paths are hardened. Real hardware capture remains a manual verification item. |
| 3. Eligibility mismatch | Fixed | One shared `evaluateQrEligibility()` policy now governs customer generation, customer validation and staff scanning. Paused/closed queues and inactive services are rejected consistently. |
| 4. Camera cleanup | Fixed | `releaseScanner()` stops all media tracks before/after `scanner.stop()`, handles rejected/thrown/hung stop and `clear()` failures, and unmount cleanup stops tracks synchronously before async teardown settles. |
| 5. Expiry handling | Fixed | Backend returns an absolute `expiresAt` timestamp; frontend validates it strictly, uses it directly, hides expired QR codes, rejects malformed/missing metadata, and supports safe regeneration. |

## 3. Detailed Fixes

### Fix 1 — Manual QR fallback

**Problem:** Staff manual entry required the full signed JSON reference, but the customer UI only exposed PNG download/image copy, so the fallback could not be completed in the normal product flow.

**Changes:**
- `server/src/controllers/public.controller.js`
  - `GET /api/public/qr/generate/:tokenId` now returns the exact opaque `reference` string (`JSON.stringify(payload)`) alongside the existing `qrCode` and `payload` fields, plus `issuedAt` and `expiresAt`.
- `client/src/components/domain/QRCodeDisplay.jsx`
  - Added a **Manual verification** section with **Show manual code** / **Copy reference** controls.
  - The reference is hidden by default and only shown on explicit request; it is rendered as an opaque string (no signing secret, customer email/phone or signature explanation is displayed).
  - Copying uses the clipboard API with a reveal-and-copy-manually fallback if the clipboard is unavailable/fails.
  - The manual section is hidden when the QR is expired or unavailable.
- `client/src/components/staff/QRScanner.jsx`
  - Updated manual-entry guidance to tell staff to use the customer’s **Show manual code** / **Copy reference** option.
  - Manual and camera submissions continue to use the same `processReference()` → `POST /staff/qr/scan` path, so signature/expiry validation, staff/service/counter authorization, duplicate protection and audit recording are identical.

**Security notes:** The reference contains only the signed token payload (`v`, `type`, `id`, `iat`, `exp`, `nonce`, `sig`); it contains no signing secret and no customer PII. It is the same short-lived bearer-style value already encoded in the customer’s QR image, and the server still enforces expiry, ownership/role, counter/service assignment and one-success-per-token rules.

**Tests added/covered:**
- Backend integration test verifies server metadata (`reference`, `issuedAt`, `expiresAt`) and manual submissions for:
  - valid reference → `200 SUCCESS`
  - invalid reference → `400 INVALID_QR`
  - expired reference → `400 QR_EXPIRED`
  - duplicate submission → `409 DUPLICATE_SCAN`
- Existing backend tests continue to cover malformed/tampered/unknown references, wrong service/counter, status/queue/date rules and concurrent duplicate scans.
- E2E test: customer opens token details → shows manual code → verifies clipboard matches displayed reference → staff logs in on a separate browser context → pastes the reference on `/app/staff/scan` → sees verified token details.
- Existing E2E test continues to cover bare-label rejection, duplicate manual scans and malformed manual references.

### Fix 2 — Camera scanning

**Changes in `client/src/lib/qrCamera.js` (new) and `client/src/components/staff/QRScanner.jsx`:**
- Moved camera failure mapping into reusable `describeCameraFailure()` and expanded handling for:
  - permission denied (`NotAllowedError`, `PermissionDeniedError`, `SecurityError`, permission text)
  - missing camera (`NotFoundError`, `DevicesNotFoundError`, no-camera text)
  - busy/unavailable (`NotReadableError`, `TrackStartError`, `AbortError`, “in use”/“busy”/“could not start” text)
  - overconstrained settings, insecure context and unsupported browser/mediaDevices
- Added `selectPreferredCamera()` and used it in `startCamera()`: preserves a valid selected camera, otherwise prefers a rear/back/environment camera, then the first available camera.
- Hardened startup failure handling so partially started scanners are released through `releaseScanner()` even if the component unmounted during start.
- Added a `stopping` scanner state so the UI does not claim idle until async cleanup has completed.
- Preserved first-decode handling: the scanner stops before submitting, and duplicate decode/submission guards remain in place.

**Tests added:**
- `client/src/lib/qrCamera.test.js`
  - permission denied, no camera, busy/unavailable, unsupported and insecure-context mapping
  - preferred camera selection (explicit selection, rear/back preference, fallback, empty list)
  - lifecycle cleanup cases described under Fix 4
- E2E test with a safe `addInitScript` mock of `navigator.mediaDevices.getUserMedia` rejecting with `NotAllowedError`: staff clicks **Start camera**, sees the **Camera unavailable** alert with permission-denied guidance, and the manual fallback remains visible/usable.

### Fix 3 — Eligibility mismatch

**New shared policy:** `server/src/services/qr.eligibility.service.js`

`evaluateQrEligibility({ status, queueIsToday, queueStatus, serviceIsActive, servingCounterId })` is now the single rule used by:
- `GET /api/public/qr/generate/:tokenId`
- `POST /api/staff/qr/scan` (via `qr.validation.service.js`)

> Follow-up: the unused `GET /api/public/qr/validate` endpoint listed here in the original baseline was removed during the later security hardening; see `docs/QR_SECURITY_HARDENING_REPORT.md`.

**Rule:**
- Token status must be `WAITING` or `CALLED`.
- Token must belong to today’s queue (`queue_date = CURDATE()`).
- `WAITING` tokens require an `OPEN` queue and an active service.
- `CALLED` tokens are exempt from queue/service-active checks (they are already being served) but must be assigned to a serving counter (`serving_counter_id`).
- Staff-specific authorization (active counter assignment for the token’s service and serving-counter ownership) still applies on top of this shared eligibility rule.

**Error mapping:**
- Customer generation: `QUEUE_NOT_OPEN` and `SERVICE_INACTIVE` are now returned as `400` with the same codes; status/date/unassigned-called rejections remain `INELIGIBLE_TOKEN`.
- Staff scanning: keeps `409` responses with `QUEUE_NOT_OPEN`, `SERVICE_INACTIVE`, `TOKEN_NOT_ELIGIBLE` (including `UNASSIGNED_TOKEN`) and `TOKEN_EXPIRED` (stale queue).
- `QRCodeDisplay.jsx` maps `QUEUE_NOT_OPEN` and `SERVICE_INACTIVE` to clear retryable customer messages.

**Regression test added:** `enforces one consistent QR eligibility rule for generation and scanning` covers:
- `PAUSED` and `CLOSED` queue: generate and scan both reject with `QUEUE_NOT_OPEN`.
- Inactive service: generate rejects with `400 SERVICE_INACTIVE`; scan rejects with `409 SERVICE_INACTIVE` and records the `SERVICE_INACTIVE` failure reason.
- Cleanup restores queue `OPEN` and service active state in `finally`.

### Fix 4 — Camera cleanup

**Changes:**
- Added `stopMediaTracksIn(root)` to stop every `MediaStreamTrack` attached to `<video>` elements (including the container itself if it is a video), clear `srcObject`, and continue through individual track/stop errors.
- Added `releaseScanner(scanner, { container, stopTimeoutMs })`:
  1. Stops DOM media tracks immediately, before calling `scanner.stop()`.
  2. Awaits `scanner.stop()` inside `try/catch` with a bounded timeout (default 3 s); sync throws, rejected promises and hung stops are handled.
  3. Stops tracks again, attempts `scanner.clear()` in `try/catch`, and stops tracks once more.
  4. Never rejects; returns `{ stopError }` for callers/tests without leaking background promise rejections.
- `QRScanner.jsx`
  - `stopCamera()` keeps the scanner reference until cleanup finishes, uses the `stopping` state during teardown, and only clears the reference in cleanup `finally`.
  - Captures the reader container while mounted so unmount cleanup can still stop tracks after React detaches the container from the document.
  - Unmount cleanup immediately calls `stopMediaTracksIn()` synchronously, then releases the scanner asynchronously with rejection suppression.
  - Failed starts and stale starts call `releaseScanner()` instead of separate stop/clear blocks.
  - Start is guarded while stopping; handles unmount during start without leaving a stream active.

**Tests added in `client/src/lib/qrCamera.test.js`:**
- stops every track in a container
- stops tracks even when `scanner.stop()` rejects and still calls `clear()`
- stops tracks when `scanner.stop()` throws synchronously and `clear()` throws
- recovers from a hung `scanner.stop()` using a bounded timeout
- stops tracks when there is no scanner instance
- continues stopping remaining tracks if one `track.stop()` throws

### Fix 5 — Expiry handling

**Backend change:** `GET /api/public/qr/generate/:tokenId` returns:
- `issuedAt`: ISO string derived from `payload.iat`
- `expiresAt`: absolute ISO string derived from `payload.exp`
- `reference`: exact signed reference string
- existing `qrCode` and `payload` fields remain for compatibility.

**Frontend changes:**
- New `client/src/lib/qrExpiry.js`:
  - `parseServerExpiresAt(value)` requires a non-empty string that parses to a finite timestamp greater than epoch zero; returns `{ ok: false, reason: 'missing' | 'malformed' }` otherwise.
  - `isQrExpired(expiresAtMs, nowMs)` treats non-finite values as expired (fail closed).
  - `extractQrReference(data)` prefers server `reference` and falls back to serializing `payload`.
- `QRCodeDisplay.jsx`
  - Removed local expiry derivation from receipt time + `(exp - iat)`.
  - Uses `data.expiresAt` directly after validation.
  - Missing/malformed expiry metadata sets a retryable `INVALID_QR_EXPIRY` error state and never displays the QR image indefinitely.
  - Already-expired server timestamps immediately show the expired state, hide the QR/manual reference and offer **Generate new QR code**.
  - Countdown timer is based on the absolute expiry instant; expiry clears copy/reference state and hides the QR.
  - Regeneration resets state, aborts stale requests and fetches a fresh QR with fresh server metadata.
  - Small incidental hardening: Blob URL revocation is deferred until after download starts, and `MISSING_QR` is now a distinct retryable error instead of being mapped to permanent `MISSING_TOKEN`.

**Tests added:**
- `client/src/lib/qrExpiry.test.js`
  - valid ISO timestamp parsing
  - missing/non-string/empty/malformed/zero timestamp rejection
  - past, exact-boundary and invalid expiry treated as expired
  - reference extraction preference/fallback
- E2E test:
  - intercepts the generated QR response with an expired server `expiresAt` → expired alert shown, QR image absent, regenerate button visible
  - regenerates with the real server response → fresh QR visible, expired state gone
  - reopens with malformed `expiresAt` → invalid-expiry error shown, QR image absent, retry button visible

## 4. Files Changed

### New files
- `server/src/services/qr.eligibility.service.js`
- `client/src/lib/qrCamera.js`
- `client/src/lib/qrCamera.test.js`
- `client/src/lib/qrExpiry.js`
- `client/src/lib/qrExpiry.test.js`
- `client/vitest.config.js`
- `docs/QR_CRITICAL_FIX_REPORT.md`

### Modified files
- `server/src/controllers/public.controller.js`
- `server/src/services/qr.validation.service.js`
- `server/test/qr-scan.test.js`
- `client/src/components/domain/QRCodeDisplay.jsx`
- `client/src/components/staff/QRScanner.jsx`
- `client/package.json` (added client `test` script for the existing hoisted Vitest)
- `e2e/qr-workflow.test.js`
- `QR_IMPLEMENTATION_REPORT.md`

## 5. Test Additions Summary

| Suite | Before | Added | Final |
|---|---|---|---|
| `server/test/qr-scan.test.js` | 9 tests | 2 tests (eligibility parity; customer-provided manual reference valid/invalid/expired/duplicate) | 11 tests |
| Backend total | 75 tests | 2 tests | 77 tests |
| Client unit tests | No runner/tests | 2 files / 15 tests (camera helpers + expiry helpers) | 15 tests |
| `e2e/qr-workflow.test.js` | 2 tests | 3 tests (customer→staff manual reference flow; mocked camera permission denial; server expiry/malformed metadata) | 5 tests |
| Full Playwright suite | 47 passed, 1 skipped | +3 QR tests | 50 passed, 1 pre-existing skipped, 0 failed |

## 6. Actual Test Results

All commands were run from `E:\QueueEase` on 2026-12-24. No hardware camera verification was performed.

| Command | Result |
|---|---|
| `npm test -w client` | **Passed** — 2 test files, 15 tests passed |
| `npm run lint` | **Passed** — no errors or warnings emitted |
| `$env:NODE_ENV='test'; npm test -w server` | **Passed** — 9 test files, 77 tests passed; `test/qr-scan.test.js` 11/11 passed. The harness reset only the dedicated `queueease_test` database and the non-test reset guard still refused to touch `queueease`. |
| `npm run build -w client` | **Passed** — production build completed; lazy chunks include `StaffScanPage` and `qr-scanner` |
| `npx playwright test e2e/qr-workflow.test.js` | **Passed** — 5/5 tests passed |
| `npm run test:e2e` | **Passed** — 50 passed, 1 skipped, 0 failed (8.4m), run before the final reader-container capture hardening. The targeted QR suite was re-run after that final change and passed 5/5. The skip is the pre-existing conditional customer cancel-token test when no active waiting token is available. |

One targeted QA note: an initial run of the new manual-reference E2E failed only because it compared the UI-generated reference (fresh nonce) to a previously seeded API reference. The test now reads and verifies the UI reference itself and confirms the clipboard matches it; the final rerun passed.

## 7. Remaining Limitations and Out-of-Scope Gaps

1. **Real camera hardware is still not verified.** Automated coverage uses mocked/denied `mediaDevices`, pure helper lifecycle tests, and headless Chromium without a physical camera. Real camera permission prompts, device selection, actual QR decoding from video, and physical stream shutdown must be verified manually on desktop and mobile browsers.
2. **Client expiry uses the device clock.** `expiresAt` is the server-issued absolute timestamp, but the browser countdown compares it to local time; client clock skew can affect the displayed countdown. The server remains authoritative and rejects expired scans.
3. **Manual fallback requires the customer screen.** A customer who can only provide a downloaded PNG without showing the app cannot produce the reference text; the customer must use **Show manual code** / **Copy reference** on the token details screen. This satisfies the requested customer-side manual option without adding staff image-upload decoding.
4. **Client tests are pure Node-environment helper tests.** There is still no jsdom/React component-test setup for DOM-level scanner interactions; React integration coverage comes from Playwright.
5. **Subsequent P1/P2 hardening is tracked in `docs/QR_SECURITY_HARDENING_REPORT.md`.** The unused query-string validation endpoint removal, per-account QR rate limiting with 429 tests, minimal scan-result DTO with queue position/token creation time, scan-audit wording clarification, deferred object URL cleanup, defensive payload validation, and expanded edge-case tests are recorded there. Scan-audit retention policy and real camera hardware verification remain operational follow-ups.

## 8. Real-Device Verification Checklist (Still Required)

Perform on at least one desktop browser and one mobile browser/device over HTTPS or localhost:

1. Start camera with permission prompt: confirm video preview, clear UI state and QR decoding.
2. Deny camera permission: confirm actionable alert and working manual fallback.
3. Device with no camera / camera disconnected: confirm “No camera” guidance and manual fallback.
4. Camera already in use by another app: confirm “busy or unavailable” guidance and manual fallback.
5. Device with front and rear cameras: start camera, stop camera, change selected camera before starting; confirm rear camera is preferred where applicable.
6. Decode a real customer QR: confirm camera stops automatically, scan result renders, and a second scan is blocked as duplicate.
7. While scanning, click **Stop camera** and navigate away/unmount the staff scan page: confirm the browser camera indicator turns off and no stream remains active.
8. Navigate away while the camera is still starting, then return: confirm camera state recovers and no stream remains active.
9. Trigger an API scan failure after a successful decode (e.g., duplicate/expired/inactive token): restart camera and confirm it works again.
10. Let a real customer QR expire: confirm the QR hides, regenerate creates a new scannable QR, and malformed expiry responses are never shown as a valid QR.
