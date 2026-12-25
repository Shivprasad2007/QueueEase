# QueueEase — Features Implemented

**Branch:** `feature/qr-token-system`
**Date:** 24 December 2026
**Scope:** Full feature inventory after the Final Development Sprint, including the previously completed QR token system and this sprint's feedback, public display, PWA and analytics/report enrichment.

---

## 1. Final Sprint Additions

### 1.1 Customer Feedback (one per completed token)

| Layer | Implementation |
|---|---|
| Database | Migration `server/db/migrations/0004_token_feedback.sql` creates `token_feedback` with a unique `token_id`, `customer_id`, `rating` (`CHECK 1..5`), nullable `comment VARCHAR(1000)`, timestamps and foreign keys. Mirrored in `server/db/schema.sql`. |
| Service | `server/src/services/feedback.service.js`: transactional submission with ownership (`403`), completed-only (`409 TOKEN_NOT_COMPLETED`) and duplicate (`409 FEEDBACK_EXISTS`) checks; whitespace-only comments stored as `NULL`; admin listing with `summary {total, averageRating, distribution}` and pagination. |
| Token serialization | `TOKEN_SELECT` / `serializeToken` in `queue.service.js` left-join feedback and expose `feedback: { id, rating, comment, createdAt } | null` on customer and admin token detail/history objects. |
| API | `POST /api/customer/tokens/:id/feedback` (CUSTOMER, ownership required); `GET /api/admin/feedback` (ADMIN) with `page`, `limit`, `rating`, `serviceId`, `search` filters. |
| Validation | Zod `feedbackCreate` (`rating` integer 1–5, optional comment max 1000) and `feedbackQuery`; invalid payloads return `400 VALIDATION_ERROR`. |
| Customer UI | `TokenFeedback.jsx` accessible 1–5 star selector with `aria-pressed` state, optional comment, inline errors and toast feedback. Integrated in `TokenDetailModal` (writable after `COMPLETED` until submitted, read-only afterwards) and reflected in the customer history table. |
| Admin UI | `/app/admin/feedback` (`AdminFeedbackPage.jsx`) with summary cards, rating distribution bars, search/rating/service filters and paginated table. Admin token detail shows submitted feedback read-only. |
| Notifications | No new notification types were added; existing lifecycle notifications remain unchanged with no duplicates. |

### 1.2 Public Queue Display Board

| Layer | Implementation |
|---|---|
| Service | `server/src/services/public-display.service.js` builds a snapshot of active services, today's queue states/counts, currently serving token labels with counter names, next waiting tokens (capped at 8 per service with position) and active counters. The payload contains **no** customer names, emails, phones, token IDs, internal notes or feedback. |
| API | `GET /api/public/queue-display` — unauthenticated, returns `Cache-Control: no-store`. |
| Realtime | `server/src/socket/index.js` adds a separate anonymous `/public-display` Socket.IO namespace emitting `queue:snapshot` on connect; `realtime.js` `emitPublicQueueUpdate()` broadcasts `queue:update` with a fresh snapshot on every queue change through `broadcastQueue` (best-effort; failures do not break authenticated flows). `queue:unavailable` reports display errors. The default authenticated namespace and its JWT handshake are unchanged. |
| UI | `/queue-display` (`QueueDisplayPage.jsx`) responsive dark kiosk board with totals, per-service lanes, now-serving cards, next-up tokens, counters, live/reconnecting status, manual refresh and fallback polling every 15 seconds while disconnected. Linked from public layout and admin navigation ("Display board"). |
| Verified | `server/test/final-features.test.js` and `server/test/socket.test.js` assert anonymous polling, snapshot content, live cancellation update and absence of customer PII; E2E verifies live update, mobile overflow and anonymous loading. |

### 1.3 PWA Assets and Safe Service Worker

| Item | Implementation |
|---|---|
| Manifest | `client/public/manifest.webmanifest` with app name, `short_name`, standalone display, theme/background colors and 192/512/maskable/512/favicon icons. |
| Icons | Generated real PNG icons via `client/scripts/generate-pwa-icons.mjs` using Node built-ins only: `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`. |
| HTML | `client/index.html` links the manifest, apple touch icon and theme color; existing favicon kept. |
| Service worker | `client/public/sw.js` precaches only the public shell, manifest and icons; handles hashed `/assets/` cache-first; bypasses non-GET, cross-origin, `/api`, `/socket.io`, requests with `Authorization`, credentialed non-shell requests and unsafe/JSON/`no-store` responses. Navigation is network-first with cached public shell fallback. |
| Registration | `client/src/main.jsx` registers `/sw.js` only when `import.meta.env.PROD`; development and test builds never register the worker. |
| Verified | Client Vitest (`pwa.test.js`) loads the worker source in a VM and proves bypass/caching behavior; E2E fetches manifest/icons/sw and checks HTML links. |

### 1.4 Enriched Analytics and Reports

