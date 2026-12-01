# QueueEase — Abstract

## 1. Problem statement

Institutions, clinics, banks and service centres still rely on physical queues. Customers cannot judge how long they will wait, staff cannot see demand in advance, and administrators cannot measure service performance. Paper or standalone token displays also create duplicate records, manual errors and no audit trail.

QueueEase is a **digital token generation and queue management system** that moves the entire waiting experience online. A customer generates a token from any browser, follows a live position and estimated wait, and arrives only when their turn is near. Staff operate assigned counters with explicit, auditable state transitions. Administrators manage the catalogue and workforce, control queues and export operational reports.

## 2. Objectives

1. Replace physical queues with unique, sequential digital tokens per service and day.
2. Enforce a single approved token lifecycle: `WAITING → CALLED → COMPLETED`, with `CANCELLED` and `SKIPPED` outcomes.
3. Give customers live position, estimated wait and notification visibility.
4. Restrict staff to their assigned counters and least-privilege operations.
5. Give administrators governance over users, services, counters, queues, settings and reports.
6. Persist every action in MySQL with transactional integrity and an audit timeline.
7. Deliver a responsive, premium navy/royal-blue SaaS interface consistent with the UML design.
8. Verify the implementation with automated integration tests against a real database.

## 3. Scope

### In scope

- Customer self-registration and login, profile/password update.
- Active service catalogue with live waiting counts and estimated wait.
- Token generation, tracking, history, cancellation and in-app notifications.
- Staff counter workspace: availability, call next, recall, skip, re-call, complete.
- Admin dashboard, live queue control, user/service/counter management, token administration.
- Analytics (token volume, status distribution, service breakdown, peak hours) and CSV reports.
- Runtime system settings.
- JWT authentication, role authorization, Socket.IO realtime updates.
- MySQL schema, seed data, database setup script and automated tests.

### Out of scope (documented in limitations)

- Native Android/iOS applications.
- SMS, e-mail or WhatsApp gateway delivery.
- Online payments or billing integration.
- Multi-tenant organisations, branches or appointment scheduling.
- Biometric or kiosk hardware integration.

## 4. Design basis

The implementation follows the seven supplied UML diagrams:

1. Class Diagram
2. Use Case Diagram
3. Sequence Diagram
4. Activity Diagram
5. State Chart Diagram
6. Component Diagram
7. Deployment Diagram

The brief asked for a Collaboration Diagram, but the seventh supplied image is a **Deployment Diagram**. This is recorded as an unresolved workspace discrepancy; no collaboration diagram was invented. The Sequence and Component diagrams provide the interaction and structural evidence instead. Full analysis: [01_UML_ANALYSIS.md](01_UML_ANALYSIS.md).

The brief also proposed `SERVING` and `NO_SHOW` token states. Neither appears in the class enumeration or the state chart. The implementation therefore uses exactly `WAITING`, `CALLED`, `COMPLETED`, `CANCELLED` and `SKIPPED`; `CALLED` means actively serving and `SKIPPED` means no-show.

## 5. Actors

| Actor | Goals |
|-------|-------|
| **Customer** | Obtain a token, know when to arrive, cancel if plans change, review history and notifications |
| **Staff** | Serve the assigned queue quickly with unambiguous next/recall/skip/complete actions |
| **Admin** | Keep the service catalogue, counters and workforce correct; monitor and control queues; measure performance; export data |

`User` and `Admin` from the class diagram are mapped to one `users` table with a role discriminator (`CUSTOMER`, `STAFF`, `ADMIN`). This preserves the UML generalization while avoiding duplicate identity rows.

## 6. Delivered outcomes

| Outcome | Evidence |
|---------|----------|
| Complete three-role web application | React SPA with guarded routes for customer, staff and admin workspaces |
| Real database, no mock data | MySQL schema with 9 tables; all pages read/write live APIs |
| Approved token lifecycle | Transactional state machine with audit history and 409 on invalid transitions |
| Realtime behaviour | Authenticated Socket.IO queue and notification events, verified by integration tests |
| Security controls | bcrypt, JWT, role guards, Zod validation, parameterized SQL, rate limiting, Helmet, CORS |
| Automated verification | **36/36 integration tests passed** across 5 suites against MySQL |
| Reproducible build | `npm run build` produces chunked production assets without size warnings |
| Full documentation | UML analysis, architecture, database, API, tests, RTM, limitations and deployment guide |

## 7. Report map

| Chapter | Document |
|---------|----------|
| Abstract | this document |
| UML inspection and requirements | `01_UML_ANALYSIS.md` |
| Architecture and design | `02_SYSTEM_DESIGN.md` |
| Database design | `03_DATABASE_DESIGN.md` |
| Modules and API contracts | `04_MODULES_AND_API.md` |
| Testing and results | `05_TESTING_AND_RESULTS.md` |
| Requirements traceability | `06_RTM.md` |
| Limitations and future work | `07_LIMITATIONS_AND_FUTURE_WORK.md` |
| Deployment guide | `08_DEPLOYMENT_GUIDE.md` |
