# QueueEase — System Design

**Related:** [UML analysis](01_UML_ANALYSIS.md) · [Database design](03_DATABASE_DESIGN.md) · [Modules & API](04_MODULES_AND_API.md)

---

## 1. Architectural style

QueueEase is a **three-tier, layered web application** with a realtime adapter:

```
┌──────────────────────────────────────────────────────────────┐
│ Presentation tier                                            │
│ React 18 SPA · React Router · Tailwind design system         │
│ Customer / Staff / Admin workspaces                          │
└──────────────────────────────┬───────────────────────────────┘
                               │ HTTPS · JSON · Bearer JWT
                               │ WebSocket (Socket.IO)
┌──────────────────────────────▼───────────────────────────────┐
│ Application tier (Node.js / Express)                         │
│ Routes → Validation → Controllers → Services → SQL           │
│ JWT auth · role guards · error handler · rate limiting       │
│ Socket.IO gateway (JWT handshake, rooms, emitters)           │
└──────────────────────────────┬───────────────────────────────┘
                               │ mysql2 pool · transactions
┌──────────────────────────────▼───────────────────────────────┐
│ Data tier                                                    │
│ MySQL 8 · InnoDB · 9 tables · constraints, indexes, enums    │
└──────────────────────────────────────────────────────────────┘
```

The frontend never computes authoritative queue state. Every count, position, status and report is derived from committed database rows. Socket.IO and polling only trigger the same API reads faster.

### 1.1 Component mapping (UML Component Diagram)

| UML component | Implementation |
|---------------|----------------|
| QueueEase Web/Mobile UI | `client/src` React SPA |
| Authentication Module | `auth.routes.js`, `auth.service.js`, `middleware/auth.js`, `socket/index.js` |
| User Management Module | `admin.routes.js → admin.service.js` (users) |
| Service Management Module | `admin.routes.js → admin.service.js` (services), `public.controller.js` |
| Token Management Module | `queue.service.js` (create/cancel/history), `customer.controller.js` |
| Queue Management Module | `queue.service.js` (snapshot, next, status), `admin.controller.js` |
| Counter Management Module | `queue.service.js` (staff workspace), `admin.service.js` (counters/assignments) |
| Notification Module | `notification.service.js`, `realtime.js` |
| Report Module | `analytics.service.js`, `report.service.js` |
| QueueEase Database | `server/db/schema.sql` + MySQL |

### 1.2 Deployment mapping

```
Customer browser ─┐
Staff browser ────┼── HTTPS ──► Reverse proxy / Vite ──► Node.js process
Admin browser ────┘                 (static + /api + WS)   ├─ Express REST API
                                                           ├─ Socket.IO
                                                           └─ mysql2 pool
                                                                  │
                                                                  ▼
                                                            MySQL 8 server
```

- Development: Vite on `5173` proxies `/api` and `/socket.io` to Express on `4000`.
- Production: `NODE_ENV=production npm start` serves `client/dist` from Express and keeps API/socket paths on the same origin.
- External SMS/e-mail gateway from the deployment diagram is replaced by persisted in-app notifications plus realtime delivery (no paid dependency).

---

## 2. Backend design

### 2.1 Layering rules

| Layer | Responsibility | Must not |
|-------|----------------|----------|
| Routes | Path, HTTP method, role middleware, Zod schema wiring | Contain business rules |
| Validation | Parse/coerce/validate body, params, query | Query the database |
| Controllers | Translate service results into the JSON envelope | Open transactions directly |
| Services | Business rules, state machine, transactions, SQL | Know about `req`/`res` |
| Config/utilities | Pool, env validation, errors, pagination, formatting | Depend on request state |

### 2.2 Request lifecycle

1. CORS/Helmet/body parsing.
2. Global rate limit (non-test).
3. Router match.
4. `authRequired` verifies the JWT, reloads the user and rejects missing/deactivated accounts.
5. `requireRole` enforces the route’s role scope.
6. Zod validates and replaces `req.body/params/query`.
7. Controller calls a service.
8. Service runs business logic, usually inside `withTransaction`.
9. Controller returns `{ success, message?, data }`.
10. Errors flow to the centralized handler, which maps known codes (`ER_DUP_ENTRY`, FK conflicts, connection loss) to safe responses.

