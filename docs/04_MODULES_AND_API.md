# QueueEase — Modules and API Reference

**Base URL (development):** `http://localhost:4000`  
**Via Vite proxy:** `http://localhost:5173/api`

---

## 1. Backend modules

| Module | Files | Responsibilities |
|--------|-------|------------------|
| Configuration | `config/env.js`, `config/db.js` | Zod-validated environment, MySQL pool, transaction helper |
| HTTP utilities | `utils/http.js`, `utils/errors.js` | Async wrapper, pagination, `AppError` factories |
| Validation | `validation/schemas.js` | Zod schemas for every body/params/query, `validate()` middleware |
| Authentication | `middleware/auth.js`, `services/auth.service.js`, `controllers/auth.controller.js` | Register, login, JWT, profile, password, role guards |
| Public catalogue | `routes/public.routes.js`, `controllers/public.controller.js` | Health, public settings, active services with live counts |
| Customer | `routes/customer.routes.js`, `controllers/customer.controller.js` | Overview, services, token generation/cancel/history, notifications |
| Staff | `routes/staff.routes.js`, `controllers/staff.controller.js` | Assigned counters, availability, call/recall/skip/complete/re-call |
| Admin | `routes/admin.routes.js`, `controllers/admin.controller.js` | Users, services, counters, queues, tokens, settings |
| Queue domain | `services/queue.service.js` | State machine, FIFO ordering, snapshots, broadcasts, history |
| Admin domain | `services/admin.service.js` | CRUD rules, assignment, filtering, serializers |
| Notifications | `services/notification.service.js` | Persist, list, mark read, realtime delivery |
| Analytics | `services/analytics.service.js` | Today summary, trend series, service breakdown, statuses, peak hours |
| Reports | `services/report.service.js` | CSV generation for tokens/services/customers/staff |
| Settings | `services/setting.service.js` | Validation, public/private reads, updates |
| Realtime | `socket/index.js`, `realtime.js` | JWT handshake, rooms, queue/notification emitters |
| Application | `app.js`, `server.js` | Middleware stack, routers, static production serving, graceful shutdown |

---

## 2. Response envelope

Success:

```json
{ "success": true, "message": "Token generated.", "data": { } }
```

Failure:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please check the submitted information.",
    "details": { "issues": [{ "field": "email", "message": "Enter a valid email address." }] }
  }
}
```

Private endpoints require:

```http
Authorization: Bearer <jwt>
```

---

## 3. Public endpoints

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/api/health` | — | API + database health |
| GET | `/api/public/config` | — | Public settings (`system_name`, `support_email`, `queue_refresh_seconds`, `allow_customer_cancel`) |
| GET | `/api/public/services` | — | Active services with queue waiting count, open counters, estimated wait |
| GET | `/` | — | API identity/version metadata |

**`GET /api/public/services` item (abridged):**

```json
{
  "id": 1,
  "name": "General Inquiry",
  "description": "Information desk …",
  "prefix": "GEN",
  "avgServiceMinutes": 5,
  "openCounters": 1,
  "queue": {
    "id": 12,
    "status": "OPEN",
    "waitingCount": 3,
    "calledCount": 1,
    "estimatedWaitMinutes": 10
  }
}
```

---

## 4. Authentication endpoints

| Method | Path | Auth | Body | Purpose |
|--------|------|------|------|---------|
| POST | `/api/auth/register` | — | `name, email, phone, password` | Create customer + session |
| POST | `/api/auth/login` | — | `email, password` | Authenticate any role |
| GET | `/api/auth/me` | Bearer | — | Current user |
| PATCH | `/api/auth/profile` | Bearer | any of `name, email, phone` | Update own profile |
| PATCH | `/api/auth/password` | Bearer | `currentPassword, newPassword` | Rotate own password |

Login/register are limited to **30 failed attempts per 15 minutes** per client. Successful logins do not count.

**Login response `data`:**

```json
{
  "token": "<jwt>",
  "user": {
    "id": 4,
    "name": "Demo Customer",
    "email": "demo@queueease.local",
    "phone": "+91 90000 00004",
    "role": "CUSTOMER",
    "isActive": true,
    "createdAt": "2026-11-30T…",
    "updatedAt": "2026-11-30T…"
  }
}
```

Passwords and password hashes are never returned.

---

## 5. Customer endpoints (`CUSTOMER`)

| Method | Path | Body / query | Purpose |
|--------|------|--------------|---------|
| GET | `/api/customer/overview` | — | Active tokens, today's counts, unread notifications |
| GET | `/api/customer/services` | — | Service catalogue with live queue data |
| POST | `/api/customer/tokens` | `{ serviceId }` | Generate a token (one active per service queue) |
| GET | `/api/customer/tokens` | `status?, page?, limit?` | Paginated own token history |
| GET | `/api/customer/tokens/:id` | — | `{ token, history }` for one owned token |
| POST | `/api/customer/tokens/:id/cancel` | — | Cancel a WAITING token (respects admin setting) |
| GET | `/api/customer/notifications` | `page?, limit?` | Paginated inbox + `unreadCount` |
| PATCH | `/api/customer/notifications/:id/read` | — | Mark one notification read |
| POST | `/api/customer/notifications/read-all` | — | Mark all read |

