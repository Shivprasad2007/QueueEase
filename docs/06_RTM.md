# QueueEase — Requirements Traceability Matrix (RTM)

**Purpose:** demonstrate that every requirement taken from the UML diagrams and project brief is designed, implemented and verified.

**Status legend:** ✅ implemented and automatically tested · 🟡 implemented, manually verified · ⚪ documented deviation/out of scope

---

## 1. Functional requirements

| ID | Requirement | Design reference | Implementation | Test evidence | Status |
|----|-------------|------------------|----------------|---------------|--------|
| FR-01 | Customers register with name, unique email, phone and hashed password | [Design §2.3](02_SYSTEM_DESIGN.md#23-authentication-and-authorization), [DB §3.1](03_DATABASE_DESIGN.md#31-users) | `auth.service.register`, `auth.routes`, `RegisterPage` | TC-AUTH-02 | ✅ |
| FR-02 | Registered users authenticate and receive a JWT; roles enforced | Design §2.3 | `auth.service.login`, `middleware/auth`, `RouteGuards` | TC-AUTH-03, TC-AUTH-04 | ✅ |
| FR-03 | Authenticated users view/update profile | Design §3.2 | `auth.controller.updateProfile/changePassword`, `ProfilePage` | TC-AUTH-05 | ✅ |
| FR-04 | Customers browse active services with live waiting counts | [API §3](04_MODULES_AND_API.md#3-public-endpoints) | `queue.service.getPublicServices`, `CustomerServicesPage` | TC-CUS-01 | ✅ |
| FR-05 | One active token per customer per service queue | DB §3.6 (`active_guard`) | `queue.service.createToken`, generated unique index | TC-CUS-03, TC-CUS-02 | ✅ |
| FR-06 | Sequential unique token number per service-day queue | DB §3.3, §3.6 | Locked `MAX(token_number)+1`, unique `(queue_id, token_number)` | TC-CUS-02, TC-STF-02 | ✅ |
| FR-07 | Customers see status, serving tokens, position and estimated wait | Design §4.2 | `enrichLiveToken`, `getQueueSnapshot`, customer dashboard | TC-CUS-02, TC-CUS-04 | ✅ |
| FR-08 | Customers cancel only WAITING tokens | Design §2.5 | `cancelCustomerToken`, `INVALID_TRANSITION` | TC-CUS-06, TC-CUS-07 | ✅ |
| FR-09 | Persisted notifications for token events; mark read | [DB §3.8](03_DATABASE_DESIGN.md#38-notifications) | `notification.service`, `CustomerNotificationsPage` | TC-CUS-08, TC-STF-05 | ✅ |
| FR-10 | Staff see only assigned counters | Design §2.4 | `getStaffOverview`, `loadCounterForUser` | TC-STF-01, TC-STF-06 | ✅ |
| FR-11 | Staff call next, recall, skip, re-call, complete | Design §2.5, §4.3 | `queue.service` staff operations, `StaffDashboardPage` | TC-STF-03/04/05 | ✅ |
| FR-12 | Staff open/close counter availability | Design §4.3 | `setCounterAvailability`, `PATCH /staff/counters/:id/availability` | TC-STF-03, TC-STF-07 | ✅ |
| FR-13 | Admin creates/edits/deactivates/lists customers and staff | [API §7.2](04_MODULES_AND_API.md#72-users) | `admin.service` users + `AdminUsersPage` | TC-ADM-02, TC-ADM-03 | ✅ |
| FR-14 | Admin creates/edits/deactivates services | API §7.3 | `admin.service` services + `AdminServicesPage` | TC-ADM-04 | ✅ |
| FR-15 | Admin creates/edits/assigns/deactivates counters | API §7.4 | `admin.service` counters + `AdminCountersPage` | TC-ADM-05 | ✅ |
| FR-16 | Admin opens/pauses/closes today’s queues and monitors them | API §7.1 | `setQueueStatus`, `listQueues`, `AdminQueuesPage` | TC-ADM-06, TC-STF-07 | ✅ |
| FR-17 | Admin views all tokens and cancels eligible waiting tokens | API §7.1 | `listTokens`, `cancelTokenByAdmin`, `AdminTokensPage` | TC-ADM-07 | ✅ |
| FR-18 | Admin views analytics for tokens, services, statuses, peak hours | [Design §1](02_SYSTEM_DESIGN.md), API §7.1 | `analytics.service`, `AdminAnalyticsPage` | TC-ADM-09 | ✅ |
| FR-19 | Admin exports operational CSV reports | API §7.1 | `report.service`, `AdminReportsPage` | TC-ADM-10 | ✅ |
| FR-20 | Admin updates runtime settings | DB §3.9, API §7.5 | `setting.service`, `AdminSettingsPage` | TC-ADM-08, TC-CUS-07 | ✅ |
| FR-21 | Queue changes broadcast from committed data | Design §2.6 | `realtime.js`, `broadcastQueue`, `useLiveData` | TC-SOC-03, TC-SOC-04 | ✅ |
| FR-22 | All private APIs and sockets authenticated/role-authorized | Design §2.3, §2.6 | `authRequired`, `requireRole`, socket middleware | TC-AUTH-04, TC-CUS-05, TC-STF-01/06, TC-SOC-01 | ✅ |

---

## 2. Use case traceability

| UC | Use case (UML) | Actor | Implementation touchpoints | Tests | Status |
|----|----------------|-------|----------------------------|-------|--------|
| UC-01 | Register | Customer | `POST /api/auth/register`, `RegisterPage` | TC-AUTH-02 | ✅ |
| UC-02 | Login | Customer, Staff, Admin | `POST /api/auth/login`, `LoginPage` | TC-AUTH-03/04 | ✅ |
| UC-03 | Update profile | Authenticated users | `PATCH /auth/profile`, `PATCH /auth/password`, `ProfilePage` | TC-AUTH-05 | ✅ |
| UC-04 | View available services | Customer | `GET /public/services`, `GET /customer/services` | TC-CUS-01 | ✅ |
| UC-05 | Select service | Customer | Included in token generation modal | TC-CUS-02 | ✅ |
| UC-06 | Generate token | Customer | `POST /customer/tokens`, `createToken` | TC-CUS-02/03 | ✅ |
| UC-07 | View token status & waiting time | Customer | `GET /customer/overview`, token detail, live card | TC-CUS-04 | ✅ |
| UC-08 | Cancel token | Customer | `POST /customer/tokens/:id/cancel` | TC-CUS-06/07 | ✅ |
| UC-09 | Receive notification | Customer | `notification.service`, `notification:new`, inbox | TC-CUS-08, TC-STF-05, TC-SOC-03 | ✅ |
| UC-10 | Manage users | Admin | `/admin/users` CRUD, `AdminUsersPage` | TC-ADM-02/03 | ✅ |
| UC-11 | Manage services | Admin | `/admin/services` CRUD, `AdminServicesPage` | TC-ADM-04 | ✅ |
| UC-12 | Manage counters | Admin | `/admin/counters` CRUD + assignments, `AdminCountersPage` | TC-ADM-05 | ✅ |
| UC-13 | Manage queue / call next | Admin, Staff | `/admin/services/:id/queue-status`, `/staff/counters/:id/call-next` | TC-ADM-06, TC-STF-03/07 | ✅ |
| UC-14 | Update token status | Admin, Staff | recall/skip/complete/call-again, admin cancel | TC-STF-04/05, TC-ADM-07 | ✅ |
| UC-15 | Generate reports | Admin | `GET /admin/reports/export`, `AdminReportsPage` | TC-ADM-10 | ✅ |
| UC-16 | Configure settings | Admin | `/admin/settings`, `AdminSettingsPage` | TC-ADM-08 | ✅ |
| UC-17 | View analytics | Admin | `/admin/analytics`, `AdminAnalyticsPage` | TC-ADM-09 | ✅ |

---

## 3. Token state traceability

| From | Trigger | To | Code | Actor | Test |
|------|---------|----|------|-------|------|
| — | generate token | `WAITING` | `createToken` | Customer | TC-CUS-02 |
| `WAITING` | call next | `CALLED` | `callNextToken` | Staff | TC-STF-03 |
| `WAITING` | cancel | `CANCELLED` | `cancelCustomerToken` / `cancelTokenByAdmin` | Customer / Admin | TC-CUS-06, TC-ADM-07 |
| `CALLED` | complete | `COMPLETED` | `completeToken` | Staff | TC-STF-04/05 |
| `CALLED` | customer absent | `SKIPPED` | `skipToken` | Staff | TC-STF-05 |
| `SKIPPED` | call again | `CALLED` | `callAgainToken` | Staff | TC-STF-05 |
| `CALLED` | recall (announcement) | `CALLED` (unchanged) | `recallToken` | Staff | TC-STF-04 |
| Any invalid pair | any action | rejected | `INVALID_TRANSITION` | — | TC-CUS-06, TC-STF-04, TC-ADM-07 |

No `SERVING`/`NO_SHOW` state exists anywhere in code, schema or UI; see [UML analysis §7.2](01_UML_ANALYSIS.md#72-proposed-serving-and-no_show--resolution).

---

## 4. Non-functional requirements

| ID | Requirement | Design/implementation | Verification | Status |
|----|-------------|-----------------------|--------------|--------|
| NFR-01 | Responsive premium SaaS UI | Tailwind design tokens, desktop sidebar/mobile drawer, responsive grids/tables | Manual desktop/mobile layout review; production build | 🟡 |
| NFR-02 | bcrypt passwords; secrets only in env | `bcryptjs`, `env.js`, git-ignored `.env` | TC-AUTH-02/03; source inspection | ✅ |
| NFR-03 | Parameterized SQL only | `mysql2` placeholders throughout services | Code review; admin/user/service filters under test | ✅ |
| NFR-04 | Transactional queue operations with row locks | `withTransaction`, `SELECT … FOR UPDATE`, unique guards | TC-CUS-03, TC-STF-03, TC-ADM-05 | ✅ |
| NFR-05 | Consistent JSON envelope and centralized errors | `errorHandler`, `AppError`, controllers | All negative cases (400/401/403/404/409) | ✅ |
| NFR-06 | Realtime sourced from committed state | Post-commit `broadcastQueue`/`emitNotification` | TC-SOC-03/04 | ✅ |
| NFR-07 | Client and server validation | Zod schemas + form validation in pages | TC-AUTH-02, TC-ADM-04/08 | ✅ |
| NFR-08 | Accessible labels, focus states, contrast | Semantic layout, `aria-label`, focus-visible styles | Structural review only | 🟡 |
| NFR-09 | Maintainable modular backend and reusable UI | Layered `routes/controllers/services`, design system | Build + code structure | ✅ |
| NFR-10 | Automated integration tests on MySQL | Vitest + Supertest + dedicated test DB | 36/36 passing | ✅ |
| NFR-11 | No paid third-party APIs | In-app notifications, local charts, no paid gateway | Dependency review; `npm audit --omit=dev` = 0 | ✅ |
| NFR-12 | Safe errors; no hashes/stacks exposed | User serializer excludes hash; production error masking | TC-AUTH-03; error handler inspection | ✅ |

---

## 5. UML element traceability

| UML element | Database realisation | Service/API | Frontend |
|-------------|----------------------|-------------|----------|
| `User` | `users` | `auth.service` | Auth pages, Profile |
| `Admin` (generalisation) | `users.role = ADMIN` | `admin.routes/services` | Admin workspace |
| `Service` | `services` | `admin.service`, `public` | Services pages |
| `Queue` | `queues` (service-day) | `queue.service` | Dashboard, queues |
| `Counter` | `counters`, `counter_staff` | `queue.service`, `admin.service` | Staff/admin counters |
| `Token` | `tokens` | `queue.service` | Customer/staff/admin tokens |
| `TokenStatus` | native `ENUM` (5 values) | transition guards | `StatusBadge` |
| `Notification` | `notifications` | `notification.service` | Notifications page, toasts |
| Token history (audit) | `token_history` | all transitions | Token detail timeline |
| System settings (support) | `system_settings` | `setting.service` | Settings page |

---

## 6. Brief features reconciled with diagrams

| Brief feature | Decision | Trace |
|---------------|----------|-------|
| Customer cancellation | Implement for WAITING only | UC-08, FR-08 |
| Staff recall | Announcement audit, no state change | FR-11, TC-STF-04 |
| Mark completed | CALLED → COMPLETED | FR-11 |
| View queue progress | Live counts/positions | FR-07 |
| Admin manage tokens | List/search/detail/cancel waiting | FR-17 |
| System settings | Added support table, documented | FR-20 |
| Analytics | Read-only derived analytics | FR-18 |
| Notifications | In-app persisted + realtime | FR-09, FR-21 |
| `SERVING`, `NO_SHOW` | Rejected; not drawn in UML | [UML §7.2](01_UML_ANALYSIS.md#72-proposed-serving-and-no_show--resolution) |
| Mobile app | Responsive web; native deferred | [Limitations §2](07_LIMITATIONS_AND_FUTURE_WORK.md) |
| Collaboration diagram | Absent; Deployment supplied | [UML §1.1](01_UML_ANALYSIS.md#11-reported-discrepancies-not-guessed-away) |

---

## 7. Coverage summary

| Dimension | Covered |
|-----------|---------|
| Functional requirements | 22 / 22 implemented; 22 / 22 have automated or manual evidence |
| Use cases | 17 / 17 implemented |
| UML token states | 5 / 5 implemented; all legal transitions tested |
| Role scopes | 3 / 3 guarded and tested |
| Non-functional requirements | 12 / 12 addressed; 10 automatically verifiable, 2 verified structurally/manually |
| Automated tests | 36 / 36 passing |
| Production build | Passing, chunked, no size warning |
| Production dependency audit | 0 vulnerabilities |
