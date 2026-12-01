# QueueEase — UML Requirements

**Source of truth:** the seven PNG files in `E:\QueueEase\UML_Diagrams`  
**Analysis date:** 1 December 2026  
**Purpose:** record exactly what the diagrams require, what is ambiguous, and what must not be invented.

---

## 0. Reading rules

This file separates three kinds of statements:

| Marker | Meaning |
|--------|---------|
| **[E] Explicit** | Directly visible in the diagram (text, symbol, multiplicity, arrow) |
| **[I] Interpreted** | A necessary inference from the diagram; labelled and open to confirmation |
| **[C] Conflict / unclear** | The diagram is ambiguous, inconsistent, low-resolution, or contradicts another diagram |
| **[X] Not in UML** | An implementation, product or engineering decision that is **not** a UML requirement |

Nothing marked **[I]**, **[C]** or **[X]** should be presented as an original UML requirement.

---

## 1. Diagram inventory and readability

| # | File | Size (px) | Diagram | Readability | Notes |
|---|------|-----------|---------|-------------|-------|
| 1 | `01_Class_Diagram.png` | 1271 × 854 | Class | Readable | All classes, attributes, methods, multiplicities legible |
| 2 | `02_Use_Case_Diagram.png` | 1536 × 1024 | Use Case | Readable | Actors, use cases, include/extend labels legible |
| 3 | `03_Sequence_Diagram.png` | 1530 × 232 | Sequence | **Low / partial** | Very wide and short; several labels overlap at the top edge |
| 4 | `04_Activity_Diagram.png` | 637 × 1479 | Activity | Readable | Some branch behavior is visually questionable |
| 5 | `05_State_Chart_Diagram.png` | 951 × 312 | State Chart | Readable | Five states and six transitions clearly visible |
| 6 | `06_Component_Diagram.png` | 1090 × 592 | Component | Readable | Ten components and dependency arrows visible |
| 7 | `07_Deployment_Diagram.png` | 1505 × 488 | Deployment | Readable | Nodes, artifacts and protocols visible |

### 1.1 Missing diagram

- **No Collaboration Diagram is present.** The seven files are Class, Use Case, Sequence, Activity, State Chart, Component and Deployment. If the VTU rubric requires a Collaboration Diagram, it is a missing deliverable.
- Do not invent a collaboration diagram from code. If one is required, derive it from the supplied Sequence + Component diagrams and label the derivation.

### 1.2 Provenance note

`UML_Diagrams/README.txt` states:

- Images 1–2 are original reference images supplied by the user.
- Images 3–7 were “prepared from the QueueEase project concepts” in those references.
- Editable PlantUML/Graphviz sources are referenced but the folders are **not present**.

If the university requires all seven images to be the student’s own originals, clarify this provenance before submission. It is a documentation/ownership issue, not a runtime requirement.

### 1.3 Sequence diagram readability

The sequence image is only 232 px tall. The following are legible:

- Message numbers 1–5, 7–10, 12–13, 15–16, 18.
- Labels `Login(email, password)`, `authenticate()`, `authentication result`, `Login successful`, `Select service`, `addToken(token)`, `token number`, `createNotification()`, `token confirmation`, `display token number`, `viewTokenStatus()`, `getWaitingCount()`, `waiting count`, `display status`.

The following are obscured or absent:

- Message 6 label (top edge overlaps other text).
- Message 11 label/number (top edge overlap).
- Message 14 label (no legible text).
- Message 17 label (no legible text).

Statements about 6, 11, 14 and 17 below are marked **[I]** and must not be treated as exact UML text.

---

## 2. Actors

### 2.1 Actors explicitly drawn

| Actor | Diagram label | Notes |
|-------|---------------|-------|
| Customer | **User (Customer)** | Left-hand stick figure |
| Staff/Admin | **Admin (Staff)** | Right-hand stick figure; one combined actor |

### 2.2 Non-actor elements sometimes mistaken for actors

- **Authentication** is not an actor. In the Use Case Diagram, `Authenticate User` is a **use case** included by Register and Login. In the Sequence Diagram, `Authentication` is a **lifeline/component**. In the Component Diagram, it is an `Authentication Module`.
- The system boundary is labelled **QueueEase System**.

### 2.3 Derived implementation roles

The implementation uses three roles:

