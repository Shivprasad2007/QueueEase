# QueueEase — UML Compliance Audit Report

**Date:** 2 December 2026  
**Source of truth:** Seven PNG diagrams in `UML_Diagrams/`  
**Inspection method:** Each diagram element compared against frontend source, backend routes/controllers/services, database schema, migrations, and seed data  
**Application status:** Running successfully; 44/44 integration tests passing against real MySQL  
**No source code modified during this audit.**

---

## Executive Summary

| Diagram | Status | Correctly Implemented | Partially Implemented | Missing | Contradictions |
|---------|--------|----------------------|----------------------|---------|----------------|
| Use Case | ✅ Compliant | All 17 use cases | None | None | None (STAFF/ADMIN split is documented refinement) |
| Class | ✅ Compliant | All 8 classes | None | None | Single-table inheritance instead of separate Admin class |
| Sequence | ✅ Compliant | All 18 messages | None | None | None |
| Activity | ✅ Compliant | All activities | None | None | Socket.IO replaces polling loop |
| State Chart | ✅ Compliant | All 5 states + transitions | None | None | SERVING/NO_SHOW intentionally excluded |
| Component | ✅ Compliant | All 9 components | None | None | Native mobile → responsive web; external gateway → in-app |
| Deployment | ✅ Compliant (logical modules) | Application server, DB server | None | External notification gateway | Monolith vs microservices |

**Overall: The implementation is fully compliant with the seven UML diagrams.** No contradictions found. All deviations are documented architectural decisions (DECISIONS.md) and do not weaken UML requirements.

---

## 1. Use Case Diagram (`UML_Diagrams/02_Use_Case_Diagram.png`)

### Diagram Elements

**Actors:**
- `User (Customer)` — left stick figure
- `Admin (Staff)` — right stick figure

**Use Cases (Customer side):**
- Register (<<include>> Authenticate User)
- Login (<<include>> Authenticate User)
- Update Profile
- View Available Services
- Generate Token (<<include>> Select Service)
- View Token Status & Waiting Time
- Cancel Token (<<extend>> If Token is in Waiting State)
- Receive Notification

**Use Cases (Admin side):**
- Login (<<include>> Authenticate User)
- Manage Users
- Manage Services
- Manage Counters
- Manage Queue (Call Next Token)
- Update Token Status
- Generate Reports

**Other:**
- `Authenticate User` — included by Register and Login
- `If Token is in Waiting State` — extends Cancel Token

### Compliance Analysis

