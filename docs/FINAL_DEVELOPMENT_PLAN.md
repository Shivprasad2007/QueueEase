# QueueEase — Final Development Plan

**Date:** 24 December 2026
**Branch:** `feature/qr-token-system`
**Scope:** Finish the remaining Final Development Sprint features without rebuilding or discarding the existing application or the uncommitted QR critical-fix/security-hardening work.

---

## 1. Inspection Summary (verified before implementation)

| Area | Status found | Evidence |
|---|---|---|
| Auth, sessions, RBAC, profile/password | Working, previously tested | `server/src/services/auth.service.js`, `session.service.js`, middleware and tests |
| Customer token lifecycle | Working | Service selection, token generation, active-token guard, live position/wait estimate, status/history, cancellation, notifications |
| Staff counter workspace | Working | Assigned counters, FIFO call-next, recall, skip/no-show, call-again, complete, counter availability, overview |
| QR generation and staff scan | Implemented and hardened (uncommitted) | Shared eligibility policy, staff scan DTO without PII, per-account rate limit, removed query-string validate endpoint, client camera/image fallback helpers and tests |
| Admin management | Working | Users/staff/customers, services, counters, staff assignments, queue open/pause/close, token list/detail/cancel, settings |
| Realtime | Working for authenticated users | Default Socket.IO namespace requires JWT; `queue:update` to `authenticated` room, `notification:new` to `user:<id>` |
| Customer feedback | **Missing** | No table, migration, endpoints, validation, UI or tests |
| Public queue display | **Missing** | No public snapshot endpoint, no public realtime channel, no display page |
| PWA assets | **Missing** | No manifest, app icons or service worker; only favicon |
| Analytics depth | Partial | Today summary + 7/30/90-day generated/completed/cancelled series, service breakdown, status mix, peak hours; no weekly/monthly stats, daily visitors, range average wait, staff performance or completion rates |
| Reports | Partial | CSV exports for `tokens`, `services`, `customers`, `staff` only |
| Appointments | Not implemented | Optional in the sprint and not part of the existing five-state token lifecycle/schema |
| Migration safety | Working | Checksum-tracked migrations; `0001`–`0003` are already applied and must not be edited |

### Existing constraints and decisions carried forward

- Single-instance Node/MySQL deployment; process-local QR rate limiting and Socket.IO state. Horizontal scaling needs a shared limiter store and Socket.IO adapter.
- Existing AI/authenticated socket behavior must not be weakened. Public display realtime uses a **separate unauthenticated `/public-display` Socket.IO namespace** carrying only minimal public queue data (labels, counters, counts) with **no customer PII**.
- Signed QR references stay out of URLs and logs; `GET /api/public/qr/validate` remains removed.
- All new tables arrive as a new migration (`0004_token_feedback.sql`); `schema.sql` is updated as the readable reference snapshot.
- Feedback is allowed only once per `COMPLETED` token owned by the requesting customer.
- PWA service worker must never cache `/api/*`, `/socket.io/*`, authenticated responses, or anything carrying credentials. Service worker registration is production-only so development/E2E stays deterministic.
- Appointments are deliberately **not** implemented: booking would require scheduled-slot schema, capacity rules and lifecycle changes that conflict with the FIFO token model and are out of scope for the remaining time. Documented as pending.
- No destructive database resets outside the existing dedicated `queueease_test` harness; no git reset/clean or deletion of existing uncommitted work.

---

## 2. Reuse Points

| Need | Reuse |
|---|---|
| Migrations | `server/src/db/migrations.js` runner + `server/scripts/setup-db.js` / `migrate.js` |
| Token serialization | `TOKEN_SELECT` + `serializeToken` in `queue.service.js` |
| Transactions/locking | `withTransaction`, `ensureTodayQueue`, `lockedTokenForCounter`, `getQueueSnapshot` |
| Notifications | `createNotification` / `deliverNotification` |
| Realtime | `realtime.js` emit helpers + `socket/index.js` |
| Analytics | `analytics.service.js` and `analyticsQuery` |
| CSV | `report.service.js` `toCsv`, `dateWhere`, `reportQuery` |
| Validation/errors | Zod schemas + `AppError`, `conflict`, `notFound`, `forbidden` |
| Client API | `client/src/lib/api.js` (`api`, `getErrorMessage`, `downloadFile`) |
| Client UI | `Card`, `Button`, `Input`, `Textarea`, `Select`, `DataTable`, `Pagination`, `Segmented`, `Modal`, `StatCard`, `Alert`, `EmptyState`, `StatusBadge` |
| Client data fetching | `useLiveData` (Socket-aware refresh) + existing `SocketContext` for authenticated users |
| Routing/nav | `client/src/App.jsx`, `lib/navigation.js`, `PublicLayout`, `DashboardLayout` |
| Reports UI | `AdminReportsPage.jsx` report cards + date presets |