| Role | Source | Status |
|------|--------|--------|
| `CUSTOMER` | User (Customer) | **[I]** direct refinement |
| `STAFF` | Operational subset of Admin (Staff) | **[I]** refinement of one UML actor |
| `ADMIN` | Full Admin (Staff) capabilities | **[I]** refinement of one UML actor |

This is an interpretation, not a new UML actor. The UML shows **one** right-hand actor. If a strict reading is required, the system should expose both staff and admin capabilities to that single actor; the current code intentionally separates them for least privilege.

---

## 3. Use Case Diagram — exact extraction

### 3.1 Use cases

| ID | Use case (exact name) | Actor(s) | Relationships drawn |
|----|----------------------|----------|---------------------|
| UC-01 | **Register** | User (Customer) | `<<include>>` → Authenticate User |
| UC-02 | **Login** | User (Customer); Admin (Staff) | `<<include>>` → Authenticate User |
| UC-03 | **Authenticate User** | Included by Register and Login | — |
| UC-04 | **Update Profile** | User (Customer) | — |
| UC-05 | **View Available Services** | User (Customer) | — |
| UC-06 | **Generate Token** | User (Customer) | `<<include>>` → Select Service |
| UC-07 | **Select Service** | Included by Generate Token | — |
| UC-08 | **View Token Status & Waiting Time** | User (Customer) | — |
| UC-09 | **Cancel Token** | User (Customer) | `<<extend>>` → “If Token is in Waiting State” |
| UC-10 | **If Token is in Waiting State** | Condition attached to Cancel Token | — |
| UC-11 | **Receive Notification** | User (Customer) | — |
| UC-12 | **Manage Users** | Admin (Staff) | — |
| UC-13 | **Manage Services** | Admin (Staff) | — |
| UC-14 | **Manage Counters** | Admin (Staff) | — |
| UC-15 | **Manage Queue (Call Next Token)** | Admin (Staff) | — |
| UC-16 | **Update Token Status** | Admin (Staff) | — |
| UC-17 | **Generate Reports** | Admin (Staff) | — |

### 3.2 Association summary

**User (Customer) is associated with:** Register, Login, Update Profile, View Available Services, Generate Token, View Token Status & Waiting Time, Cancel Token, Receive Notification.

**Admin (Staff) is associated with:** Login, Manage Users, Manage Services, Manage Counters, Manage Queue (Call Next Token), Update Token Status, Generate Reports.

### 3.3 Use-case ambiguities

| ID | Observation | Consequence |
|----|-------------|-------------|
| UC-C1 | Only one right-hand actor, labelled `Admin (Staff)` | Staff and admin permissions are not separated by the diagram. The implementation split is an interpretation. |
| UC-C2 | `Cancel Token` has a dashed `<<extend>>` arrow pointing **to** “If Token is in Waiting State” | Standard UML points the extend arrow from the extending use case to the base use case. Here the target is a condition, not a use case. Interpret it as “cancellation is allowed only while waiting”; do not redraw silently. |
| UC-C3 | `Register` and `Login` both include `Authenticate User` | Registration must authenticate/issue a session, or at minimum verify identity. The implementation returns a JWT on registration. |
| UC-C4 | `Generate Token` includes `Select Service` | A token cannot be created without choosing a service. |
| UC-C5 | Admin’s “Manage Queue (Call Next Token)” combines queue control and a staff counter action | The literal actor may call next. The implementation reserves call-next for `STAFF` and gives `ADMIN` queue status control. Confirm whether an admin override is required. |
| UC-C6 | No explicit “Manage Tokens” use case | Admin token listing/cancellation is an interpretation of “Update Token Status” and “Manage Queue”. |

---

## 4. Class Diagram — exact extraction

### 4.1 Classes and members

| Class | Attributes (all private `-`) | Methods (all public `+`) |
|-------|------------------------------|--------------------------|
| **User** | `userId : int`, `name : String`, `email : String`, `password : String`, `phone : String` | `register()`, `login()`, `updateProfile()`, `viewTokenStatus()`, `cancelToken()` |
| **Admin** | `adminId : int`, `role : String` | `manageUsers()`, `manageServices()`, `manageCounters()`, `callNextToken()`, `generateReports()` |
| **Service** | `serviceId : int`, `serviceName : String`, `description : String` | `addService()`, `updateService()`, `deleteService()`, `getServiceDetails()` |
| **Queue** | `queueId : int`, `queueDate : Date`, `status : String` | `addToken()`, `removeToken()`, `getNextToken()`, `getWaitingCount()` |
| **Token** | `tokenId : int`, `tokenNumber : int`, `createdAt : Date`, `status : TokenStatus` | `generateToken()`, `callToken()`, `completeToken()`, `cancelToken()` |
| **TokenStatus** | `<<enumeration>>` values: `WAITING`, `CALLED`, `COMPLETED`, `CANCELLED`, `SKIPPED` | — |
| **Counter** | `counterId : int`, `counterName : String`, `isAvailable : boolean` | `openCounter()`, `closeCounter()`, `serveToken()` |
| **Notification** | `notificationId : int`, `message : String`, `sentAt : Date` | `createNotification()`, `sendNotification()`, `markAsRead()` |