### 2.3 Authentication and authorization

- Registration hashes the password with bcrypt and returns a signed JWT.
- JWT claims: `sub` (user id), `role`, `sid` (refresh-token family), `jti`, issuer `queueease`, audience `queueease-web`, expiry `ACCESS_TOKEN_TTL`.
- Every protected request reloads the user, so deactivation takes effect immediately even if an old token exists.
- Role guard examples:
  - Customer APIs require `CUSTOMER`.
  - Staff APIs require `STAFF`.
  - Admin APIs require `ADMIN`.
- Login/register share a credential limiter: 30 failed attempts per 15 minutes; successful logins are skipped.
- Socket.IO applies the same `authenticateToken` during the handshake and rejects missing/invalid tokens with `connect_error`.

### 2.4 Concurrency and invariants

Queue correctness depends on database guarantees, not UI state.

| Invariant | Enforcement |
|-----------|-------------|
| One queue per service per day | `UNIQUE (service_id, queue_date)` |
| Sequential, unique token number per queue | `UNIQUE (queue_id, token_number)` + `MAX(token_number)+1` inside a locked transaction |
| One active token per customer per queue | Stored generated column `active_guard` + `UNIQUE (queue_id, active_guard)` |
| One active token at a counter | Locked read of `status='CALLED' AND serving_counter_id=?` before calling next |
| Only assigned staff operate a counter | `loadCounterForUser` joins `counter_staff` with the authenticated staff id |
| Valid state transitions only | Transaction + `SELECT … FOR UPDATE` + explicit allowed-from checks |
| Every transition audited | `token_history` row inserted in the same transaction |
| Queue must be OPEN and counter available to call | Guard checks before mutation |
| Deleting referenced entities forbidden | Explicit conflict checks + FK `RESTRICT`/`SET NULL` policies |

### 2.5 State machine

```mermaid
stateDiagram-v2
    [*] --> WAITING: generateToken
    WAITING --> CALLED: callNextToken
    WAITING --> CANCELLED: cancelToken / admin cancel
    CALLED --> COMPLETED: completeToken
    CALLED --> SKIPPED: skipToken (no-show)
    SKIPPED --> CALLED: callTokenAgain
    COMPLETED --> [*]
    CANCELLED --> [*]
    SKIPPED --> [*]
```

`recallToken` is an announcement event on an already-`CALLED` token: it writes an audit/notification entry without changing the state. This preserves the UML transition set.

### 2.6 Realtime design

Socket.IO rooms:

| Room | Members | Used for |
|------|---------|----------|
| `authenticated` | every valid socket | `queue:update` broadcast to all signed-in clients |
| `role:<ROLE>` | sockets by role | future role-scoped broadcasts |
| `user:<id>` | one user | `notification:new` personal events |

Events:

| Event | Payload highlights | Trigger |
|-------|--------------------|---------|
| `connected` | `userId`, `role`, `connectedAt` | successful handshake |
| `queue:update` | `type`, `reason`, `queueId`, `serviceId`, `queueStatus`, `waitingCount`, `stats`, `servingTokens`, `emittedAt` | token generated/cancelled/transitioned, queue status changed, counter availability changed |
| `notification:new` | serialized notification | token/queue notification created |

Emissions occur **after** the transaction commits, so clients never observe uncommitted state. `useLiveData` listens for queue events and also refreshes on a configurable interval as a fallback.

---

## 3. Frontend design

### 3.1 Provider tree

```
<BrowserRouter>
  <AppConfigProvider>      public settings: name, support email, refresh interval
    <AuthProvider>         token + user persistence in localStorage
      <SocketProvider>     authenticated socket lifecycle
        <ToastProvider>    success/error feedback
          <App />          route tree
```

### 3.2 Routing and guards