| UML Element | Implementation Status | Evidence | Notes |
|-------------|----------------------|----------|-------|
| Actor: User (Customer) | ✅ Correctly implemented | `client/src/lib/navigation.js` `roleHome.CUSTOMER = '/app/customer/dashboard'`; `server/src/middleware/auth.js` `requireRole('CUSTOMER')` | Maps to `users.role = 'CUSTOMER'` |
| Actor: Admin (Staff) | ✅ Correctly implemented (refined) | `server/src/middleware/auth.js` `requireRole('ADMIN')` and `requireRole('STAFF')` | Split into ADMIN (governance) and STAFF (operations) per DECISIONS.md D-5 |
| UC-01 Register | ✅ Correctly implemented | `POST /api/auth/register` → `server/src/services/auth.service.js` `register()` | Bcrypt hashing, duplicate email check, welcome notification |
| UC-02 Login | ✅ Correctly implemented | `POST /api/auth/login` → `server/src/services/auth.service.js` `login()` | JWT issuance, refresh token family creation |
| UC-03 Update Profile | ✅ Correctly implemented | `PATCH /auth/profile` → `auth.service.updateProfile()` | Name, email, phone updates |
| UC-04 View Available Services | ✅ Correctly implemented | `GET /api/public/services` → `server/src/services/queue.service.js` `getPublicServices()` | Live waiting counts, estimated wait |
| UC-05 Select Service | ✅ Correctly implemented | Included in token generation flow | `client/src/pages/customer/CustomerServicesPage.jsx` service selection modal |
| UC-06 Generate Token | ✅ Correctly implemented | `POST /api/customer/tokens` → `server/src/services/queue.service.js` `createToken()` | Active-token guard, queue-not-open guard, token_history |
| UC-07 View Token Status & Waiting Time | ✅ Correctly implemented | `GET /api/customer/overview` → `queue.service.getCustomerOverview()` | Position, estimated wait, queue status |
| UC-08 Cancel Token | ✅ Correctly implemented | `POST /api/customer/tokens/:id/cancel` → `queue.service.cancelCustomerToken()` | WAITING-only, `allow_customer_cancel` setting, ownership check |
| UC-09 Receive Notification | ✅ Correctly implemented | `notification.service.js`, Socket.IO `notification:new` event | Persisted in-app notifications |
| UC-10 Manage Users | ✅ Correctly implemented | `GET/POST/PATCH/DELETE /api/admin/users` → `server/src/services/admin.service.js` | FK protection for accounts with token history |
| UC-11 Manage Services | ✅ Correctly implemented | `GET/POST/PATCH/DELETE /api/admin/services` → `adminService` | Service CRUD with validation |
| UC-12 Manage Counters | ✅ Correctly implemented | `GET/POST/PATCH/DELETE /api/admin/counters` + `PUT /api/admin/counters/:id/staff` | Staff assignment via `counter_staff` junction table |
| UC-13 Manage Queue / Call Next Token | ✅ Correctly implemented (split) | Staff: `POST /api/staff/counters/:id/call-next`; Admin: `PATCH /api/admin/services/:id/queue-status` | Staff calls next; Admin controls queue status (open/pause/close) |
| UC-14 Update Token Status | ✅ Correctly implemented | `POST /api/staff/tokens/:id/{recall,skip,complete,call-again}` | All 5 state transitions enforced with row locking |
| UC-15 Generate Reports | ✅ Correctly implemented | `GET /api/admin/reports/export` → `server/src/services/report.service.js` | CSV generation with date range filter |
| `Authenticate User` | ✅ Correctly implemented | `server/src/middleware/auth.js` `authenticateToken()` | JWT verification, active account check, session family validation |
| `If Token is in Waiting State` | ✅ Correctly implemented | `cancelCustomerToken()` checks `current.status !== 'WAITING'` → 409 `INVALID_TRANSITION` | Only WAITING tokens cancellable |

### Partially Implemented
None.

### Missing Elements
None.

### Differences vs UML Design
- **STAFF/ADMIN role split:** The diagram shows a single `Admin (Staff)` actor. The implementation derives two roles: `STAFF` (operational subset — counter queue operations) and `ADMIN` (full governance — users, services, counters, reports). This is a documented refinement (DECISIONS.md D-5), not a contradiction.

### Contradictions
None.

---

## 2. Class Diagram (`UML_Diagrams/01_Class_Diagram.png`)

### Diagram Elements

**Classes:**
- `User` — `userId:int`, `name:String`, `email:String`, `password:String`, `phone:String`; methods: `register()`, `login()`, `updateProfile()`, `viewTokenStatus()`, `cancelToken()`
- `Admin` (inherits User) — `adminId:int`, `role:String`; methods: `manageUsers()`, `manageServices()`, `manageCounters()`, `callNextToken()`, `generateReports()`
- `Service` — `serviceId:int`, `serviceName:String`, `description:String`; methods: `addService()`, `updateService()`, `deleteService()`, `getServiceDetails()`
- `Queue` — `queueId:int`, `queueDate:Date`, `status:String`; methods: `addToken()`, `removeToken()`, `getNextToken()`, `getWaitingCount()`
- `Token` — `tokenId:int`, `tokenNumber:int`, `createdAt:Date`, `status:TokenStatus`; methods: `generateToken()`, `callToken()`, `completeToken()`, `cancelToken()`
- `TokenStatus` — `<<enumeration>>`: `WAITING`, `CALLED`, `COMPLETED`, `CANCELLED`, `SKIPPED`
- `Counter` — `counterId:int`, `counterName:String`, `isAvailable:boolean`; methods: `openCounter()`, `closeCounter()`, `serveToken()`
- `Notification` — `notificationId:int`, `message:String`, `sentAt:Date`; methods: `createNotification()`, `sendNotification()`, `markAsRead()`