**Class count:** 7 classes + 1 enumeration.

### 4.2 Relationships and multiplicities

| Relationship | Multiplicity | Label / type | Exact reading |
|--------------|--------------|--------------|---------------|
| Admin → User | — | Generalization (hollow triangle) | Admin is a specialized User |
| Service → Queue | `1` → `0..*` | Association, `provides` | One service provides zero or more queues |
| Queue → Counter | `1` → `0..*` | **Composition** (filled diamond at Queue), `served by` | One queue is composed of zero or more counters |
| User → Token | `1` → `0..*` | Association, `generates` | One user generates zero or more tokens |
| Token → Notification | `1` → `0..*` | Association, `triggers` | One token triggers zero or more notifications |
| User → Notification | `1` → `0..*` | Association, `receives` | One user receives zero or more notifications |
| Token → TokenStatus | — | Dependency/association, `has` | Token has a TokenStatus value |

**No direct association is drawn** between Counter and Token, Service and Token, or Service and Counter. Those relationships are implied indirectly through Queue/Token behavior or added during implementation.

### 4.3 Token lifecycle from the class model

The enumeration defines exactly five values:

```
WAITING
CALLED
COMPLETED
CANCELLED
SKIPPED
```

No `SERVING` or `NO_SHOW` value appears in the class diagram.

### 4.4 Class-model ambiguities

| ID | Observation | Consequence |
|----|-------------|-------------|
| CL-C1 | `Admin` inherits `User` but declares its own `adminId` and `role` | Two possible mappings: separate Admin table with FK, or one users table with a role discriminator. The existing implementation uses one table + role. |
| CL-C2 | `Queue ◆— Counter` composition | Counters are long-lived workstations; queues are daily runtime objects. Recreating counters per queue would duplicate master data. The existing model links counters to services and preserves composition through the service-day queue. |
| CL-C3 | `Queue.removeToken()` | Could mean remove from the waiting list, cancel, or hard-delete. The existing implementation uses status transitions and never hard-deletes tokens. Confirm if literal deletion is required. |
| CL-C4 | `Token` has no counter/actor/timestamp attributes | The implementation adds `serving_counter_id`, `called_by`, and per-state timestamps. These are required for real operation but are not drawn. |
| CL-C5 | `Notification` has only `message` and `sentAt` | The implementation adds `title`, `type`, `is_read`, `read_at` and a `token_id` link. These are support fields, not new UML classes. |
| CL-C6 | `Service` has no prefix, average minutes or active flag | Added for real token labels, wait estimates and soft deactivation. |
| CL-C7 | `User.password` is a plain String | Implementation stores `password_hash`, never plaintext. This is a security realization, not a requirement change. |

---

## 5. Sequence Diagram — exact extraction

### 5.1 Lifelines

| Lifeline | Exact label |
|----------|-------------|
| Actor | `User (Customer)` |
| Application | `QueueEase App` |
| Auth | `Authentication` |
| Token domain | `Token Service` |
| Queue domain | `Queue` |
| Notification domain | `Notification Service` |

**No database lifeline is drawn.** Persistence is implied but not shown.

### 5.2 Messages

