# QueueEase — Limitations and Future Work

This document records every deliberate scope boundary and known weakness. Nothing here is hidden behind the implementation; each item states the current behaviour, the reason, and a practical next step.

---

## 1. Design-source discrepancies (UML workspace)

| # | Observation | Decision / impact |
|---|-------------|-------------------|
| 1 | The brief requests a **Collaboration Diagram**, but the seventh supplied image is a **Deployment Diagram**. No collaboration diagram exists in `UML_Diagrams/`. | No diagram was invented. Sequence + Component diagrams were used for interaction/structure. Documented in [UML analysis §1.1](01_UML_ANALYSIS.md#11-reported-discrepancies-not-guessed-away). |
| 2 | `03_Sequence_Diagram.png` is a low-resolution 1530 × 232 px raster with overlapping labels near the top. | Readable messages 1–18 were reconciled with the Activity Diagram. Ambiguity is recorded, not fabricated. |
| 3 | `UML_Diagrams/README.txt` references `plantuml/`, `images/` and `graphviz/` folders that are absent. | Editable model sources are unavailable; the PNGs remain authoritative and untouched. |
| 4 | Brief proposes `SERVING` and `NO_SHOW`; the class enumeration and state chart define only five states. | Rejected the extra states. `CALLED` = actively serving; `SKIPPED` = no-show. All code, SQL enums and UI use exactly five values. |
| 5 | UML actor is a single **Admin (Staff)**; the brief needs separate staff and admin experiences. | Refined into `STAFF` (operational, counter-scoped) and `ADMIN` (governance) while preserving the same actor lineage. |
| 6 | UML `Admin` inherits `User`. | Mapped to one `users` table with a role enum (single-table inheritance), avoiding duplicate identity/auth rows. |
| 7 | UML `Queue ◆— Counter` composition versus counters being long-lived. | Modelled counters as long-lived workstations linked to a service; queues are service-day runtime rows. Documented in [DB design](03_DATABASE_DESIGN.md). |

---

## 2. Functional limitations

| Area | Current limitation | Why | Future work |
|------|--------------------|-----|-------------|
| Notifications | In-app only (persisted + Socket.IO). No SMS, e-mail, WhatsApp or push. | Deployment diagram’s external gateway would require a paid/credentialed provider; requirement forbids paid APIs and hardcoded secrets. | Add a provider-agnostic notification adapter (SMTP/Twilio/FCM) configured entirely through env, with retry/outbox. |
| Mobile | Responsive web only; no native Android/iOS app. | The deployment diagram shows mobile, but a native app is outside the course scope. | PWA installability/offline shell first; then React Native or Capacitor wrapper. |
| Reminders | No “your turn is in 10 minutes” scheduled reminder or no-show follow-up. | Needs a background scheduler/queue. | Add a job runner (e.g. BullMQ) or database outbox with delayed delivery. |
| Payments | No billing/payment integration. | Not part of the UML use cases. | Optional service fee/payment step with a provider sandbox. |
| Appointments | Walk-in tokens only; no time-slot booking or calendar. | Not drawn in the UML. | Add appointment entity, slot capacity and check-in-to-token flow. |
| Multi-branch / multi-tenant | Single organisation, single service catalogue. | Deployment diagram shows one application/database. | Add `organisations`/`branches`, tenant-scoped queries, per-tenant branding. |
| Kiosk / printing / QR | No self-service kiosk, printed ticket, QR check-in or display screen. | Hardware/UI scope not in diagrams. | Kiosk mode, QR token links, public display board. |
| Internationalisation | UI copy is English; times use `en-IN` formatting. | Course scope. | i18n framework, locale-aware dates/numbers, RTL support. |
| Accessibility certification | Structural accessibility only; no formal WCAG audit. | Time/tooling scope. | axe/Pa11y audit, screen-reader testing, keyboard-only regression suite. |
| Bulk operations | No CSV import of users/services/counters; reports are export-only. | Not required. | Validated bulk import with dry-run and error report. |
| Audit export | Token history is visible per token, but there is no global audit-log export. | Report module covers operational datasets only. | Add an admin audit report with actor/action/date filters. |
| Localisation of “today” | Queue day uses the MySQL server’s local `CURDATE()`. | Single-server deployment. | Store an explicit business timezone per branch and compute dates in that zone. |

---

## 3. Technical limitations

| Topic | Limitation | Impact | Future work |
|-------|------------|--------|-------------|
| Socket scalability | Single Node process owns Socket.IO state; no Redis adapter. | Horizontally scaling API instances would split rooms/broadcasts. | Add `@socket.io/redis-adapter` and sticky sessions. |
| Polling fallback | `useLiveData` polls every `queue_refresh_seconds` when sockets are unavailable. | Extra requests at scale. | Adaptive backoff and ETag/conditional requests. |
| Session storage | JWT is stored in browser `localStorage`. | Readable by injected scripts if XSS occurs. | Move to short-lived access token + HttpOnly refresh cookie, CSP hardening. |
| Revocation | No token denylist/refresh-token rotation; deactivation is checked per request, but a stolen token remains valid until expiry. | Session cannot be individually revoked instantly beyond account deactivation. | Refresh-token table with rotation/revocation and device list. |
| Rate limiting | In-memory `express-rate-limit`; per process. | Limits are not shared across instances. | Redis/store-backed limiter. |
| Migrations | Schema applied via `schema.sql`; no versioned migration tool. | Schema evolution needs manual scripts. | Adopt Prisma Migrate, Knex or Flyway with versioned migrations. |
| CI/CD | No pipeline committed. Tests/build are run locally. | Regressions rely on developer discipline. | GitHub Actions: install, MySQL service, test, build, audit. |
| Browser E2E | No Playwright/Cypress suite. | UI regressions are caught manually. | Add critical-path E2E: login, generate, staff serve, admin report. |
| Load testing | No k6/Artillery scenario. | Throughput/latency under concurrency is unmeasured. | Add load tests for token generation and call-next contention. |
| Observability | Morgan logs + health endpoint; no metrics/tracing. | Limited production diagnosis. | Structured logs, Prometheus metrics, OpenTelemetry tracing. |
| Caching | No cache layer; analytics queries run live. | Acceptable at course scale; heavier at large history volumes. | Cache summaries or pre-aggregate daily stats. |
| Report size | CSV is generated in memory. | Very large exports could pressure memory. | Stream rows to the response or generate asynchronously. |
| File storage | No uploads/attachments. | Not required by the diagrams. | Object storage adapter if documents are introduced. |
| Containerisation | No Dockerfile/compose in the repository. | Setup depends on a local MySQL install. | Provide Docker Compose for API + MySQL + optional reverse proxy. |
| Bundle size | Charts and vendor chunks are cached separately but still sizeable. | First load of admin analytics pulls Recharts. | Lazy-load admin analytics/report routes with `React.lazy`. |
| Time zones | Timestamps are stored in server-local time. | Multi-region deployments would display inconsistent days. | Store UTC and convert per branch/user timezone. |
| Soft delete | Tokens are never deleted; users/services/counters are deactivated when referenced. | Historical data grows indefinitely. | Retention/archival policy and anonymisation for old PII. |

---

## 4. Security and operational limitations

1. **Demo credentials are public by design.** The seed data is for the academic demonstration; production must replace or remove it.
2. **TLS is external.** The app expects HTTPS termination at a reverse proxy; it does not manage certificates.
3. **No MFA.** Password + JWT only.
4. **No password reset flow.** Users can change a password after signing in, but there is no e-mail reset token.
5. **CORS is origin-list based.** `CLIENT_ORIGIN` must be updated for each deployment origin.
6. **No CSP beyond Helmet defaults.** A stricter Content-Security-Policy should accompany any public deployment.
7. **Account enumeration.** Registration returns `EMAIL_IN_USE`; acceptable for this UX, but a privacy-sensitive deployment could use a neutral response.
8. **No IP/device audit trail.** Token history records the acting user, not the request origin.
9. **No backup automation.** MySQL backups must be configured operationally.
10. **No WAF/DDoS protection.** Rate limiting is application-level only.

---

## 5. Testing limitations

- 36 integration tests cover business rules, roles, persistence and realtime, but there is no browser-level automation.
- Concurrency correctness is enforced by unique constraints and row locks; the suite exercises conflicts functionally but does not stress hundreds of simultaneous requests.
- Socket reconnection recovery is configured but not explicitly tested after a forced network drop.
- CSV tests validate format/headers/BOM, not exhaustive cell-by-cell reconciliation.
- Accessibility and cross-browser behaviour were reviewed structurally/manually, not audited with dedicated tools.

See [Testing §8](05_TESTING_AND_RESULTS.md#8-known-gaps-in-automated-coverage).

---

## 6. Future roadmap

### Phase 1 — Production readiness (near term)

1. Refresh-token rotation with HttpOnly cookies and device revocation.
2. Versioned database migrations and seed separation (demo vs production).
3. CI pipeline with MySQL service, tests, build, dependency audit.
4. Docker Compose and a documented reverse-proxy configuration (Nginx/Caddy).
5. Structured logging, metrics and alerting.
6. Remove/rotate demo accounts; add password reset and optional MFA.

### Phase 2 — Experience and scale (medium term)

1. Notification gateway adapter (e-mail/SMS/push) with outbox/retry.
2. PWA installation, offline shell and background sync.
3. Redis Socket.IO adapter + sticky sessions for horizontal scaling.
4. Lazy-loaded admin analytics/report routes and image/asset optimisation.
5. Appointment booking and check-in-to-token conversion.
6. QR token links, public display board and kiosk mode.
7. Accessibility audit and keyboard/screen-reader regression tests.
8. Load and soak testing for peak-hour contention.

### Phase 3 — Platform (long term)

1. Multi-branch/multi-tenant organisations with per-branch branding and time zones.
2. Role granularity (supervisor, report viewer) and delegated administration.
3. Wait-time prediction using historical service durations and arrival patterns.
4. Bulk import/export, audit-log export and data-retention automation.
5. Observability stack (OpenTelemetry, Prometheus/Grafana) and SLOs.
6. High-availability database topology and automated backups.

---

## 7. Summary

The delivered system is complete for the VTU project scope: it implements every UML use case, the exact five-state token lifecycle, three role scopes, a real MySQL schema, realtime updates, analytics, reports and 36 passing integration tests.

The limitations above are **explicit scope choices** (no paid gateway, no native app, no multi-tenant layer) or **known engineering next steps** (token revocation, migrations, CI, horizontal socket scaling). None of them contradicts the supplied UML design.