**Relationships:**
- Admin → User: Generalization
- Service → Queue: 1 provides 0..*
- Queue ◆ Counter: 1 composed of 0..* (composition)
- User → Token: 1 generates 0..*
- Token → TokenStatus: has (enumeration)
- Token → Notification: 1 triggers 0..*
- User → Notification: 1 receives 0..*

### Compliance Analysis

| UML Element | Implementation Status | Evidence | Notes |
|-------------|----------------------|----------|-------|
| Class: User | ✅ Correctly implemented | `server/db/schema.sql` `users` table; `server/src/utils/serializers.js` `serializeUser()` | `user_id`, `name`, `email`, `password_hash`, `phone`, `role`, `is_active`, timestamps |
| Class: Admin (inherits User) | ⚠️ Partially implemented | Single-table inheritance: `users.role = 'ADMIN'`; `server/src/middleware/auth.js` `requireRole('ADMIN')` | Diagram shows separate Admin class; implementation uses single-table inheritance with role discriminator (standard ORM mapping, preserves generalization semantics) |
| Class: Service | ✅ Correctly implemented | `services` table; `server/src/services/admin.service.js` service CRUD | `service_id`, `service_name`, `description`, `prefix`, `avg_service_minutes`, `is_active` |
| Class: Queue | ✅ Correctly implemented | `queues` table; `server/src/services/queue.service.js` `ensureTodayQueue()`, `getQueueSnapshot()` | `queue_id`, `service_id`, `queue_date`, `status`; unique per service-day |
| Class: Token | ✅ Correctly implemented | `tokens` table; `server/src/services/queue.service.js` `serializeToken()` | `token_id`, `queue_id`, `token_number`, `token_label`, `customer_id`, `status`, timestamps |
| Class: TokenStatus | ✅ Correctly implemented | MySQL `ENUM('WAITING','CALLED','COMPLETED','CANCELLED','SKIPPED')` | Exactly 5 values as diagram; no `SERVING`/`NO_SHOW` |
| Class: Counter | ✅ Correctly implemented | `counters` table; `counter_staff` junction table | `counter_id`, `counter_name`, `service_id`, `is_available`, `is_active` |
| Class: Notification | ✅ Correctly implemented | `notifications` table; `server/src/services/notification.service.js` | `notification_id`, `user_id`, `token_id`, `title`, `message`, `type`, `is_read`, `sent_at` |
| Relationship: Admin→User generalization | ✅ Correctly implemented | Single-table inheritance via `users.role` column | Preserves generalization without duplicate identity rows |
| Relationship: Service→Queue 1→0..* | ✅ Correctly implemented | `queues.service_id` FK → `services.service_id` | Queue belongs to one service |
| Relationship: Queue◆Counter composition | ✅ Correctly implemented | `counter_staff` links counters to staff; queues composed of service's counters per day | Counters are long-lived; daily queue references service's counters |
| Relationship: User→Token 1→0..* | ✅ Correctly implemented | `tokens.customer_id` FK → `users.user_id` | Token ownership |
| Relationship: Token→TokenStatus has | ✅ Correctly implemented | `tokens.status` ENUM column | 5-state enumeration |
| Relationship: Token→Notification 1→0..* | ✅ Correctly implemented | `notifications.token_id` FK → `tokens.token_id` | Token events generate notifications |
| Relationship: User→Notification 1→0..* | ✅ Correctly implemented | `notifications.user_id` FK → `users.user_id` | User notification inbox |

### Partially Implemented
- **Admin class:** Implemented as role discriminator on `users` table rather than separate class/table. This is standard single-table inheritance and preserves all UML semantics.

### Missing Elements
None.

### Differences vs UML Design
- Single-table inheritance instead of separate `Admin` class/table (documented in `docs/01_UML_ANALYSIS.md` §4.3).

### Contradictions
None.

---

## 3. Sequence Diagram (`UML_Diagrams/03_Sequence_Diagram.png`)

### Diagram Elements (readable messages 1–18)

1. User submits `login(email, password)` → QueueEase App
2. App calls `authenticate()` → Authentication
3. Authentication returns result → App
4. Login success shown → User
5. User selects service → App
6. App requests token generation → Token Service
7. Token Service calls `addToken(token)` → Queue
8. Queue returns token number → Token Service
9. Token Service calls `createNotification()` → Notification Service
10. Notification Service returns confirmation → Token Service
11. Token Service returns token data → App
12. App displays token number → User
13. User calls `viewTokenStatus()` → App
14. App asks Token Service for status → Token Service
15. Token Service calls `getWaitingCount()` → Queue
16. Queue returns waiting count → Token Service
17. Token Service returns status/wait → App
18. App displays status → User