| # | Label (as readable) | From → To | Status |
|---|--------------------|-----------|--------|
| 1 | `Login(email, password)` | User → QueueEase App | **[E]** |
| 2 | `authenticate()` | App → Authentication | **[E]** |
| 3 | `authentication result` | Authentication → App | **[E]** |
| 4 | `Login successful` | App → User | **[E]** |
| 5 | `Select service` | User → App | **[E]** |
| 6 | *(label obscured)* | App → Token Service | **[C]** number visible; meaning inferred as token-generation request |
| 7 | `addToken(token)` | Token Service → Queue | **[E]** |
| 8 | `token number` | Queue → Token Service | **[E]** |
| 9 | `createNotification()` | Token Service → Notification Service | **[E]** |
| 10 | `token confirmation` | Notification Service → Token Service | **[E]** |
| 11 | *(label obscured)* | Token Service → App | **[C]** inferred token-data return; not legible |
| 12 | `display token number` | App → User | **[E]** |
| 13 | `viewTokenStatus()` | User → App | **[E]** |
| 14 | *(no legible label)* | App → Token Service | **[C]** inferred status request |
| 15 | `getWaitingCount()` | Token Service → Queue | **[E]** |
| 16 | `waiting count` | Queue → Token Service | **[E]** |
| 17 | *(no legible label)* | Token Service → App | **[C]** inferred status/wait response |
| 18 | `display status` | App → User | **[E]** |

### 5.3 Sequence observations

- The diagram covers **login, service selection, token generation, notification and status viewing**.
- It does **not** cover cancellation, staff call/recall/skip/complete, admin operations, or database commits.
- It has no `alt`, `loop`, `opt` or error fragments.
- Messages 6, 11, 14 and 17 are not reliable enough to quote as requirements. The numbered gaps and surrounding arrows support the interpretation above, but it remains an interpretation.
- No explicit return arrow for “token data” is legible; the implementation returns the full token object and live queue fields.

---

## 6. Activity Diagram — exact extraction

### 6.1 Flow

```
Start
  → Open QueueEase application
  → Enter login details
  → Decision: Authenticated?
       No  → Display login error / retry
       Yes → View available services
  → Select required service
  → Generate digital token
  → Add token to service queue
  → Display token number
  → Send confirmation notification
  → Decision: Token completed?
       Yes → Counter calls next token
            → Serve customer
            → Update status to COMPLETED
            → Send completion notification
            → End
       No  → Check status and waiting count
            → Decision: User cancels token?
                 Yes → Cancel token and update status
                      → End
                 No  → loop back to “Token completed?”
  → End
```

### 6.2 Activity ambiguities

| ID | Observation | Consequence |
|----|-------------|-------------|
| AC-C1 | “Display login error / retry” has a line that appears to run to the final node instead of looping back to “Enter login details” | The diagram does not visibly model retry. The implementation allows retry; document the correction. |
| AC-C2 | “Token completed?” precedes “Check status and waiting count” | The logical order is unusual: a completed token would not normally need status polling. Treat the decision as “has the token been completed yet?” in a polling loop. |
| AC-C3 | “Counter calls next token” appears in a customer-oriented activity | This crosses actor boundaries. It is a staff action, not a customer action. |
| AC-C4 | No `SKIPPED`/no-show branch | The state chart defines `SKIPPED`, but the activity diagram omits it. |
| AC-C5 | No “receive notification” node; only “send confirmation/completion notification” | The customer-facing notification display is not modelled. |
| AC-C6 | No staff or admin swimlane | Staff/admin activity is only implied through the Use Case Diagram. |

---

## 7. State Chart Diagram — exact extraction

### 7.1 States

| State | Type |
|-------|------|
| `WAITING` | Initial operational state after token generation |
| `CALLED` | Token is being called/served |
| `COMPLETED` | Terminal successful outcome |
| `CANCELLED` | Terminal cancellation outcome |
| `SKIPPED` | No-show outcome; may be recalled |

### 7.2 Transitions

| From | Trigger | To |
|------|---------|----|
| Initial pseudostate | `generateToken()` | `WAITING` |
| `WAITING` | `callNextToken()` | `CALLED` |
| `WAITING` | `cancelToken()` | `CANCELLED` |
| `CALLED` | `completeToken()` | `COMPLETED` |
| `CALLED` | customer not present | `SKIPPED` |
| `SKIPPED` | `callTokenAgain()` | `CALLED` |

### 7.3 Terminal and near-terminal states

- `COMPLETED`, `CANCELLED` and `SKIPPED` each have a final-state (bullseye) arrow.
- `SKIPPED` also has an outgoing `callTokenAgain()` transition to `CALLED`.
- Therefore `SKIPPED` is terminal **only if it is not recalled**; this is a deliberate “no-show can return” behavior.

### 7.4 State-chart constraints

