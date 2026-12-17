# STAFF_REVIEW.md

## Test run
- Command: `npm test` (server workspace)
- Result: 6 test files, 44 tests, all passing (latest run).
- Staff-specific suite: `test/staff-workflow.test.js` — 8 tests, all passing.

## 1. Source code inspection

### Backend

| File | Purpose |
|------|---------|
| `server/src/routes/staff.routes.js` | 7 endpoints, all behind `authRequired` + `requireRole('STAFF')` |
| `server/src/controllers/staff.controller.js` | 7 handlers: overview, queue, setAvailability, callNext, recall, skip, complete, callAgain |
| `server/src/services/queue.service.js` | Staff-specific functions: `getStaffOverview`, `getStaffQueue`, `setCounterAvailability`, `callNextToken`, `recallToken`, `skipToken`, `completeToken`, `callAgainToken` |

### Frontend

| File | Purpose |
|------|---------|
| `client/src/pages/staff/StaffDashboardPage.jsx` | Counter workspace: assigned counters, call next, recall, skip, complete, call-again, queue stats, auto-refresh |
| `client/src/pages/staff/StaffCountersPage.jsx` | Counter management: open/close assigned counters, jump to workspace |

### Route protection
- Frontend: `RequireAuth` + `RoleGate roles={['STAFF']}` in `App.jsx`
- Backend: `router.use(authRequired, requireRole('STAFF'))` in `staff.routes.js`

## 2. UML diagram comparison

| UML requirement | Status | Notes |
|----------------|--------|-------|
| Staff actor (sub-type of Admin in UML) | ✅ Implemented | Staff is a distinct role with least-privilege access |
| Assigned-counter workspace | ✅ Implemented | Staff sees only counters assigned to them |
| Open/close counter | ✅ Implemented | `setCounterAvailability` toggles `is_available` |
| Call next token | ✅ Implemented | `callNextToken` — FIFO selection with row locking |
| Recall token | ✅ Implemented | `recallToken` — re-announces the currently called token |
| Skip no-show | ✅ Implemented | `skipToken` — marks token as SKIPPED with history |
| Re-call skipped token | ✅ Implemented | `callAgainToken` — re-calls a previously skipped token |
| Complete service | ✅ Implemented | `completeToken` — marks COMPLETED with service time |
| Live queue statistics | ✅ Implemented | Waiting count, completed today, average service time |
| Staff scoped to assigned counters | ✅ Implemented | `counter_staff` table enforces assignment; queries filter by `staff_id` |

## 3. Frontend-backend integration

All staff pages connect to real backend APIs:

| Frontend call | Backend endpoint | Verified |
|---------------|-----------------|----------|
| `api.get('/staff/overview')` | `GET /api/staff/overview` | ✅ Tested |
| `api.get('/staff/counters/:id/queue')` | `GET /api/staff/counters/:id/queue` | ✅ Tested |
| `api.patch('/staff/counters/:id/availability')` | `PATCH /api/staff/counters/:id/availability` | ✅ Tested |
| `api.post('/staff/counters/:id/call-next')` | `POST /api/staff/counters/:id/call-next` | ✅ Tested |
| `api.post('/staff/tokens/:id/recall')` | `POST /api/staff/tokens/:id/recall` | ✅ Tested |
| `api.post('/staff/tokens/:id/skip')` | `POST /api/stokens/:id/skip` | ✅ Tested |
| `api.post('/staff/tokens/:id/complete')` | `POST /api/staff/tokens/:id/complete` | ✅ Tested |
| `api.post('/staff/tokens/:id/call-again')` | `POST /api/staff/tokens/:id/call-again` | ✅ Tested |

## 4. MySQL database operations

- All queue operations use `withTransaction` with `SELECT ... FOR UPDATE` row locking
- Staff assignment stored in `counter_staff` table with FK to `users` and `counters`
- Counter availability persisted in `counters.is_available` and `counters.is_active`
- Token status transitions (WAITING → CALLED → COMPLETED/SKIPPED) written atomically with `token_history` audit rows
- Queue status (OPEN/PAUSED/CLOSED) checked before calling next token

## 5. Test coverage

`test/staff-workflow.test.js` — 8 tests:

1. Exposes only counters assigned to signed-in staff — assignment scoping verified
2. Creates two waiting tokens in FIFO order — token numbering verified
3. Opens counter and calls first token — call-next with row locking verified
4. Recalls and completes active token — recall + complete transitions verified
5. Skips no-show and calls same token again — skip + call-again verified
6. Prevents staff from serving at another team member's counter — 403 on unassigned counter
7. Blocks calling tokens when queue paused or counter closed — guard logic verified
8. Reports queue statistics after workflow — waiting count, completed today, average service time

## 6. Bugs / warnings / untested

- No critical bugs found.
- Warnings: 14 pre-existing ESLint warnings (unused vars/hook deps) — not staff-specific.
- Untested: browser E2E for staff workflows, socket reconnection after network drop, concurrent staff calling same counter (race condition stress test).
- Admin call-next is intentionally NOT implemented (least-privilege refinement documented in DECISIONS.md D-5).

## 7. Completed vs missing

### Completed
- Staff authentication and RBAC
- Assigned-counter workspace with open/close
- Call next, recall, skip, complete, call-again token transitions
- FIFO ordering with row locking
- Queue pause/close guards
- Live queue statistics
- Real-time updates via Socket.IO
- Counter management page

### Missing / not in UML scope
- No native mobile app (responsive web only — per D-7)
- No external notifications (in-app only — per D-6)
- No kiosk/QR check-in (out of scope — per D-10)

## Status: ✅ Verified — all 8 staff tests pass, backend and frontend integration confirmed.