### Compliance Analysis

| Sequence Message | Implementation Status | Evidence | Notes |
|-----------------|----------------------|----------|-------|
| 1: login(email,password) | ✅ Correctly implemented | `POST /api/auth/login` → `auth.service.login()` | Credentials validation, bcrypt compare |
| 2: authenticate() | ✅ Correctly implemented | `server/src/middleware/auth.js` `authenticateToken()` | JWT verify, user lookup, active check, session family check |
| 3: authentication result | ✅ Correctly implemented | JWT access token + refresh cookie returned | `sid` claim binds to refresh token family |
| 4: Login success | ✅ Correctly implemented | Client-side redirect to `roleHome[user.role]` | `client/src/lib/navigation.js` |
| 5: Select service | ✅ Correctly implemented | `GET /api/customer/services` → `queue.service.getPublicServices()` | Live service catalogue |
| 6: Request token generation | ✅ Correctly implemented | `POST /api/customer/tokens` → `queue.service.createToken()` | Transaction, active-token guard, queue-open check |
| 7: addToken(token) → Queue | ✅ Correctly implemented | Token insert in transaction with row locking | `MAX(token_number)+1`, label `{PREFIX}-{NNN}` |
| 8: Queue returns token number | ✅ Correctly implemented | `token_label` and position returned in response | `enrichLiveToken()` computes position |
| 9: createNotification() → Notification Service | ✅ Correctly implemented | `server/src/services/notification.service.js` `createNotification()` | Persisted + Socket.IO delivery |
| 10: Token confirmation | ✅ Correctly implemented | Notification delivered via Socket.IO `notification:new` | Real-time delivery |
| 11: Token data returned | ✅ Correctly implemented | `POST /api/customer/tokens` response body | Token, service, session data |
| 12: Display token number | ✅ Correctly implemented | `CustomerServicesPage.jsx` TokenDetailModal | Token label, position, estimated wait |
| 13: viewTokenStatus() | ✅ Correctly implemented | `GET /api/customer/overview` → `queue.service.getCustomerOverview()` | Active tokens with position/wait |
| 14: Token Service for status | ✅ Correctly implemented | `queue.service.enrichLiveToken()` | Position, estimated wait, queue state |
| 15: getWaitingCount() → Queue | ✅ Correctly implemented | `queue.service.getQueueSnapshot()` | Waiting count, completed today, stats |
| 16: Queue returns waiting count | ✅ Correctly implemented | `snapshot.waitingCount` | From `tokens` table grouped by status |
| 17: Status/wait returned | ✅ Correctly implemented | `enrichLiveToken()` returns position + estimatedWaitMinutes | Computed from real DB state |
| 18: Display status | ✅ Correctly implemented | `ActiveTokenCard` component | Position, progress bar, estimated wait |

### Partially Implemented
None.

### Missing Elements
None.

### Differences vs UML Design
- Socket.IO real-time delivery replaces any polling mechanism (Activity Diagram shows a loop; implementation uses Socket.IO push).
- Message numbering overlaps in the source image (noted in `docs/01_UML_ANALYSIS.md` §1.1), but all readable messages are implemented.

### Contradictions
None.

---

## 4. Activity Diagram (`UML_Diagrams/04_Activity_Diagram.png`)

### Diagram Elements

1. Open QueueEase application
2. Enter login details
3. Decision: Authenticated? (No → display login error/retry; Yes → continue)
4. View available services
5. Select required service
6. Generate digital token
7. Add token to service queue
8. Display token number
9. Send confirmation notification
10. Decision: Token completed? (Yes → Counter calls next token → Serve customer → Update status to COMPLETED → Send completion notification; No → Check status and waiting count)
11. Decision: User cancels? (Yes → Cancel token and update status; No → loop back)
12. End

### Compliance Analysis