| ID | Observation | Consequence |
|----|-------------|-------------|
| ST-C1 | No `CALLED → CANCELLED` transition | A called token cannot be cancelled; it must be completed or skipped (or recalled while called). The implementation matches this. |
| ST-C2 | No `WAITING → COMPLETED` or `WAITING → SKIPPED` shortcut | A token must be called before completion/skip. The implementation matches this. |
| ST-C3 | No `SERVING` or `NO_SHOW` states | Do not add them. `CALLED` means actively serving; `SKIPPED` means no-show. |
| ST-C4 | No timestamps/audit shown | The implementation adds per-state timestamps and `token_history`; these are support mechanisms. |
| ST-C5 | No explicit admin cancellation transition | Admin cancellation of a `WAITING` token reuses `WAITING → CANCELLED`, with a different actor/audit action. |

---

## 8. Component Diagram — exact extraction

### 8.1 Components

| Component | Responsibility inferred from name and arrows |
|-----------|----------------------------------------------|
| **QueueEase Web / Mobile UI** | Presentation for User and Admin/Staff |
| **Authentication Module** | Registration, login, identity |
| **User Management Module** | User administration |
| **Service Management Module** | Service catalogue |
| **Token Management Module** | Token generation and lifecycle |
| **Queue Management Module** | Queue ordering/next/waiting counts |
| **Counter Management Module** | Counter availability and service operations |
| **Notification Module** | Notification creation/delivery |
| **Report Module** | Reporting |
| **QueueEase Database** | Persistence |

### 8.2 Dependencies drawn

| From | To |
|------|----|
| User (Customer), Admin (Staff) | QueueEase Web / Mobile UI |
| QueueEase Web / Mobile UI | Authentication, User Management, Service Management, Token Management, Queue Management, Counter Management, Notification, Report |
| Token Management | Notification, Queue Management, Counter Management |
| Queue Management | Counter Management |
| Authentication | QueueEase Database |
| User Management | QueueEase Database |
| Service Management | QueueEase Database |
| Token Management | QueueEase Database |
| Queue Management | QueueEase Database |
| Counter Management | QueueEase Database |
| Notification | QueueEase Database |
| Report | QueueEase Database |

### 8.3 Component observations

- The diagram shows **logical components**, not deployment units.
- The UI box says **Web / Mobile**, matching the Deployment Diagram’s mobile artifact but not proving a native app.
- No external notification gateway is shown in the Component Diagram; the gateway appears only in Deployment.
- No interfaces/ports, protocols or database schema are shown.

---

## 9. Deployment Diagram — exact extraction

### 9.1 Nodes and artifacts

| Node | Stereotype | Artifacts / services |
|------|------------|----------------------|
| **Customer Device** | `<<device>>` | `QueueEase Mobile App <<artifact>>`, `Web Browser <<artifact>>` |
| **Staff Counter Terminal** | `<<device>>` | `Counter Dashboard <<artifact>>` |
| **Application Server** | `<<server>>` | `QueueEase Application`, `Authentication Service`, `Token & Queue Services`, `Reporting Service`, `Notification Service` |
| **Database Server** | `<<database>>` | `QueueEase Database` |
| **Notification Gateway** | External node | Receives API calls from Notification Service |

### 9.2 Protocols

| From | To | Protocol |
|------|----|----------|
| Customer Device (mobile/web) | QueueEase Application | HTTPS |
| Staff Counter Terminal | QueueEase Application | HTTPS |
| Authentication Service | QueueEase Database | SQL |
| Token & Queue Services | QueueEase Database | SQL |
| Reporting Service | QueueEase Database | SQL |
| Notification Service | QueueEase Database | SQL |
| Notification Service | Notification Gateway | API |

### 9.3 Deployment observations

- The diagram implies **separate logical services**; it does not show whether they are separate processes or modules.
- It shows **both** a mobile app and a web browser for customers.
- It shows a **Counter Dashboard** artifact for staff.
- It shows an **external Notification Gateway**.
- It does not show an admin device; admin access is presumably through a browser.
- It does not show Redis, a load balancer, a reverse proxy or containerisation.

---

## 10. Cross-diagram consistency check