**Token generation rules**

- Service must exist and be active.
- Today’s queue must exist (created on demand) and be `OPEN`.
- Customer must not already hold a `WAITING`/`CALLED` token in that queue.
- Number = `MAX(token_number)+1` inside a locked transaction; label = `PREFIX-NNN`.
- History, notification, and token are committed together, then broadcasts fire.

**Token response (abridged, includes live fields):**

```json
{
  "token": {
    "id": 41,
    "queueId": 12,
    "tokenNumber": 7,
    "label": "GEN-007",
    "status": "WAITING",
    "position": 2,
    "estimatedWaitMinutes": 5,
    "queue": { "id": 12, "date": "2026-11-30", "status": "OPEN" },
    "service": { "id": 1, "name": "General Inquiry", "prefix": "GEN" },
    "customer": { "id": 4, "name": "Demo Customer" },
    "counter": null
  },
  "queueState": {
    "status": "OPEN",
    "waitingCount": 3,
    "completedToday": 5,
    "servingTokens": [],
    "averageHandlingMinutes": 5
  }
}
```

---

## 6. Staff endpoints (`STAFF`)

| Method | Path | Body | Purpose |
|--------|------|------|---------|
| GET | `/api/staff/overview` | — | Only counters assigned to the signed-in staff member + today totals |
| GET | `/api/staff/counters/:id/queue` | — | Counter workspace: current token, waiting list, skipped, recent completed, stats |
| PATCH | `/api/staff/counters/:id/availability` | `{ isAvailable: boolean }` | Open/close the counter |
| POST | `/api/staff/counters/:id/call-next` | — | Call the next WAITING token (FIFO) at this counter |
| POST | `/api/staff/tokens/:id/recall` | `{ counterId }` | Re-announce the current CALLED token (audit + notification only) |
| POST | `/api/staff/tokens/:id/skip` | `{ counterId }` | Mark a CALLED token as a no-show (`SKIPPED`) |
| POST | `/api/staff/tokens/:id/complete` | `{ counterId }` | Complete a CALLED token |
| POST | `/api/staff/tokens/:id/call-again` | `{ counterId }` | Recall a SKIPPED token (`SKIPPED → CALLED`) |

**Operation guards**

- Counter must be assigned to the staff member.
- Queue must exist and be `OPEN`.
- Counter must be active and available for `call-next`.
- A second `call-next` is rejected with `409 CURRENT_TOKEN_ACTIVE` while a token is `CALLED` at that counter.
- `recall`, `skip`, `complete`, `call-again` require the token to belong to the same queue/counter service.
- Invalid state transitions return `409 INVALID_TRANSITION`.

---

## 7. Admin endpoints (`ADMIN`)

### 7.1 Dashboard, queues, tokens

| Method | Path | Query / body | Purpose |
|--------|------|--------------|---------|
| GET | `/api/admin/overview` | — | Summary, 7-day series, status distribution, queues, recent tokens |
| GET | `/api/admin/queues` | — | Per-service queue board |
| PATCH | `/api/admin/services/:id/queue-status` | `{ status: OPEN\|PAUSED\|CLOSED }` | Ensure today’s queue and change status |
| GET | `/api/admin/tokens` | `status?, serviceId?, date?, search?, page?, limit?` | Paginated all-token search |
| GET | `/api/admin/tokens/:id` | — | `{ token, history }` |
| POST | `/api/admin/tokens/:id/cancel` | — | Cancel a WAITING token |
| GET | `/api/admin/analytics` | `range=7\|30\|90` | Summary, series, service breakdown, statuses, peak hours |
| GET | `/api/admin/reports/export` | `type=tokens\|services\|customers\|staff`, `from?, to?` | CSV download |

### 7.2 Users

| Method | Path | Body / query | Purpose |
|--------|------|--------------|---------|
| GET | `/api/admin/users` | `role?, search?, active?, page?, limit?` | List customers/staff (admins excluded unless role=ADMIN) |
| GET | `/api/admin/users/:id` | — | User detail with counters and token counts |
| POST | `/api/admin/users` | `role, name, email, phone, password, counterIds?` | Create customer or staff |
| PATCH | `/api/admin/users/:id` | `name?, email?, phone?, isActive?, counterIds?` | Update account/assignments |
| DELETE | `/api/admin/users/:id` | — | Delete only when no token history |

Rules: admins cannot be created/updated/deleted through this endpoint; staff may receive counter assignments; customers may not; accounts with history must be deactivated.

### 7.3 Services