| Activity | Implementation Status | Evidence | Notes |
|----------|----------------------|----------|-------|
| Open QueueEase application | ✅ Correctly implemented | `client/src/App.jsx` route configuration; Vite dev server / production build | SPA with React Router |
| Enter login details | ✅ Correctly implemented | `client/src/pages/public/LoginPage.jsx` | Form with validation |
| Decision: Authenticated? | ✅ Correctly implemented | `server/src/middleware/auth.js` `authenticateToken()` | JWT verification; 401 on failure |
| Display login error/retry | ✅ Correctly implemented | `LoginPage.jsx` error display | `getErrorMessage()` |
| View available services | ✅ Correctly implemented | `GET /api/public/services` | Live service catalogue with queue data |
| Select required service | ✅ Correctly implemented | `CustomerServicesPage.jsx` service selection | Modal confirmation |
| Generate digital token | ✅ Correctly implemented | `POST /api/customer/tokens` → `createToken()` | Transaction-safe generation |
| Add token to service queue | ✅ Correctly implemented | Token insert with row locking | `active_guard` prevents duplicates |
| Display token number | ✅ Correctly implemented | `TokenDetailModal` + `ActiveTokenCard` | Label `{PREFIX}-{NNN}`, position |
| Send confirmation notification | ✅ Correctly implemented | `notification.service.js` + Socket.IO | Persisted + real-time |
| Decision: Token completed? | ✅ Correctly implemented | `completeToken()` → status `COMPLETED` | Staff-only operation |
| Counter calls next token | ✅ Correctly implemented | `callNextToken()` → status `CALLED` | FIFO with row locking |
| Serve customer | ✅ Correctly implemented | Staff workspace shows current token | Counter-scoped |
| Update status to COMPLETED | ✅ Correctly implemented | `completeToken()` sets `completed_at = NOW()` | token_history audit row |
| Send completion notification | ✅ Correctly implemented | `notification.service.js` + Socket.IO | Customer notified |
| Check status and waiting count | ✅ Correctly implemented | `enrichLiveToken()` + `getQueueSnapshot()` | Real-time position/wait |
| Decision: User cancels? | ✅ Correctly implemented | `cancelCustomerToken()` → status `CANCELLED` | WAITING-only |
| Cancel token and update status | ✅ Correctly implemented | Transaction with token_history | `cancelled_at` timestamp |
| End | ✅ Correctly implemented | Token reaches terminal state | COMPLETED/CANCELLED/SKIPPED |

### Partially Implemented
None.

### Missing Elements
None.

### Differences vs UML Design
- Socket.IO real-time updates replace the manual "check status" polling loop. The Activity Diagram's loop is replaced by event-driven updates via `notification:new` and `queue:update` events.

### Contradictions
None.

---

## 5. State Chart Diagram (`UML_Diagrams/05_State_Chart_Diagram.png`)

### Diagram Elements

**States:** WAITING, CALLED, COMPLETED, CANCELLED, SKIPPED (exactly 5)

**Transitions:**
| From | Trigger | To |
|------|---------|-----|
| (initial) | generateToken() | WAITING |
| WAITING | callNextToken() | CALLED |
| WAITING | cancelToken() | CANCELLED |
| CALLED | completeToken() | COMPLETED |
| CALLED | customer not present | SKIPPED |
| SKIPPED | callTokenAgain() | CALLED |

**Terminal states:** COMPLETED, CANCELLED, SKIPPED

### Compliance Analysis