| Topic | Class | Use Case | Sequence | Activity | State | Component | Deployment | Finding |
|-------|-------|----------|----------|----------|-------|-----------|------------|---------|
| Actors | `User`, `Admin` | User (Customer), Admin (Staff) | User (Customer) | Customer-centric | Token-only | User/Admin → UI | Customer/Staff devices | Two UML actors; implementation splits Admin (Staff) into STAFF + ADMIN **[I]** |
| Token states | 5-value enum | Update Token Status | Token generated/status | Completed/cancelled | 5 states, 6 transitions | Token Module | Token & Queue Services | Five states are consistent; no `SERVING`/`NO_SHOW` **[E]** |
| Authentication | `User.login/register`; `Admin` inherits | Register/Login include Authenticate User | Authentication lifeline | Login decision | — | Authentication Module | Authentication Service | Consistent in intent; implementation adds JWT **[I]/[X]** |
| Services | `Service` | View Available Services / Manage Services | Select service | Select required service | — | Service Management | Token & Queue Services | Consistent |
| Queues | `Queue` 1–0..* `Counter` composition | Manage Queue | Queue lifeline | Add to service queue | — | Queue/Counter Modules | Token & Queue Services | Composition is not literally recreated daily; implementation uses service-day queues **[I]** |
| Tokens | `Token` 1–0..* `Notification` | Generate/Cancel/Status | addToken, token number | Generate/add/display | Full lifecycle | Token Module | Token & Queue Services | Consistent; implementation adds audit/timestamps **[I]** |
| Notifications | `Notification` | Receive Notification | Notification Service | Send confirmation/completion | — | Notification Module | Notification Service + Gateway | UML supports notification; external gateway is not implemented **[I]/[X]** |
| Reports | `Admin.generateReports` | Generate Reports | — | — | — | Report Module | Reporting Service | Consistent |
| Users | `User`/`Admin` | Manage Users | — | — | — | User Management | — | Admin cannot create ADMIN accounts; role refinement **[I]** |
| Mobile | — | — | — | — | — | Web/Mobile UI | Mobile App artifact | Web only currently **[I]/[X]** |
| Collaboration | — | — | — | — | — | — | — | **Missing diagram** **[C]** |

### 10.1 Principal conflicts and how they are handled

1. **One Admin (Staff) actor vs separate staff/admin roles.**  
   The implementation uses `STAFF` and `ADMIN` roles. This is a least-privilege refinement. Document it; do not claim the UML drew three actors.

2. **Class/State agree on five states; the broader brief may not.**  
   Existing docs mention a brief proposing `SERVING` and `NO_SHOW`. Those terms do **not** appear in the seven diagrams. Do not add them without explicit approval. `CALLED` and `SKIPPED` already cover the meanings.

3. **Queue–Counter composition vs long-lived counters.**  
   The class diagram draws composition, but physical counters are master data. The database models counters as service-bound resources and queues as service-day runtime rows. This preserves the composition semantics without duplicating counters daily.

4. **Deployment shows mobile + gateway + services; implementation is web + in-app + monolith.**  
   This is a scope/deployment deviation, not a functional contradiction. Decide whether the rubric requires physical fidelity.

5. **Activity diagram login-error path does not visibly loop back.**  
   The implementation allows retry. This is a diagram correction, not a new requirement.

6. **Use-case extend arrow direction is non-standard.**  
   Interpret it as a cancellation guard; do not silently redraw the original.

---

## 11. UML-derived requirement register

These requirements are traceable to the diagrams. **[E]** means directly supported; **[I]** means a necessary interpretation.