---

## 3. Implementation Phases

### Phase 1 — Customer feedback end-to-end
1. Add migration `server/db/migrations/0004_token_feedback.sql`:
   - `token_feedback`: `feedback_id`, unique `token_id` FK to `tokens`, `customer_id` FK to `users`, `rating TINYINT` with `CHECK (rating BETWEEN 1 AND 5)`, nullable `comment VARCHAR(1000)`, timestamps.
   - Mirror in `server/db/schema.sql`.
2. Extend `TOKEN_SELECT` with a LEFT JOIN to feedback and serialize `feedback` on token objects (null when absent).
3. Add `feedback.service.js`:
   - `submitFeedback(customerId, tokenId, { rating, comment })`: ownership check, `COMPLETED`-only check, trimmed optional comment (empty → null), duplicate guard (`409 FEEDBACK_EXISTS`), transactional insert; clear error codes.
   - `listAdminFeedback(filters)`: paginated review list with rating/service filters + optional search; summary `{total, averageRating, distribution}` DB-driven.
4. Validation: `feedbackCreate` (`rating` int 1–5, optional `comment` max 1000) and `feedbackQuery` (page/limit/rating/serviceId/search).
5. Routes/controllers:
   - `POST /api/customer/tokens/:id/feedback` (CUSTOMER).
   - `GET /api/admin/feedback` (ADMIN).
6. Client:
   - Token detail modal (customer) shows accessible 1–5 star rating form + optional comment for `COMPLETED` tokens without feedback; shows submitted rating/comment once present; handles 409 gracefully.
   - History page indicates feedback status/rating so completed tokens can be rated from the details modal.
   - Admin feedback monitoring page `/app/admin/feedback` with rating distribution, average, filter controls, table, navigation entry.
   - Admin token detail displays customer feedback when present.
7. Update test reset helper to truncate `token_feedback`.

### Phase 2 — Public queue display + isolated realtime namespace
1. Add `getPublicQueueDisplay()` in a dedicated service (or queue service):
   - Active services only, today's queue status, waiting/called/completed counts, serving tokens with counter names, next waiting labels (capped), active counters with current token label.
   - **No** customer names, emails, phones, token IDs or notes. `Cache-Control: no-store`.
2. Public routes/controllers:
   - `GET /api/public/queue-display` (unauthenticated, no-store).
3. Socket.IO:
   - Create unauthenticated namespace `/public-display` inside `createSocketServer` (default namespace JWT middleware unchanged).
   - On connection emit initial `queue:snapshot` snapshot; broadcast `queue:update` on the public namespace whenever `broadcastQueue` runs (same token/queue/counter events).
   - `realtime.js` gains `emitPublicQueueUpdate`.
4. Client:
   - `/queue-display` page with responsive kiosk layout: overall header/live indicator/last updated, service lanes with now-serving cards, next waiting tokens, counters/status; connects to `/public-display` namespace, refreshes snapshot on events, falls back to periodic polling when disconnected.
   - Link from public layout and admin navigation ("Display board").
5. Tests for API snapshot shape/PII absence, unauthenticated namespace behavior, live update on token action, and no auth regression on default namespace.

### Phase 3 — PWA (safe caching only)
1. `client/public/manifest.webmanifest` with app metadata, standalone display, theme/background colors and 192/512 PNG icons (plus maskable purpose and apple touch icon).
2. Generate valid PNG icons (`192x192`, `512x512`, `180x180`) from a small Node icon generator using built-in `zlib` (no new runtime dependency); keep `favicon.svg`.
3. `client/public/sw.js`:
   - Versioned cache for public static assets only.
   - Bypass `/api`, `/socket.io`, non-GET, cross-origin, any request with `Authorization` header, and responses that are not basic/OK.
   - Network-first navigation with safe offline fallback to cached public shell; never cache API/JSON.