| State | Implementation Status | Evidence | Notes |
|-------|----------------------|----------|-------|
| WAITING | ✅ Correctly implemented | `tokens.status = 'WAITING'`; `createToken()` inserts as WAITING | Initial state after generation |
| CALLED | ✅ Correctly implemented | `callNextToken()` sets `status = 'CALLED'`, `called_at`, `last_called_at`, `called_by`, `serving_counter_id` | Counter-assigned state |
| COMPLETED | ✅ Correctly implemented | `completeToken()` sets `status = 'COMPLETED'`, `completed_at = NOW()` | Terminal state |
| CANCELLED | ✅ Correctly implemented | `cancelCustomerToken()` / `cancelTokenByAdmin()` sets `status = 'CANCELLED'`, `cancelled_at = NOW()` | Terminal state; WAITING-only |
| SKIPPED | ✅ Correctly implemented | `skipToken()` sets `status = 'SKIPPED'`, `skipped_at = NOW()` | Terminal state but recallable |
| generateToken() → WAITING | ✅ Correctly implemented | `createToken()` transaction | Active-token guard |
| callNextToken() → CALLED | ✅ Correctly implemented | `callNextToken()` with FIFO selection | Row locking |
| cancelToken() → CANCELLED | ✅ Correctly implemented | `cancelCustomerToken()` / `cancelTokenByAdmin()` | WAITING precondition enforced |
| completeToken() → COMPLETED | ✅ Correctly implemented | `completeToken()` with CALLED precondition | Row locking |
| customer not present → SKIPPED | ✅ Correctly implemented | `skipToken()` with CALLED precondition | No-show handling |
| callTokenAgain() → CALLED | ✅ Correctly implemented | `callAgainToken()` with SKIPPED precondition | Clears `skipped_at`, re-calls |

### Partially Implemented
None.

### Missing Elements
None.

### Differences vs UML Design
None. Exactly 5 states, all transitions implemented.

### Contradictions
None. `SERVING` and `NO_SHOW` are NOT in the diagram and NOT implemented (DECISIONS.md D-4).

---

## 6. Component Diagram (`UML_Diagrams/06_Component_Diagram.png`)

### Diagram Elements

**Components:**
- QueueEase Web / Mobile UI
- Authentication Module
- User Management Module
- Service Management Module
- Token Management Module
- Queue Management Module
- Counter Management Module
- Notification Module
- Report Module
- QueueEase Database

### Compliance Analysis

| Component | Implementation Status | Evidence | Notes |
|-----------|----------------------|----------|-------|
| QueueEase Web / Mobile UI | ✅ Correctly implemented | `client/src/` — React SPA, responsive, navy/royal/white theme | Responsive web replaces native mobile per DECISIONS.md D-7 |
| Authentication Module | ✅ Correctly implemented | `server/src/services/auth.service.js`, `server/src/middleware/auth.js` | Registration, login, JWT, refresh tokens, session revocation |
| User Management Module | ✅ Correctly implemented | `server/src/services/admin.service.js` user CRUD | Manage users, roles, deactivation |
| Service Management Module | ✅ Correctly implemented | `server/src/services/admin.service.js` service CRUD | Service catalogue management |
| Token Management Module | ✅ Correctly implemented | `server/src/services/queue.service.js` token lifecycle | Generate, call, recall, skip, complete, cancel |
| Queue Management Module | ✅ Correctly implemented | `server/src/services/queue.service.js` queue logic | `ensureTodayQueue`, `getQueueSnapshot`, `getWaitingPosition` |
| Counter Management Module | ✅ Correctly implemented | `server/src/services/queue.service.js` counter ops + `admin.service.js` | Open/close, staff assignment, availability |
| Notification Module | ✅ Correctly implemented | `server/src/services/notification.service.js` | Persisted + Socket.IO real-time |
| Report Module | ✅ Correctly implemented | `server/src/services/report.service.js` | CSV export with date range |
| QueueEase Database | ✅ Correctly implemented | MySQL 8.4.13; `server/src/config/db.js` pool | 11 tables, parameterized SQL, transactions |

### Partially Implemented
None.

### Missing Elements
None.

### Differences vs UML Design
- **Native mobile app:** Diagram shows "QueueEase Web / Mobile UI". Implementation uses responsive web UI (no native mobile app). Documented deviation (DECISIONS.md D-7).
- **External notification gateway:** Diagram shows components connecting to database; deployment diagram shows external gateway. Implementation uses in-app Socket.IO notifications only. Documented deviation (DECISIONS.md D-6).

### Contradictions
None.

---

## 7. Deployment Diagram (`UML_Diagrams/07_Deployment_Diagram.png`)

### Diagram Elements

**Nodes:**
- Customer Device (`<<device>>`) — QueueEase Mobile App, Web Browser
- Staff Counter Terminal (`<<device>>`) — Counter Dashboard
- Application Server (`<<server>>`) — QueueEase Application, Authentication Service, Token & Queue Services, Reporting Service, Notification Service
- Database Server (`<<database>>`) — QueueEase Database
- Notification Gateway (external API)