| Route group | Guard |
|-------------|-------|
| `/`, `/login`, `/register` | Public layout; authenticated users are redirected from auth pages |
| `/app` | `RequireAuth` |
| `/app/customer/*` | `RoleGate roles={['CUSTOMER']}` |
| `/app/staff/*` | `RoleGate roles={['STAFF']}` |
| `/app/admin/*` | `RoleGate roles={['ADMIN']}` |
| `*` | Styled 404 |

`/app` index redirects each role to its home. Admin customers and staff pages use distinct route keys so switching modes remounts the shared management page cleanly.

### 3.3 Page map

| Role | Pages |
|------|-------|
| Public | Landing, Login, Register, Unauthorized, Not Found |
| Customer | Dashboard, Services (generate token), Token history, Notifications, Profile |
| Staff | Queue workspace (counter selection + operations), My counters, Profile |
| Admin | Dashboard, Live queues, Tokens, Customers, Staff, Services, Counters, Analytics, Reports, Settings, Profile |
| Shared | Profile, Token detail modal with timeline and cancel action |

### 3.4 Design system

- **Palette:** navy `950–50`, royal blue `950–50`, neutral surfaces and ink scale.
- **Typography:** Inter Variable with tabular numerics for counters and timings.
- **Components:** Button, Card, Input/Select/Textarea/Toggle, Modal, ConfirmDialog, DataTable, Pagination, Segmented, Badge/StatusBadge, StatCard, Alert, EmptyState, Spinner, Avatar, PageHeader, LiveDot.
- **Layout:** fixed navy sidebar on desktop, animated drawer on mobile; sticky translucent header; responsive stat grids and tables.
- **Feedback:** skeleton/loading states, empty states, inline field errors, toast notifications, live connection indicator.
- **Accessibility:** semantic landmarks, labelled inputs, `aria-label` on icon buttons, focus-visible styles, adequate contrast, keyboard-operable modals.

### 3.5 Data refresh strategy

`useLiveData(loader, deps)`:

1. Loads once on mount/dependency change.
2. Refreshes silently when a `queue:update` socket event arrives.
3. Polls at `queue_refresh_seconds` while the tab is visible.
4. Keeps the latest request id so stale responses cannot overwrite newer data.
5. Exposes `loading`, `refreshing`, `error`, `refresh()` and `reload()`.

---

## 4. Key sequence flows

### 4.1 Login

```mermaid
sequenceDiagram
    actor U as User
    participant SPA as React SPA
    participant API as Express API
    participant DB as MySQL
    U->>SPA: email + password
    SPA->>API: POST /api/auth/login
    API->>DB: SELECT user by email
    DB-->>API: user + password_hash
    API->>API: bcrypt.compare + sign JWT
    API-->>SPA: user + token
    SPA->>SPA: persist session, open Socket.IO
    SPA-->>U: role home
```

### 4.2 Generate token

```mermaid
sequenceDiagram
    actor C as Customer
    participant SPA as React SPA
    participant API as Token/Queue service
    participant DB as MySQL
    participant R as Socket.IO
    C->>SPA: Select service → Generate
    SPA->>API: POST /api/customer/tokens {serviceId}
    API->>DB: BEGIN · lock service + today's queue
    API->>DB: check active token, compute next number
    API->>DB: INSERT token + history + notification
    API->>DB: COMMIT
    API->>R: queue:update (TOKEN_GENERATED)
    API->>R: notification:new
    API-->>SPA: token with position + estimate
    SPA-->>C: Token card + live tracking
```

### 4.3 Staff call-next and complete

```mermaid
sequenceDiagram
    actor S as Staff
    participant SPA as Staff workspace
    participant API as Queue service
    participant DB as MySQL
    participant R as Socket.IO
    S->>SPA: Call next
    SPA->>API: POST /api/staff/counters/:id/call-next
    API->>DB: verify assignment, queue OPEN, counter available, no active CALLED
    API->>DB: lock next WAITING token (FIFO)
    API->>DB: UPDATE status=CALLED · history · notification · COMMIT
    API->>R: queue:update
    API->>R: notification:new
    API-->>SPA: called token
    S->>SPA: Complete
    SPA->>API: POST /api/staff/tokens/:id/complete
    API->>DB: lock token · CALLED → COMPLETED · history · notification
    API->>R: queue:update
    API-->>SPA: completed token
```