| Method | Path | Body | Purpose |
|--------|------|------|---------|
| GET | `/api/admin/services` | — | All services with today’s queue counters |
| POST | `/api/admin/services` | `serviceName, description, prefix, avgServiceMinutes, isActive?` | Create |
| PATCH | `/api/admin/services/:id` | partial of the same fields | Update |
| DELETE | `/api/admin/services/:id` | — | Only when no counters or queues exist |

Prefixes are uppercased and must be 2–4 letters; names/prefixes are unique.

### 7.4 Counters

| Method | Path | Body | Purpose |
|--------|------|------|---------|
| GET | `/api/admin/counters` | — | All counters with service, staff, queue stats, current token |
| POST | `/api/admin/counters` | `counterName, serviceId, isAvailable?, isActive?` | Create |
| PATCH | `/api/admin/counters/:id` | partial of the same fields | Update |
| DELETE | `/api/admin/counters/:id` | — | Only when unreferenced by token history |
| PUT | `/api/admin/counters/:id/staff` | `{ staffIds: number[] }` | Replace staff assignments (active staff only) |

Changing a counter’s service is blocked while a `CALLED` token is active there.

### 7.5 Settings

| Method | Path | Body | Purpose |
|--------|------|------|---------|
| GET | `/api/admin/settings` | — | All settings with label/description/updatedAt |
| PUT | `/api/admin/settings` | `{ settings: { key: value } }` | Validate and update |

Keys and validation are documented in [Database design §3.9](03_DATABASE_DESIGN.md#39-system_settings).

---

## 8. Validation summary

| Input | Rule |
|-------|------|
| Name | trimmed, 2–100 chars |
| Email | trimmed, lowercase, valid, ≤190 chars |
| Phone | 7–20 chars, `+ 0-9 ( ) - space` only |
| Password | 8–72 chars, at least one letter and one digit |
| Service name | 2–120 chars |
| Description | 10–2000 chars |
| Prefix | 2–4 letters, uppercased |
| Average minutes | integer 1–240 |
| Counter name | 2–80 chars |
| IDs | positive integers (coerced) |
| Dates | `YYYY-MM-DD` |
| Queues | `OPEN`, `PAUSED`, `CLOSED` |
| Token statuses | the five UML states only |
| Pagination | positive integers; service limits caps page size |

Invalid input returns `400 VALIDATION_ERROR` with field-level issues.

---

## 9. Socket.IO contract

Connection:

```js
import { io } from 'socket.io-client';

const socket = io('http://localhost:4000', {
  auth: { token: jwt },
});
```

The token may also be supplied as an `Authorization: Bearer …` handshake header. Missing/invalid/expired tokens receive `connect_error`.

| Direction | Event | Payload |
|-----------|-------|---------|
| Server → client | `connected` | `{ userId, role, connectedAt }` |
| Server → client | `queue:update` | `{ type, reason, queueId, serviceId, serviceName, queueStatus, waitingCount, stats, servingTokens, emittedAt }` |
| Server → client | `notification:new` | serialized notification |
| Server → client | `connect_error` | handshake failure (`Authentication required.` etc.) |

Rooms: `authenticated`, `role:<ROLE>`, `user:<id>`.

Broadcast reasons include `TOKEN_GENERATED`, `TOKEN_CANCELLED`, `TOKEN_CANCELLED_BY_ADMIN`, `TOKEN_CALLED`, `TOKEN_RECALLED`, `TOKEN_SKIPPED`, `TOKEN_COMPLETED`, `TOKEN_CALLED_AGAIN`, `QUEUE_STATUS`, `COUNTER_AVAILABILITY`.

---

## 10. Frontend modules

| Area | Components/pages |
|------|------------------|
| App shell | `App.jsx`, `PublicLayout`, `DashboardLayout`, `RouteGuards`, `NotFoundPage` |
| Providers | `AuthContext`, `SocketContext`, `AppConfigContext`, `ToastContext` |
| Hooks/utilities | `useLiveData`, `lib/api.js` (Axios interceptors), `lib/format.js`, `lib/navigation.js` |
| Design system | Button, Card, Input/Select/Textarea/Toggle, Modal, ConfirmDialog, DataTable, Pagination, Segmented, Badge, StatCard, Alert, EmptyState, Spinner, Avatar, PageHeader, LiveDot |
| Domain | `TokenDetailModal` with status timeline and cancellation |
| Customer pages | Dashboard, Services, History, Notifications, Profile |
| Staff pages | Dashboard/workspace, Counters, Profile |
| Admin pages | Dashboard, Queues, Tokens, Customers, Staff, Services, Counters, Analytics, Reports, Settings, Profile |
| Public pages | Landing, Login, Register |
| Shared | Profile, 404/Unauthorized |

Axios attaches the JWT, normalizes errors (`getErrorMessage`, `getFieldErrors`) and redirects to `/login` on `401`.