| ID | Requirement | Source | Type |
|----|-------------|--------|------|
| UML-01 | Customers can register an account. | UC-01, User | [E] |
| UML-02 | Customers and staff/admin can log in. | UC-02, Admin/User | [E] |
| UML-03 | Registration/login authenticate the user. | UC-03 includes | [E] |
| UML-04 | Users can update their profile. | UC-04 | [E] |
| UML-05 | Customers can view available services. | UC-05 | [E] |
| UML-06 | Customers can select a service when generating a token. | UC-07 included by UC-06 | [E] |
| UML-07 | Customers can generate a digital token. | UC-06, Activity | [E] |
| UML-08 | Customers can view token status and waiting time. | UC-08, Sequence 13–18 | [E] |
| UML-09 | Customers can cancel a token only while it is waiting. | UC-09/10, State | [E] |
| UML-10 | Customers receive notifications for token events. | UC-11, Class Token→Notification | [E] |
| UML-11 | Admin/staff can manage users. | UC-12 | [E] |
| UML-12 | Admin/staff can manage services. | UC-13 | [E] |
| UML-13 | Admin/staff can manage counters. | UC-14 | [E] |
| UML-14 | Admin/staff can manage the queue and call the next token. | UC-15 | [E] |
| UML-15 | Admin/staff can update token status. | UC-16 | [E] |
| UML-16 | Admin/staff can generate reports. | UC-17, Report Module | [E] |
| UML-17 | A token has exactly one of five statuses: WAITING, CALLED, COMPLETED, CANCELLED, SKIPPED. | Class TokenStatus, State Chart | [E] |
| UML-18 | Token transitions follow the six drawn transitions; invalid transitions do not occur. | State Chart | [E] |
| UML-19 | A queue provides FIFO next-token and waiting-count behavior. | Class Queue methods | [E] |
| UML-20 | A user can generate multiple tokens over time. | User 1–0..* Token | [E] |
| UML-21 | A token can trigger multiple notifications. | Token 1–0..* Notification | [E] |
| UML-22 | A user can receive multiple notifications. | User 1–0..* Notification | [E] |
| UML-23 | The system has the ten named logical components and their dependencies. | Component Diagram | [E] |
| UML-24 | The deployment has customer device, staff terminal, application server, database server and notification gateway. | Deployment Diagram | [E] |
| UML-25 | Admin is a specialization of User. | Class generalization | [E] |
| UML-26 | A service provides multiple queues. | Service 1–0..* Queue | [E] |
| UML-27 | A queue is composed of counters that serve it. | Queue 1 ◆–0..* Counter | [E] |
| UML-28 | Token numbers are generated per queue and returned to the caller. | Sequence 7–8, Activity | [I] |
| UML-29 | Registration and login produce a usable authenticated session. | Use Case 1–4 | [I] |
| UML-30 | The token remains valid until completed, cancelled or skipped (with skipped recall). | State Chart | [E] |

---

## 12. Supporting requirements — **not UML**

The following are real project decisions, but they are **not drawn in the seven diagrams**. They must not be reported as UML requirements.

| ID | Requirement | Source of decision |
|----|-------------|--------------------|
| SUP-01 | JWT bearer authentication with role guards | Security design |
| SUP-02 | One active token per customer per service queue | Business invariant added to protect the queue |
| SUP-03 | One queue per service per calendar day | Runtime queue design |
| SUP-04 | Audit history for every token transition | Operational traceability |
| SUP-05 | Runtime system settings | Admin support feature |
| SUP-06 | Analytics dashboard | Admin support feature; an interpretation of reports |
| SUP-07 | CSV export for tokens/services/customers/staff | Report implementation |
| SUP-08 | In-app notifications + Socket.IO realtime delivery | Notification implementation; replaces external gateway |
| SUP-09 | Responsive web UI for desktop/tablet/mobile | Deployment interpretation |
| SUP-10 | bcrypt hashing, Zod validation, parameterized SQL, Helmet/CORS, rate limiting | Security/engineering requirements |
| SUP-11 | 36 integration tests against real MySQL | Quality requirement |
| SUP-12 | Admin cancellation of waiting tokens | Interpretation of Update Token Status |
| SUP-13 | Staff counter assignment and least-privilege access | Interpretation of Admin (Staff) split |
| SUP-14 | Pagination, search and filtering | Usability/engineering support |

---

## 13. Traceability to the current implementation

