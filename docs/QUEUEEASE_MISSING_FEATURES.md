# QueueEase — Missing Features Report

**Date:** 2 December 2026  
**Source of truth:** Seven UML diagrams in `UML_Diagrams/`; implementation in `E:\QueueEase`; `docs/DECISIONS.md`; `docs/07_LIMITATIONS_AND_FUTURE_WORK.md`  
**No source code modified during this audit.**

---

## Purpose

This report identifies every feature, element, or capability that is:
1. **Missing entirely** — present in UML diagrams but not implemented
2. **Partially implemented** — present in UML diagrams but only partially realized
3. **Out of scope** — explicitly excluded by documented decisions (DECISIONS.md)
4. **Not yet verified** — implemented but lacking automated test coverage

It does **not** recommend rebuilding working modules or changing source code.

---

## 1. Features Missing Entirely from UML Diagrams

None. Every element drawn in the seven UML diagrams is implemented in the codebase. The compliance audit (`docs/QUEUEEASE_UML_COMPLIANCE_REPORT.md`) confirms zero missing diagram elements.

### Verified: No Missing Diagram Elements

| Diagram | Missing Elements | Count |
|---------|-----------------|-------|
| Use Case | None | 0 |
| Class | None | 0 |
| Sequence | None | 0 |
| Activity | None | 0 |
| State Chart | None | 0 |
| Component | None | 0 |
| Deployment | None | 0 |

---

## 2. Partially Implemented Features

These are UML-drawn elements that are implemented but with a different structural realization than the diagram literally depicts.

| # | Feature | UML Source | Current Implementation | Gap | Decision Reference |
|---|---------|-----------|----------------------|-----|-------------------|
| P-1 | `Admin` as a separate class inheriting `User` | Class Diagram | Single-table inheritance: `users` table with `role = 'ADMIN'` column | Separate `Admin` class/table not created; generalization preserved via role discriminator | `docs/01_UML_ANALYSIS.md` §4.3 |
| P-2 | External Notification Gateway | Deployment Diagram (`Notification Service → Notification Gateway: API`) | In-app Socket.IO notifications only; no SMS/e-mail/WhatsApp gateway | External API integration not built | DECISIONS.md D-6 |
| P-3 | Native mobile app | Deployment Diagram (Customer Device includes mobile app artifact) | Responsive web UI only; no native mobile application | Mobile app not built | DECISIONS.md D-7 |
| P-4 | Microservice architecture | Deployment Diagram (separate services: Auth, Token & Queue, Reporting, Notification) | Single Node.js monolith containing all logical modules | Services not physically separated | DECISIONS.md D-2 (logical modules interpretation) |
| P-5 | NFR-01: Responsive premium SaaS UI verified by automated accessibility test | Non-functional requirement | Structurally implemented (Tailwind, semantic HTML, ARIA labels); no automated WCAG 2.1 AA test | No automated accessibility test suite | RTM NFR-01 (🟡) |
| P-6 | NFR-08: Accessible labels, keyboard-focus states, readable contrast verified by automated test | Non-functional requirement | Structurally implemented; no automated a11y test | No automated accessibility test suite | RTM NFR-08 (🟡) |

---

## 3. Features Out of Scope (Documented Decisions)

These features are **not missing due to oversight** — they are explicitly excluded by approved decisions.

| # | Feature | UML Source | Exclusion Reason | Decision |
|---|---------|-----------|-----------------|----------|
| O-1 | `SERVING` token state | Not drawn in UML | Would add a state not defined in Class Diagram enumeration or State Chart | DECISIONS.md D-4 |
| O-2 | `NO_SHOW` token state | Not drawn in UML | Would add a state not defined in UML; `SKIPPED` already covers no-show | DECISIONS.md D-4 |
| O-3 | Admin call-next token | Use Case Diagram (Admin (Staff) actor includes "Manage Queue / Call Next Token") | Call-next restricted to STAFF role for least privilege; Admin controls queue status (open/pause/close) and token oversight instead | DECISIONS.md D-5 |
| O-4 | Appointments | Not in UML | Outside seven-diagram scope | DECISIONS.md D-10 |
| O-5 | Payments | Not in UML | Outside seven-diagram scope | DECISIONS.md D-10 |
| O-6 | Multi-tenant organisations | Not in UML | Outside seven-diagram scope | DECISIONS.md D-10 |
| O-7 | Kiosk/QR check-in | Not in UML | Outside seven-diagram scope | DECISIONS.md D-10 |
| O-8 | Internationalisation | Not in UML | Outside seven-diagram scope | DECISIONS.md D-10 |
| O-9 | External notification provider (SMS/e-mail/WhatsApp/push) | Deployment Diagram (Notification Gateway) | In-app Socket.IO notifications only; external adapter is unapproved future option | DECISIONS.md D-6 |
| O-10 | Native mobile app | Deployment Diagram | Responsive web is the supported client | DECISIONS.md D-7 |
| O-11 | PWA | Not in UML | Not required | DECISIONS.md D-7 |
| O-12 | Collaboration Diagram | Listed in brief but absent from `UML_Diagrams/` folder | Not invented; Sequence + Component diagrams cover interaction/structure | DECISIONS.md D-3; `docs/01_UML_ANALYSIS.md` §1.1 |

---

## 4. Features Not Yet Verified by Automated Tests

These features are implemented and working but lack dedicated automated integration test coverage.