| Area | Added while preserving existing fields and CSV columns |
|---|---|
| Analytics API | `GET /api/admin/analytics` retains `summary`, `series`, `statusDistribution`, `peakHours`, `serviceBreakdown`; adds `rangeSummary` (totals, averages, unique customers, daily average visitors, completion/cancellation rates), `periodStats` (`daily`/`weekly`/`monthly`), per-day `visitors`/`waiting`/`called`/`avgWaitMinutes`, service `avgWaitMinutes`/`uniqueCustomers`/`completionRate`, `staffPerformance`, `feedback` summary and `busiestHour`. |
| Reports API | `GET /api/admin/reports/export` keeps existing `tokens`, `services`, `customers`, `staff` exports and adds `feedback` (`queueease-feedback.csv`), `staff-performance` (`queueease-staff-performance.csv`) and `daily-summary` (`queueease-daily-summary.csv`). All support existing `from`/`to` date filters. |
| Admin analytics UI | `AdminAnalyticsPage.jsx` shows existing charts plus range/period summary cards (Today/Week/Month), daily visitors & average wait chart, feedback summary card, busiest-hour text, staff performance table and additional service table columns. |
| Admin reports UI | `AdminReportsPage.jsx` adds report cards/previews/download buttons for feedback, staff performance and daily summary alongside the existing four reports. |
| Verified | Backend tests assert new fields, period/staff/feedback math, CSV headers/date filtering and validation errors; E2E checks the visible analytics/report sections and downloads the daily summary CSV. |

---

## 2. Existing Features Preserved

### 2.1 Authentication, Sessions and Roles

- Registration/login for customers; seeded demo staff/admin accounts.
- bcrypt password hashing, short-lived JWT access tokens (memory-only on the client), rotating `HttpOnly` refresh cookie with reuse detection, logout/revocation and device sessions.
- Role-based routing/middleware for CUSTOMER, STAFF and ADMIN; Zod validation on inputs; rate limiting on credentials.
- Profile and password update, session management, admin user/staff/customer management.

### 2.2 Customer Token Lifecycle

- Browse active services and generate a digital token; active-token guard prevents duplicate active tokens per service queue.
- Live position, estimated wait, queue status, history filters, cancellation of `WAITING` tokens and in-app notifications for called/approaching/cancelled/expired events.
- Token detail includes QR generation/download, current status and (new) post-completion feedback.

### 2.3 Staff Counter Workflow

- Assigned counters, open/close availability, waiting list, call next (FIFO), recall, skip no-show, call skipped token again, complete service and live statistics.
- Transactional row-locked transitions with backend validation and clear conflict messages.
- Camera QR scanning (with image fallback), manual QR reference entry and duplicate-scan protection; staff scan DTO exposes only the minimum token information and no customer PII.

### 2.4 QR Token System (Previously Completed, Preserved)

- Signed short-lived QR references (canonical payload, max TTL `86400s`) generated per eligible token and rendered/downloadable in the client.
- Shared `evaluateQrEligibility()` policy used by generation and scanning; paused/closed queues, inactive services and stale tokens handled consistently.
- Staff-only scan endpoint `POST /api/staff/qr/scan` with assignment validation, audit records in `token_scans` and duplicate prevention; `GET /api/public/qr/validate` remains removed and QR references are never placed in URLs.
- Camera error mapping, track cleanup, expiry handling and manual reference fallback as documented in `docs/QR_CRITICAL_FIX_REPORT.md` and `docs/QR_SECURITY_HARDENING_REPORT.md`.

### 2.5 Admin Operations

- Dashboard with real DB totals, live queue control (open/pause/close), service/counter/staff assignment management.
- Token search/filter/detail/cancel, runtime settings, analytics and CSV reports.
- New feedback monitoring page and display board link.

### 2.6 Realtime and Notifications

- Authenticated default Socket.IO namespace requires a valid JWT and emits `queue:update` / notification events to authorized users.
- Isolated anonymous `/public-display` namespace emits minimal public snapshots only.
- In-app notifications persisted and delivered over authenticated sockets; client `useLiveData` refreshes on socket events with polling fallback.

### 2.7 Responsive UI, Quality and Deployment

- Responsive React/Tailwind UI for public, customer, staff and admin roles, including the new public display board and admin pages.
- Versioned migrations (`0001`–`0004`) with checksum tracking; `schema.sql` reference snapshot updated; dedicated `queueease_test` test database guard.
- Docker Compose, deployment guide and CI workflow present from earlier work.

---

## 3. Endpoint Summary (Added in Final Sprint)

| Method | Path | Role | Notes |
|---|---|---|---|
| `POST` | `/api/customer/tokens/:id/feedback` | CUSTOMER | One feedback per owned `COMPLETED` token |
| `GET` | `/api/admin/feedback` | ADMIN | Paginated list with summary and filters |
| `GET` | `/api/public/queue-display` | Anonymous | Minimal public snapshot, `Cache-Control: no-store` |

Existing QR and core endpoints are unchanged except for additive serialization fields and validation/schema extensions noted above.