| UML requirement | Implementation touchpoints | Verification |
|-----------------|----------------------------|--------------|
| UML-01/02/03 Registration/login/auth | `auth.service`, `auth.controller`, `middleware/auth.js`, `LoginPage`, `RegisterPage` | TC-AUTH-02/03/04 |
| UML-04 Update profile | `auth.service.updateProfile`, `ProfilePage` | TC-AUTH-05 |
| UML-05/06 Services and selection | `queue.service.getPublicServices`, `CustomerServicesPage`, token modal | TC-CUS-01/02 |
| UML-07 Generate token | `queue.service.createToken`, `POST /customer/tokens` | TC-CUS-02/03 |
| UML-08 Status/waiting time | `enrichLiveToken`, `getQueueSnapshot`, customer dashboard | TC-CUS-02/04 |
| UML-09 Cancel waiting | `cancelCustomerToken`, `cancelTokenByAdmin` | TC-CUS-06/07, TC-ADM-07 |
| UML-10 Notifications | `notification.service`, `realtime.js`, notifications page | TC-CUS-08, TC-STF-05, TC-SOC-03 |
| UML-11 Manage users | `admin.service` users, `AdminUsersPage` | TC-ADM-02/03 |
| UML-12 Manage services | `admin.service` services, `AdminServicesPage` | TC-ADM-04 |
| UML-13 Manage counters | `admin.service` counters/assignments, `AdminCountersPage` | TC-ADM-05 |
| UML-14 Queue/call next | `setQueueStatus`, `callNextToken`, `StaffDashboardPage`, `AdminQueuesPage` | TC-ADM-06, TC-STF-02/03/07 |
| UML-15 Update token status | `recallToken`, `skipToken`, `completeToken`, `callAgainToken` | TC-STF-04/05 |
| UML-16 Reports | `report.service`, `AdminReportsPage` | TC-ADM-10 |
| UML-17/18 Five-state lifecycle | `tokens.status` enum, state guards, `token_history` | TC-CUS-06, TC-STF-03/04/05, TC-ADM-07 |
| UML-19 FIFO/waiting count | `getWaitingPosition`, `getQueueSnapshot`, locked `ORDER BY token_number` | TC-STF-02 |
| UML-20/21/22 Multiplicity | `tokens`/`notifications` FKs and indexes | Schema + tests |
| UML-23 Components | Layered server modules and React pages | Code inspection; build/test |
| UML-24 Deployment | Single Node process + MySQL + web SPA | Runtime verification |
| UML-25 Admin inherits User | One `users` table with role enum | Schema + auth tests |
| UML-26 Service provides queues | `queues.service_id`, unique service/day | Schema; queue service |
| UML-27 Queue composed of counters | Counters linked to service; queue service-day | Partial/deviation; document |
| UML-28 Token number | `MAX(token_number)+1` under lock; `PREFIX-NNN` | TC-CUS-02, TC-STF-02 |
| UML-29 Session | JWT returned on register/login | TC-AUTH-02/03 |
| UML-30 Lifecycle persistence | `tokens` status and timestamps; history | Tests above |

---

## 14. Open UML questions requiring your confirmation

1. **Collaboration Diagram:** Is it required by the VTU rubric? If yes, should it be drawn from the existing Sequence + Component diagrams?
2. **Diagram provenance:** Are the five images described in `README.txt` as “prepared from project concepts” acceptable as your original submission?
3. **Single Admin (Staff) actor:** Should the implementation keep separate `STAFF` and `ADMIN` roles, or must one actor perform both?
4. **Admin call-next:** Does the literal “Manage Queue (Call Next Token)” requirement mean an admin must be able to call next at a counter? Currently only staff can.
5. **Counter composition:** Is the current service-day queue + service-bound counter mapping acceptable, or must a queue literally own counter rows?
6. **`Queue.removeToken()`:** Does this mean cancellation/status removal, or hard deletion? The implementation never hard-deletes tokens.
7. **Mobile:** Is a responsive web app sufficient, or is a mobile app / PWA expected?
8. **Notification gateway:** Is in-app notification sufficient, or is external e-mail/SMS/push required?
9. **Separate services:** Must Authentication, Token/Queue, Reporting and Notification be physically separate services, or are logical modules acceptable?
10. **`SERVING`/`NO_SHOW`:** Existing docs mention a brief proposing them, but the seven diagrams do not contain them. Confirm that the five-state model is final. (The brief itself is not present in this workspace, so it could not be inspected directly.)
11. **Activity login-error path:** Confirm that retry is intended, despite the diagram line running to the final node.
12. **Extend arrow:** Confirm that the cancellation condition is a guard on `Cancel Token`, despite the non-standard arrow direction.

Until these are answered, the implementation should preserve the current documented interpretation rather than silently changing the UML model.

---

## 15. Summary

- **17 use cases**, **2 actors**, **7 classes + 1 enumeration**, **5 token states**, **10 components**, **5 deployment node groups**, and **18 numbered sequence messages** were extracted.
- The core UML model is internally consistent on the five-state token lifecycle and the customer/admin use cases.
- The main UML-level gaps are the **missing Collaboration Diagram**, the **single Admin (Staff) actor**, the **mobile/gateway/service-separation deployment artifacts**, and the **partially illegible sequence messages**.
- The existing implementation covers the UML-derived functional core and adds documented support features (JWT, settings, analytics, CSV, audit, realtime).
- No UML requirement has been invented here. Items marked **[I]**, **[C]** or **[X]** require explicit confirmation.