### 4.4 Admin queue control

`PATCH /api/admin/services/:id/queue-status` ensures/creates today’s queue, updates `OPEN|PAUSED|CLOSED`, notifies customers holding WAITING/CALLED tokens when not OPEN, then broadcasts `QUEUE_STATUS`.

---

## 5. Error and response conventions

Success:

```json
{ "success": true, "message": "Optional human message", "data": { } }
```

Error:

```json
{
  "success": false,
  "error": {
    "code": "INVALID_TRANSITION",
    "message": "Token GEN-004 cannot be cancelled because it is called.",
    "details": { }
  }
}
```

| HTTP | Typical code | Meaning |
|------|--------------|---------|
| 400 | `VALIDATION_ERROR` | Zod or domain validation failed |
| 401 | `UNAUTHORIZED` | Missing, invalid or expired session |
| 403 | `FORBIDDEN` | Wrong role, unassigned counter, disabled cancellation, deactivated account |
| 404 | `NOT_FOUND` | Entity or route missing |
| 409 | `ACTIVE_TOKEN_EXISTS`, `INVALID_TRANSITION`, `QUEUE_NOT_OPEN`, `COUNTER_CLOSED`, `*_IN_USE`, `*_EXISTS`, `USER_HAS_HISTORY` | Business-rule conflict |
| 429 | `RATE_LIMITED` | Too many requests/credential attempts |
| 503 | `DATABASE_UNAVAILABLE` | MySQL connection failure |

The centralized handler never exposes password hashes, SQL or production stack traces. In test mode a short stack is attached to ease debugging.

---

## 6. Configuration

Environment variables are validated at startup with Zod. Invalid configuration stops the process rather than failing later.

| Variable | Purpose |
|----------|---------|
| `NODE_ENV` | `development`, `test`, `production` |
| `PORT` | API port |
| `CLIENT_ORIGIN` | Comma-separated allowed browser origins |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Runtime pool |
| `DB_ADMIN_USER`, `DB_ADMIN_PASSWORD` | Setup script only |
| `JWT_SECRET`, `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL_DAYS`, `COOKIE_SECURE` | Session signing and refresh-cookie policy |
| `BCRYPT_ROUNDS` | Password hashing cost |

---

## 7. Design decisions and rationale

| Decision | Rationale |
|----------|-----------|
| Single `users` table with role enum | Preserves UML inheritance without duplicate identity/auth rows |
| Queues as service-day runtime rows | Enables daily number reset and deterministic FIFO while keeping counters long-lived |
| Stored generated column for active-token guard | Database-level guarantee even under concurrent requests |
| Services own SQL | Keeps controllers thin and transactions auditable |
| JWT + reload user per request | Stateless sessions with immediate deactivation |
| Socket.IO rooms by role/user | Simple, least-privilege realtime routing |
| Polling fallback | The UI remains correct if WebSocket is blocked by a proxy |
| CSV generated server-side | Consistent data and direct download; no client-side data duplication |
| Chunked production build | Charts, icons, realtime and vendor code cached independently |

---

## 8. Non-functional design summary

| NFR | Design response |
|-----|-----------------|
| Responsive UI | Mobile-first Tailwind, drawer navigation, responsive grids/tables |
| Security | bcrypt, JWT, role guards, Zod, parameterized SQL, Helmet, CORS, rate limits |
| Integrity | Transactions, row locks, unique constraints, FK policies, audit history |
| Realtime | Socket.IO after-commit events, reconnect recovery, polling fallback |
| Maintainability | Layers, small services, shared design system, environment validation |
| Testability | App factory, separate test database, supertest + real MySQL + socket client |
| Operability | Health endpoint, structured errors, setup/reset scripts, production static serving |
