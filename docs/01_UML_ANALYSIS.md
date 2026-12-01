# QueueEase — UML Inspection and Requirement Analysis

**Stage 1 deliverable**  
**Source of truth:** the seven PNG files in `UML_Diagrams/`  
**Date:** 30 November 2026

---

## 1. Inventory and integrity check

| # | File | Diagram | Status |
|---|------|---------|--------|
| 1 | `01_Class_Diagram.png` | Class Diagram | Inspected |
| 2 | `02_Use_Case_Diagram.png` | Use Case Diagram | Inspected |
| 3 | `03_Sequence_Diagram.png` | Sequence Diagram | Inspected (low resolution; numbered messages read and reconciled with the Activity Diagram) |
| 4 | `04_Activity_Diagram.png` | Activity Diagram | Inspected |
| 5 | `05_State_Chart_Diagram.png` | State Chart Diagram | Inspected |
| 6 | `06_Component_Diagram.png` | Component Diagram | Inspected |
| 7 | `07_Deployment_Diagram.png` | Deployment Diagram | Inspected |

All original PNGs are preserved unchanged.

### 1.1 Reported discrepancies (not guessed away)

1. **Collaboration Diagram is absent.** The workspace contains a **Deployment Diagram** as the seventh image, while the brief lists a Collaboration Diagram. The Sequence Diagram and Component Diagram are the available interaction/structural sources. No collaboration diagram was invented.
2. **The Sequence Diagram is a 1530 × 232 px raster.** Messages 1–18 are visible, but two labels overlap near the top (`generateToken` / token confirmation). The readable messages are consistent with the Activity Diagram, so the ambiguity does not block implementation. It is noted rather than resolved by fabrication.
3. **`UML_Diagrams/README.txt` refers to `plantuml/`, `images/` and `graphviz/` folders that do not exist in this workspace.** Editable sources are therefore unavailable. The PNGs remain authoritative.
4. **The proposed feature list mentions `SERVING` and `NO_SHOW`; the diagrams do not.** See §7 for the approved resolution.

---

## 2. Actors and responsibilities

### 2.1 Use Case Diagram

| Actor | Responsibilities extracted from diagram |
|-------|------------------------------------------|
| **User (Customer)** | Register; Login; Update Profile; View Available Services; Generate Token (includes Select Service); View Token Status & Waiting Time; Cancel Token (extends only when waiting); Receive Notification |
| **Admin (Staff)** | Login; Manage Users; Manage Services; Manage Counters; Manage Queue / Call Next Token; Update Token Status; Generate Reports |
| **Authentication** | Included by Register and Login; authenticates credentials |

The single right-hand actor is labelled **Admin (Staff)**. The brief asks for separate STAFF and ADMIN experiences. This is a refinement of the same actor, not a contradiction: STAFF receives operational capabilities (call/recall/skip/complete, assigned counters); ADMIN receives the full set including user, service, counter and report management.

### 2.2 Derived actors for implementation

| Role | Derived from | Responsibility |
|------|--------------|----------------|
| `CUSTOMER` | User (Customer) | Self-service registration, token lifecycle and tracking |
| `STAFF` | Admin (Staff) operational subset | Counter queue operations only |
| `ADMIN` | Admin (Staff) full set | Governance, configuration, analytics and reports |

---

## 3. Use cases

| ID | Use case | Actor | Includes / extends |
|----|----------|-------|--------------------|
| UC-01 | Register | Customer | `<<include>>` Authenticate User |
| UC-02 | Login | Customer, Staff, Admin | `<<include>>` Authenticate User |
| UC-03 | Update Profile | Customer (implemented for all authenticated users) | — |
| UC-04 | View Available Services | Customer | — |
| UC-05 | Select Service | Customer | Included by Generate Token |
| UC-06 | Generate Token | Customer | `<<include>>` Select Service |
| UC-07 | View Token Status & Waiting Time | Customer | — |
| UC-08 | Cancel Token | Customer | `<<extend>>` only if token is WAITING |
| UC-09 | Receive Notification | Customer | Triggered by token events |
| UC-10 | Manage Users | Admin | Customer/staff administration |
| UC-11 | Manage Services | Admin | Create/update/deactivate services |
| UC-12 | Manage Counters | Admin | Create/update/assign staff/availability |
| UC-13 | Manage Queue / Call Next Token | Admin, Staff | Call next, recall, skip, complete |
| UC-14 | Update Token Status | Admin, Staff | Valid state transitions only |
| UC-15 | Generate Reports | Admin | CSV operational reports |
| UC-16 | Configure System Settings | Admin | Proposed support capability (see §7) |
| UC-17 | View Analytics | Admin | Proposed support capability (see §7) |