4. `index.html`: manifest link, apple touch icon, apple-mobile-web-app meta, theme color.
5. `main.jsx`: register `/sw.js` only in production builds; no registration in dev/test.
6. Tests: client Vitest checks manifest/icons/sw file presence and that SW source does not cache API/socket/authenticated requests; E2E checks manifest/icon/sw reachability and link presence.

### Phase 4 — Analytics and reports enrichment
1. Extend `analytics.service.js` while preserving existing fields:
   - `periodStats`: daily (today), weekly (current week), monthly (current month) with generated/completed/cancelled/skipped, avg wait, avg service, unique customers.
   - Range totals (`rangeSummary`) including avg wait, avg service, completion/cancellation rates, unique customers, daily average visitors, feedback average/count.
   - Daily series adds `visitors`, `waiting`, `called`, `avgWaitMinutes`.
   - `serviceBreakdown` adds `avgWaitMinutes`, `uniqueCustomers`, `completionRate`.
   - `staffPerformance`: per staff member tokens called, completed, skipped, avg service minutes, completion rate (DB-driven, date filtered by range).
   - `feedback` summary: count, average rating, rating distribution.
   - Peak hours preserved; add busiest hour info if cheap.
2. Extend `report.service.js`:
   - New types: `feedback` (date-filtered), `staff-performance` (date-filtered), `daily-summary` (date-filtered). Keep existing four exports and headers unchanged.
3. Schema `reportQuery` enum extended.
4. `AdminAnalyticsPage`: keep existing cards/charts; add period comparison cards (Today/Week/Month), daily visitors chart, staff performance table, service table columns (wait/completion), feedback summary.
5. `AdminReportsPage`: add report cards for feedback, staff performance, daily summary; downloads use existing helpers.
6. Tests for new analytics fields, ranges, staff performance, new CSV headers/date filters, and invalid params.

### Phase 5 — UX / responsive / lifecycle review
- Review new pages for mobile breakpoints, keyboard-accessible controls, ARIA labels, empty/loading/error states.
- Confirm existing notifications still cover generated/called/recalled/skipped/completed/called-again/cancelled/queue status; no duplicate notifications added.
- Keep appointments deferred and documented.
- Update documentation deliverables after final verification only with executed results.

---

## 4. Test Plan

| Layer | Commands / suites | Coverage |
|---|---|---|
| Backend integration | `$env:NODE_ENV='test'; npm test -w server` | Existing suites + new feedback/public display/analytics/report tests; uses dedicated test DB |
| Client unit | `npm test -w client` | Existing helper tests + PWA asset/safety tests |
| Lint | `npm run lint` | Whole repo |
| Build | `npm run build -w client` | Production bundle |
| E2E targeted | `npx playwright test e2e/final-features.test.js e2e/qr-workflow.test.js` | Feedback UI + admin review, public display live update, PWA assets, analytics/reports UI, QR regressions |
| E2E full | `npx playwright test` (attempt; report actual outcome honestly) | Entire user journeys |
| Dependencies | `npm audit --omit=dev` | Runtime dependency vulnerabilities |
| Manual/static | Review `/api/public/queue-display` payload, SW source and production build assets | No PII leak, no sensitive caching |

E2E harness safety (`e2e/global-setup.js`) was re-read: it resolves only a dedicated test DB and refuses dev/unknown names before running `setup-db --reset`. Backend tests use `NODE_ENV=test` and require a test-named DB.

---

## 5. Deliverables

- `docs/FINAL_DEVELOPMENT_PLAN.md` (this file)
- Implementation + tests for feedback, public display, PWA, analytics/reports
- `docs/FINAL_DEVELOPMENT_REPORT.md`
- `docs/FINAL_TEST_REPORT.md`
- `docs/FEATURES_IMPLEMENTED.md`
- `docs/KNOWN_LIMITATIONS.md`
- Updated `README.md`

## 6. Explicitly Pending / Unverified

- Appointment booking: deferred (not compatible with the existing token lifecycle without a larger redesign).
- Real camera scanning on physical hardware and Docker runtime: previously unverified; remain documented unless validated in this sprint.
- Horizontal scaling: requires shared QR rate-limit store and Socket.IO adapter.
- External notification channels (email/SMS/push): still in-app + Socket.IO only.
- Full E2E suite runtime/outcome: report only after an actual run.