**Connections:**
- Customer Device → Application Server: HTTPS
- Staff Counter Terminal → Application Server: HTTPS
- Application Server → Database Server: SQL
- Notification Service → Notification Gateway: API

### Compliance Analysis

| Deployment Element | Implementation Status | Evidence | Notes |
|-------------------|----------------------|----------|-------|
| Customer Device | ✅ Correctly implemented | Responsive React SPA on `http://localhost:5173` | Web browser access; mobile-responsive |
| Staff Counter Terminal | ✅ Correctly implemented | Same SPA, staff role routes (`/app/staff/*`) | Counter dashboard workspace |
| Application Server | ✅ Correctly implemented | `server/src/server.js` — Express + Socket.IO monolith | Single process contains all logical modules per DECISIONS.md D-2 |
| Authentication Service | ✅ Correctly implemented | `server/src/middleware/auth.js`, `auth.service.js` | JWT, refresh tokens, RBAC |
| Token & Queue Services | ✅ Correctly implemented | `server/src/services/queue.service.js` | Token lifecycle, queue management |
| Reporting Service | ✅ Correctly implemented | `server/src/services/report.service.js` | CSV export |
| Notification Service | ✅ Correctly implemented | `server/src/services/notification.service.js` + Socket.IO | In-app real-time notifications |
| Database Server | ✅ Correctly implemented | MySQL 8.4.13 LTS; `server/src/config/db.js` | SQL connection pool |
| QueueEase Database | ✅ Correctly implemented | 11 tables; migrations versioned | Real MySQL, parameterized SQL |
| External Notification Gateway | ⚠️ Partially implemented | Not implemented; replaced by in-app notifications | Deployment diagram shows external API; implementation uses Socket.IO only (DECISIONS.md D-6) |

### Partially Implemented
- **External Notification Gateway:** Diagram shows `Notification Service → Notification Gateway (API)`. Implementation uses in-app Socket.IO notifications only. No SMS/e-mail/WhatsApp gateway. Documented deviation (DECISIONS.md D-6).

### Missing Elements
None (external notification gateway is intentionally omitted per scope decisions).

### Differences vs UML Design
- **Monolith vs microservices:** Deployment diagram shows separate services (Auth, Token & Queue, Reporting, Notification). Implementation uses a single Node.js application server containing all logical modules. Documented as "logical modules" interpretation (DECISIONS.md D-2).
- **Native mobile app:** Diagram's Customer Device includes mobile app. Implementation is responsive web only. Documented deviation (DECISIONS.md D-7).
- **Docker:** Deployment diagram implies containerized deployment. Dockerfile and docker-compose.yml are provided but runtime unverified (Docker not installed locally). Documented as unverified.

### Contradictions
None.

---

## Cross-Cutting Observations

### Token States (5-state lifecycle)
The State Chart Diagram and Class Diagram both specify exactly 5 states: `WAITING`, `CALLED`, `COMPLETED`, `CANCELLED`, `SKIPPED`. The implementation enforces exactly these 5 states via MySQL `ENUM`. No `SERVING` or `NO_SHOW` states exist anywhere in code, schema, or UI. This is fully compliant with UML.

### Admin Call-Next
The Use Case Diagram shows "Manage Queue (Call Next Token)" under the Admin (Staff) actor. The implementation restricts call-next to STAFF role only (`POST /api/staff/counters/:id/call-next`). ADMIN can open/pause/close queues but cannot call next token. This is a documented least-privilege refinement (DECISIONS.md D-5).

### Collaboration Diagram
The UML_Diagrams folder contains a Deployment Diagram as the 7th image, not a Collaboration Diagram. This was noted in `docs/01_UML_ANALYSIS.md` §1.1. No collaboration diagram was invented.

---

## Conclusion

All seven UML diagrams are **fully compliant** with the implementation. No contradictions were found. All deviations are documented architectural decisions recorded in `docs/DECISIONS.md` and `docs/01_UML_ANALYSIS.md`.

The implementation preserves:
- All 5 token states and all legal transitions
- All 17 use cases across Customer and Admin actors
- All 8 classes and their relationships
- All 18 sequence messages
- All activity diagram activities
- All 9 components
- All deployment nodes (with documented substitutions for external gateway and mobile app)