---

## 4. Class Diagram extraction

### 4.1 Classes and members

| Class | Attributes (from diagram) | Methods (from diagram) |
|-------|---------------------------|------------------------|
| **User** | `userId:int`, `name:String`, `email:String`, `password:String`, `phone:String` | `register()`, `login()`, `updateProfile()`, `viewTokenStatus()`, `cancelToken()` |
| **Admin** (inherits User) | `adminId:int`, `role:String` | `manageUsers()`, `manageServices()`, `manageCounters()`, `callNextToken()`, `generateReports()` |
| **Service** | `serviceId:int`, `serviceName:String`, `description:String` | `addService()`, `updateService()`, `deleteService()`, `getServiceDetails()` |
| **Queue** | `queueId:int`, `queueDate:Date`, `status:String` | `addToken()`, `removeToken()`, `getNextToken()`, `getWaitingCount()` |
| **Token** | `tokenId:int`, `tokenNumber:int`, `createdAt:Date`, `status:TokenStatus` | `generateToken()`, `callToken()`, `completeToken()`, `cancelToken()` |
| **TokenStatus** | `<<enumeration>>` `WAITING`, `CALLED`, `COMPLETED`, `CANCELLED`, `SKIPPED` | — |
| **Counter** | `counterId:int`, `counterName:String`, `isAvailable:boolean` | `openCounter()`, `closeCounter()`, `serveToken()` |
| **Notification** | `notificationId:int`, `message:String`, `sentAt:Date` | `createNotification()`, `sendNotification()`, `markAsRead()` |

### 4.2 Relationships and multiplicities

| Relationship | Multiplicity | Meaning |
|--------------|--------------|---------|
| Admin → User | Generalization | Admin is a specialized User |
| Service → Queue | 1 service provides 0..* queues | Queues are runtime instances per service |
| Queue ◆→ Counter | 1 queue composed of 0..* counters | Counters work the queue |
| User → Token | 1 user generates 0..* tokens | Token ownership |
| Token → TokenStatus | has | Enumeration |
| Token → Notification | 1 token triggers 0..* notifications | Token events notify the owner |
| User → Notification | 1 user receives 0..* notifications | Notification inbox |

### 4.3 Persistence realization