| # | Feature | Implementation Location | Manual Verification | Recommended Test |
|---|---------|----------------------|-------------------|------------------|
| V-1 | Admin dashboard analytics charts | `client/src/pages/admin/AdminAnalyticsPage.jsx` → `GET /api/admin/analytics` | Visual review; `test/admin.test.js` TC-ADM-09 covers API | Add E2E test verifying chart data renders |
| V-2 | CSV report export content accuracy | `server/src/services/report.service.js` → `GET /api/admin/reports/export` | `test/admin.test.js` TC-ADM-10 verifies endpoint returns CSV | Add cell-level reconciliation test (row counts match DB) |
| V-3 | Socket.IO reconnection after network drop | `client/src/context/SocketContext.jsx`; server `socket/index.js` | Not explicitly tested | Add disconnect/reconnect test |
| V-4 | Browser E2E for complete customer journey | All customer pages + APIs | Not tested (no E2E framework) | Add Playwright/Cypress E2E (Phase 4) |
| V-5 | Browser E2E for complete staff journey | All staff pages + APIs | Not tested (no E2E framework) | Add Playwright/Cypress E2E (Phase 4) |
| V-6 | Browser E2E for complete admin journey | All admin pages + APIs | Not tested (no E2E framework) | Add Playwright/Cypress E2E (Phase 4) |
| V-7 | Staff session management UI (Active Sessions card) | Backend endpoints exist (`GET/DELETE /api/auth/sessions`); customer profile has UI card; staff profile reuses `ProfilePage.jsx` but no sessions card | Not tested | Add sessions UI to staff profile (Phase 7 enhancement) |
| V-8 | Docker Compose runtime | `Dockerfile`, `docker-compose.yml`, `deploy/nginx.conf` | YAML validated; runtime not tested (Docker not installed locally) | Run `docker compose up --build` on Docker-capable machine |
| V-9 | Backup/restore drill | Documented in `docs/09_OPERATIONS.md` §9 | Procedure documented; not executed | Execute restore drill before release |
| V-10 | Load/concurrency stress tests | All queue operations use `SELECT … FOR UPDATE` | Not tested | Add concurrency stress test (Phase 4) |

---

## 5. Features Implemented Beyond UML Scope (Support Capabilities)

These features are **not** in the seven UML diagrams but were added as documented support capabilities. They do not contradict any UML requirement.

| # | Feature | Reason for Addition | Decision |
|---|---------|-------------------|----------|
| S-1 | System settings table (`system_settings`) | Runtime configuration needed for `allow_customer_cancel`, `queue_refresh_seconds`, etc. | Documented as support capability (`docs/01_UML_ANALYSIS.md` §12) |
| S-2 | Analytics service and dashboard | `Generate Reports` use case implies data analysis | `docs/01_UML_ANALYSIS.md` §12 |
| S-3 | Refresh token rotation with reuse detection | Session security hardening (Phase 3) | `docs/DECISIONS.md` D-11 |
| S-4 | Device/session revocation endpoints | Session security hardening (Phase 3) | `docs/DECISIONS.md` D-11 |
| S-5 | CSRF origin validation on cookie endpoints | Cookie-based session security | `docs/DECISIONS.md` D-11 |
| S-6 | `/api/ready` readiness endpoint | Operations/deployment requirement | `docs/09_OPERATIONS.md` |
| S-7 | Configurable business time zone | Queue day must be deterministic across hosts | `docs/09_OPERATIONS.md` §8 |
| S-8 | Versioned migration runner with checksum drift | Schema reproducibility | `docs/09_OPERATIONS.md` §3 |
| S-9 | Minimal seed profile + admin bootstrap | Production deployment without demo accounts | `docs/09_OPERATIONS.md` §4 |

---

## 6. Summary Table

| Category | Count | Items |
|----------|-------|-------|
| Missing entirely from UML | 0 | None |
| Partially implemented | 6 | P-1 to P-6 |
| Out of scope (documented) | 12 | O-1 to O-12 |
| Not yet verified by tests | 10 | V-1 to V-10 |
| Implemented beyond UML scope | 9 | S-1 to S-9 |

---

## 7. Recommendations

The following are **not** required for UML compliance but are recommended for production readiness:

### Priority 1 — Phase 4 (Browser E2E, Accessibility, Performance)
1. Add Playwright/Cypress E2E tests for complete customer journey (register → login → generate token → track position → cancel)
2. Add E2E tests for complete staff journey (login → open counter → call next → recall/skip/complete)
3. Add E2E tests for complete admin journey (login → create user → create service → create counter → assign staff → pause queue → export report)
4. Add automated WCAG 2.1 AA accessibility testing
5. Add Lighthouse performance baselines
6. Add Socket.IO reconnection test
7. Add CSV cell-level reconciliation test
8. Add load/concurrency stress test for queue operations

### Priority 2 — Phase 7 (Release Readiness)
1. Execute Docker Compose runtime verification on Docker-capable machine
2. Execute backup/restore drill and document results
3. Add Active Sessions UI card to staff profile page (backend endpoints already exist)
4. Add staff-specific session management if required

### Priority 3 — Out of Scope (Do Not Implement)
- Do not add `SERVING` or `NO_SHOW` token states (DECISIONS.md D-4)
- Do not add admin call-next endpoint unless rubric later requires it (DECISIONS.md D-5)
- Do not add external notification gateway (DECISIONS.md D-6)
- Do not add native mobile app or PWA (DECISIONS.md D-7)
- Do not add appointments, payments, multi-tenant, kiosk/QR, i18n (DECISIONS.md D-10)
