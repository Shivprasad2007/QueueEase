# ADMIN_REVIEW.md

## Test run
- Command: `npm test` (server workspace)
- Result: 6 test files, 44 tests, all passing (latest run).
- Admin-specific suite: `test/admin.test.js` — 10 tests, all passing.

## 1. Source code inspection

### Backend

| File | Purpose |
|------|---------|
| `server/src/routes/admin.routes.js` | 24+ endpoints, all behind `authRequired` + `requireRole('ADMIN')` |
| `server/src/controllers/admin.controller.js` | 24 handlers: overview, users (CRUD), services (CRUD), counters (CRUD + staff assignment), queues, tokens, analytics, reports, settings |
| `server/src/services/admin.service.js` | User/service/counter/queue/token management with transactions |
| `server/src/services/analytics.service.js` | Dashboard analytics: summary, series, status distribution |
| `server/src/services/report.service.js` | CSV report generation for all datasets |
| `server/src/services/setting.service.js` | Runtime settings read/update with audit |

### Frontend

| File | Purpose |
|------|---------|
| `client/src/pages/admin/AdminDashboardPage.jsx` | Dashboard: stat cards, analytics charts (area + pie), queue board, recent tokens |
| `client/src/pages/admin/AdminUsersPage.jsx` | User management: create/search/update/deactivate/delete staff and customers |
| `client/src/pages/admin/AdminServicesPage.jsx` | Service CRUD with validation |
| `client/src/pages/admin/AdminCountersPage.jsx` | Counter CRUD, staff assignment, open/close toggle |
| `client/src/pages/admin/AdminQueuesPage.jsx` | Queue status control (open/pause/close) per service |
| `client/src/pages/admin/AdminTokensPage.jsx` | Token search/filter/cancel with detail modal |
| `client/src/pages/admin/AdminAnalyticsPage.jsx` | Analytics dashboard with date range selector |
| `client/src/pages/admin/AdminReportsPage.jsx` | CSV report export for all datasets |
| `client/src/pages/admin/AdminSettingsPage.jsx` | Runtime settings editor (system name, support email, etc.) |

### Route protection
- Frontend: `RequireAuth` + `RoleGate roles={['ADMIN']}` in `App.jsx`
- Backend: `router.use(authRequired, requireRole('ADMIN'))` in `admin.routes.js`

## 2. UML diagram comparison

| UML requirement | Status | Notes |
|----------------|--------|-------|
| Admin actor (manages users, services, counters, queues) | ✅ Implemented | Full CRUD for users, services, counters |
| Admin dashboard / analytics | ✅ Implemented | Summary stats, charts, queue board, recent tokens |
| User management (create staff/customers, search, update, deactivate, delete) | ✅ Implemented | With protection for accounts with token history |
| Service management (create, update, delete, validate) | ✅ Implemented | Service name, description, prefix, estimated time |
| Counter management (create, update, delete, assign staff) | ✅ Implemented | Counter name, service, active/available, staff assignment |
| Queue control (open, pause, close per service) | ✅ Implemented | `setQueueStatus` with transaction |
| Token oversight (list, filter, inspect, cancel) | ✅ Implemented | Paginated with status/service/date filters |
| System settings (read, update) | ✅ Implemented | Runtime-configurable settings with audit |
| Analytics (dashboard, range-based) | ✅ Implemented | 7/30/90-day ranges, status distribution, series |
| CSV reports (all datasets) | ✅ Implemented | Export with date range filter |
| Admin call-next | ⚠️ Not implemented | Intentional least-privilege refinement (D-5): calling next token is a staff counter operation; admin controls queue status and token oversight but does not call next |

## 3. Frontend-backend integration

All admin pages connect to real backend APIs:

| Frontend call | Backend endpoint | Verified |
|---------------|-----------------|----------|
| `api.get('/admin/overview')` | `GET /api/admin/overview` | ✅ Tested |
| `api.get('/admin/users')` | `GET /api/admin/users` | ✅ Tested |
| `api.post('/admin/users')` | `POST /api/admin/users` | ✅ Tested |
| `api.patch('/admin/users/:id')` | `PATCH /api/admin/users/:id` | ✅ Tested |
| `api.delete('/admin/users/:id')` | `DELETE /api/admin/users/:id` | ✅ Tested |
| `api.get('/admin/services')` | `GET /api/admin/services` | ✅ Tested |
| `api.post('/admin/services')` | `POST /api/admin/services` | ✅ Tested |
| `api.patch('/admin/services/:id')` | `PATCH /api/admin/services/:id` | ✅ Tested |
| `api.delete('/admin/services/:id')` | `DELETE /api/admin/services/:id` | ✅ Tested |
| `api.get('/admin/counters')` | `GET /api/admin/counters` | ✅ Tested |
| `api.post('/admin/counters')` | `POST /api/admin/counters` | ✅ Tested |
| `api.patch('/admin/counters/:id')` | `PATCH /api/admin/counters/:id` | ✅ Tested |
| `api.delete('/admin/counters/:id')` | `DELETE /api/admin/counters/:id` | ✅ Tested |
| `api.put('/admin/counters/:id/staff')` | `PUT /api/admin/counters/:id/staff` | ✅ Tested |
| `api.get('/admin/queues')` | `GET /api/admin/queues` | ✅ Tested |
| `api.patch('/admin/services/:id/queue-status')` | `PATCH /api/admin/services/:id/queue-status` | ✅ Tested |
| `api.get('/admin/tokens')` | `GET /api/admin/tokens` | ✅ Tested |
| `api.get('/admin/tokens/:id')` | `GET /api/admin/tokens/:id` | ✅ Tested |
| `api.post('/admin/tokens/:id/cancel')` | `POST /api/admin/tokens/:id/cancel` | ✅ Tested |
| `api.get('/admin/analytics')` | `GET /api/admin/analytics` | ✅ Tested |
| `api.get('/admin/reports/export')` | `GET /api/admin/reports/export` | ✅ Tested |
| `api.get('/admin/settings')` | `GET /api/admin/settings` | ✅ Tested |
| `api.put('/admin/settings')` | `PUT /api/admin/settings` | ✅ Tested |

## 4. MySQL database operations

- User CRUD: `INSERT`, `UPDATE`, `DELETE` with FK checks (cannot delete users with token history)
- Service CRUD: `INSERT`, `UPDATE`, `DELETE` with queue-status guards
- Counter CRUD: `INSERT`, `UPDATE`, `DELETE` with staff assignment via `counter_staff` junction table
- Queue status: `UPDATE queues SET status = ?` with transaction
- Token cancellation: `UPDATE tokens SET status = 'CANCELLED'` with `token_history` audit row
- Settings: `UPDATE system_settings` with audit trail
- Analytics: aggregate queries on `tokens`, `queues`, `token_history` tables
- Reports: CSV generation from database queries with date range filtering

## 5. Test coverage

`test/admin.test.js` — 10 tests:

1. Returns dashboard snapshot and queue board — overview with analytics, queues, recent tokens
2. Creates, searches, updates, deactivates and deletes staff accounts — user CRUD
3. Creates customers but protects accounts that own token history — FK protection
4. Creates, validates, updates and deletes services — service CRUD with validation
5. Manages counters, staff assignments and references — counter CRUD + staff assignment
6. Pauses, closes and reopens a service queue — queue status transitions
7. Lists, filters, inspects and cancels tokens — token management with filters
8. Reads and updates validated system settings — settings CRUD
9. Serves analytics across supported ranges — 7/30/90-day analytics
10. Exports CSV reports for every dataset — CSV generation for all report types

## 6. Bugs / warnings / untested

- No critical bugs found.
- Warnings: 14 pre-existing ESLint warnings (unused vars/hook deps) — not admin-specific.
- Untested: browser E2E for admin workflows, CSV cell-level reconciliation, concurrent admin operations.
- Admin call-next intentionally not implemented (least-privilege refinement per D-5).

## 7. Completed vs missing

### Completed
- Admin authentication and RBAC
- Dashboard with analytics charts and queue board
- User management (staff + customer CRUD, search, deactivate, delete with FK protection)
- Service management (CRUD with validation)
- Counter management (CRUD, staff assignment, open/close)
- Queue control (open/pause/close per service)
- Token oversight (list, filter, inspect, cancel)
- System settings (read/update with validation)
- Analytics (summary, series, status distribution, date ranges)
- CSV reports (all datasets with date range filter)
- Real-time updates via Socket.IO

### Missing / not in UML scope
- No native mobile app (responsive web only — per D-7)
- No external notifications (in-app only — per D-6)
- No payments, appointments, multi-tenant (out of scope — per D-10)
- No admin call-next (least-privilege refinement — per D-5)

## Status: ✅ Verified — all 10 admin tests pass, backend and frontend integration confirmed.