* `User` and `Admin` are realized as a **single `users` table with a role discriminator**, avoiding duplicate identity/authentication rows. This is the standard single-table inheritance mapping and preserves the generalization.
* `TokenStatus` is a native MySQL `ENUM` with exactly the five diagram values.
* `Queue` is a **service-day runtime record**, unique on `(service_id, queue_date)`, so token numbers can reset daily and ordering remains deterministic.
* `Counter` is a long-lived physical workstation linked to a service. Because a daily queue belongs to a service, a queue is composed of the counters serving that service. This preserves the composition semantics without duplicating counters every day.
* `Notification` is persisted in-app (the deployment diagram's external SMS/e-mail gateway is not a paid dependency and is documented as future work).

---

## 5. Sequence Diagram extraction

Readable flow (messages 1–18):

1. User submits `login(email, password)` to QueueEase App.
2. App calls `authenticate()` on Authentication.
3. Authentication returns the result.
4. Login success is shown.
5. User selects a service.
6. App requests token generation from Token Service.
7. Token Service calls `addToken(token)` on Queue.
8. Queue returns the generated token number.
9. Token Service calls `createNotification()` on Notification Service.
10. Notification Service returns token confirmation.
11. Token Service returns token data to the app.
12. App displays the token number.
13. User calls `viewTokenStatus()`.
14. App asks Token Service for status.
15. Token Service calls `getWaitingCount()` on Queue.
16. Queue returns the waiting count.
17. Token Service returns the status/wait information.
18. App displays the status.

**Implementation mapping:** all 18 messages are represented by the auth, token, queue and notification services; queue counts and positions are computed from persisted rows, never simulated.

---

## 6. Activity Diagram extraction

1. Open QueueEase application.
2. Enter login details.
3. Decision: authenticated? No → display login error/retry. Yes → continue.
4. View available services.
5. Select required service.
6. Generate digital token.
7. Add token to service queue.
8. Display token number.
9. Send confirmation notification.
10. Decision: token completed? Yes → counter calls next token → serve customer → update status to COMPLETED → send completion notification. No → check status and waiting count.
11. Decision: user cancels? Yes → cancel token and update status. No → loop back to checking completion.
12. End.

**Implementation mapping:** optimistic UI refresh plus Socket.IO updates replace the manual polling loop; the customer dashboard continuously reflects the queue until COMPLETED/CANCELLED/SKIPPED.

---

## 7. State Chart extraction and conflict resolution

### 7.1 States and transitions defined by the diagram

| From | Trigger | To |
|------|---------|----|
| (initial) | `generateToken()` | WAITING |
| WAITING | `callNextToken()` | CALLED |
| WAITING | `cancelToken()` | CANCELLED |
| CALLED | `completeToken()` | COMPLETED |
| CALLED | customer not present | SKIPPED |
| SKIPPED | `callTokenAgain()` | CALLED |

Terminal states: COMPLETED, CANCELLED, SKIPPED.

### 7.2 Proposed `SERVING` and `NO_SHOW` — resolution

The brief proposes `SERVING` and `NO_SHOW`. Neither appears in the class enumeration or the state chart. Adding them would create states that the approved design does not define and would change the meaning of `CALLED` and `SKIPPED`.

**Resolution adopted:** implement exactly the five diagram states. `CALLED` represents the counter actively serving/announcing the token; `SKIPPED` represents a no-show and can be recalled (`SKIPPED → CALLED`). No `SERVING` or `NO_SHOW` values are stored. This preserves UML consistency, which is the project's first priority.

### 7.3 Transition enforcement

Every transition is executed inside a database transaction with `SELECT … FOR UPDATE` on the token row. Invalid transitions return HTTP 409 and are never persisted. A `token_history` audit row is written for every accepted transition.

---

## 8. Component Diagram extraction

| Component | Responsibilities |
|-----------|------------------|
| QueueEase Web / Mobile UI | Customer and staff/admin presentation, calls backend |
| Authentication Module | Registration, login, identity, sessions |
| User Management Module | Customer/staff administration |
| Service Management Module | Service catalogue |
| Token Management Module | Token generation and lifecycle |
| Queue Management Module | Ordering, next token, waiting counts |
| Counter Management Module | Counter availability, staff assignment, service operations |
| Notification Module | Persisted notifications and realtime delivery |
| Report Module | Report generation and export |
| QueueEase Database | Shared persistence |

Dependencies shown in the diagram are implemented as a layered Node/Express backend: routes → controllers → services → models/repositories → MySQL. Socket.IO is the realtime adapter used by the Notification and Queue modules.

---

## 9. Deployment Diagram extraction

* Customer device: mobile app or web browser over HTTPS.
* Staff counter terminal: counter dashboard over HTTPS.
* Application server: QueueEase application plus authentication, token/queue, reporting and notification services.
* Database server: QueueEase database over SQL.
* Notification gateway: external API.

**Implementation mapping:** single Node.js application server hosting the REST API and Socket.IO; MySQL database; responsive browser UI serving both customer and staff terminals. The external notification gateway is replaced by in-app notifications (no paid API), and the native mobile app is represented by the responsive PWA-style web UI. Both deviations are documented in Limitations.

---

## 10. Functional requirements

| ID | Requirement | Source |
|----|-------------|--------|
| FR-01 | Customers can register with name, unique email, phone and hashed password. | UC-01, User |
| FR-02 | Registered users authenticate and receive a JWT; roles are enforced. | UC-02, Auth module |
| FR-03 | Authenticated users can view and update their profile. | UC-03 |
| FR-04 | Customers can browse active services with descriptions and live waiting counts. | UC-04, Service |
| FR-05 | Customers can generate exactly one active token per service queue. | UC-05/06, Token |
| FR-06 | Token numbers are sequential per service-day queue and unique. | Queue, Token |
| FR-07 | Customers can view current token status, currently-serving token, position and estimated wait. | UC-07, Sequence 13–18 |
| FR-08 | Customers can cancel only WAITING tokens. | UC-08, State chart |
| FR-09 | Customers receive persisted notifications for token events and can mark them read. | UC-09, Notification |
| FR-10 | Staff can log in and see only assigned counters. | Admin (Staff), Counter |
| FR-11 | Staff can call the next waiting token, recall a called token, skip a no-show, re-call a skipped token and complete a called token. | UC-13/14, State chart |
| FR-12 | Staff can open/close counter availability. | Counter |
| FR-13 | Admin can create, edit, deactivate and list customers and staff. | UC-10 |
| FR-14 | Admin can create, edit and deactivate services. | UC-11 |
| FR-15 | Admin can create, edit, assign staff to and deactivate counters. | UC-12 |
| FR-16 | Admin can open, pause and close today's queues and monitor live queues. | UC-13 |
| FR-17 | Admin can view all tokens and cancel eligible waiting tokens. | UC-14 |
| FR-18 | Admin can view analytics for tokens, services, statuses and peak hours. | UC-15, UC-17 |
| FR-19 | Admin can export operational CSV reports. | UC-15, Report module |
| FR-20 | Admin can update runtime system settings. | UC-16 |
| FR-21 | Queue changes are broadcast in real time from committed database changes. | Queue/Notification modules |
| FR-22 | All private APIs and Socket.IO connections are authenticated and role-authorized. | Auth module, NFR security |

---

## 11. Non-functional requirements

| ID | Requirement |
|----|-------------|
| NFR-01 | Responsive, premium SaaS interface (desktop, tablet, mobile). |
| NFR-02 | Passwords hashed with bcrypt; secrets only in environment variables. |
| NFR-03 | Parameterized SQL only; no string-concatenated user input. |
| NFR-04 | Transactional queue operations and row-level locking to prevent duplicate/conflicting actions. |
| NFR-05 | Consistent JSON API envelope and centralized error handling. |
| NFR-06 | Real-time updates sourced from committed database state. |
| NFR-07 | Input validation on both client and server. |
| NFR-08 | Accessible labels, keyboard-focus states, readable contrast. |
| NFR-09 | Maintainable modular backend and reusable frontend design system. |
| NFR-10 | Automated integration tests against a real MySQL database. |
| NFR-11 | No paid third-party API dependencies. |
| NFR-12 | Safe error messages; no password hashes or stack traces exposed to clients. |

---

## 12. Proposed features reconciled against the diagrams

| Brief feature | Diagram support | Decision |
|---------------|-----------------|----------|
| Customer cancel eligible token | UC-08 + WAITING→CANCELLED | Implement |
| Staff "recall a token" | Not a state transition for same state; `callTokenAgain` only SKIPPED→CALLED | Implement recall as a re-announcement audit event without state change; implement skipped re-call as the diagram transition |
| Mark token completed | CALLED→COMPLETED | Implement |
| Staff "view queue progress" | Queue.getWaitingCount, Manage Queue | Implement |
| Admin "manage tokens" | Manage Queue / Update Token Status | Implement list + eligible cancellation; staff transitions stay counter-bound |
| Admin "system settings" | Not drawn | Add minimal runtime settings table, documented as support capability (does not contradict diagrams) |
| Admin "analytics" | Generate Reports | Add read-only analytics derived from persisted data |
| Notifications | Notification class + Component | In-app persisted notifications + Socket.IO; external gateway deferred |
| `SERVING`, `NO_SHOW` | Not drawn | Rejected; see §7.2 |
| Mobile app | Deployment diagram | Responsive web implementation; native app deferred |

---

## 13. Traceability summary (detailed RTM in documentation folder)

| Requirement group | Backend module | Frontend module | Test group |
|-------------------|----------------|-----------------|------------|
| Authentication/profile | `authService`, `authController` | Auth pages, Profile | Auth tests |
| Services | `adminService`, public service queries | Services admin/customer | Service tests |
| Token generation | `tokenService` | Customer dashboard | Token tests |
| Queue tracking | `queueService`, `socket` | Live queue cards | Queue/socket tests |
| State transitions | `tokenService` | Staff dashboard | Transition tests |
| Notifications | `notificationService` | Notification centre | Notification tests |
| Admin governance | `adminService` | Admin pages | Admin tests |
| Analytics/reports | `analyticsService`, `reportService` | Analytics/Reports | Analytics tests |

The final traceability matrix is produced after test execution so that it cites actual tests rather than intentions: [06_RTM.md](06_RTM.md). The recorded automated result is **36/36 tests passing**; see [05_TESTING_AND_RESULTS.md](05_TESTING_AND_RESULTS.md).
