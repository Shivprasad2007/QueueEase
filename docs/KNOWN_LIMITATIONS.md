# QueueEase — Known Limitations and Pending Items

**Date:** 24 December 2026
**Branch:** `feature/qr-token-system`
This document lists deliberate scope boundaries, known engineering limitations and items not yet verified as of the Final Development Sprint. Earlier architecture limitations remain in `docs/07_LIMITATIONS_AND_FUTURE_WORK.md`; this file focuses on the current system state and the final sprint outcomes.

---

## 1. Deferred / Not Implemented

| Area | Status | Reason and impact | Next step |
|---|---|---|---|
| **Appointment booking** | Not implemented (explicitly deferred) | The sprint's optional appointment module needs time-slot calendars, capacity rules, reschedule/cancel policies and a booking-to-token check-in lifecycle. That conflicts with the existing FIFO daily token model and was out of scope for the remaining sprint time. Customers continue to walk in and generate same-day FIFO tokens. | Design appointment slots/capacity as a separate schema and flow, then convert checked-in appointments into the existing token lifecycle. |
| External notifications (SMS/e-mail/WhatsApp/push) | Not implemented | Only in-app notifications (database + authenticated Socket.IO) exist. External providers require paid/credentialed services, which are outside the project constraints. | Add a provider-agnostic notification adapter and outbox with retries, configured by environment. |
| Native mobile apps | Not implemented (PWA shell added) | The deliverable is a responsive web app with an installable PWA shell. No Android/iOS native project exists. | Wrap the responsive app with Capacitor/React Native if app-store distribution is required. |
| Online payments / billing integration | Not implemented | Billing & Payments is only a queue service category, not a payment gateway integration. | Add a sandboxed payment step if required. |
| Multi-branch / multi-tenant support | Not implemented | Single organisation, single service catalogue, single business day concept (`CURDATE()`/configured timezone). | Add branch/organisation scoping, per-branch time zones and branding. |
| Password reset, MFA, audit-log export, bulk import | Not implemented | Existing auth supports password change and session/device revocation but not self-service reset or second factors. Reports cover operational datasets but not global audit-log export. | Add email reset tokens, optional MFA, audit export and validated imports. |
| Stricter CSP / WAF / automated backup | Not implemented in-app | Helmet defaults and external TLS termination are used; backups and WAF are operational responsibilities. | Define deployment-specific CSP, backup automation, monitoring and reverse-proxy protections. |

---

## 2. Technical and Scaling Limitations

| Topic | Limitation | Impact |
|---|---|---|
| **Single-instance realtime** | Socket.IO state is in-process; there is no Redis adapter or sticky-session setup. | Horizontal API scaling would split rooms/broadcasts; run one Node instance or add a Socket.IO adapter. |
| **Process-local rate limiting** | Login/QR rate limits use in-memory stores (`express-rate-limit`). | Limits reset on restart and are not shared across instances. Use a shared Redis/storage-backed limiter before scaling out. |
| **Analytics computation** | All metrics are computed with live SQL on each request; there is no rollup/cache layer. | Acceptable for the course dataset; large historical datasets would increase dashboard/export latency. |
| **CSV report generation** | Rows are loaded and CSV is built in memory before sending. | Very large exports could pressure server memory; stream rows for production-scale data. |
| **Contextual data / time zone** | Queue days rely on MySQL server local `CURDATE()` and configured business offset/formatting; timestamps are server-local DATETIME values. | Multi-region deployments would need UTC storage and explicit per-branch time calculations. |
| **Token/counter retention** | Tokens are never deleted; services/users/counters are deactivated when referenced. | Historical tables grow indefinitely; add retention/archival policies. |
| **In-memory access tokens** | The client keeps access tokens in memory and renews through the refresh cookie; refresh tokens are stored hashed with rotation/reuse detection. | Normal browser reload triggers refresh; non-browser clients must implement refresh handling. |
| **PWA scope** | The service worker caches only the public app shell, manifest/icons and hashed `/assets/` files. It never caches API responses, Socket.IO traffic, authenticated requests or JSON. | The app is not usable offline for live queue data or mutations; network is required for realtime/data. |
| **PWA registration** | Service worker registration occurs only in production builds (`import.meta.env.PROD`). | Development/E2E runs intentionally do not register the SW to keep test runs deterministic; installability must be tested against a production build/served site. |
| **Background sync / push** | PWA has no background sync, periodic sync or Web Push notifications. | Notifications remain in-app while the page/socket is active. |
| **QR realtime / camera** | Camera scanning depends on `getUserMedia` and a secure context (HTTPS or localhost), and falls back to manual reference entry. Real physical camera behavior is device/browser dependent. | Real hardware scanning and permission flows remain a manual verification item (see §4). |
| **Single-queue day assumption** | Filters and queue state are anchored to the current business day; historical tokens are visible but staff operational actions target today's active queue. | Older tokens cannot be called or scanned; this is intentional lifecycle behavior. |

---

## 3. Security / Operational Notes

- Seed demo credentials (`admin@queueease.local` etc.) are public for the academic demo and **must be changed or removed** before any real deployment.
- Signed QR references are short-lived bearer-style values (max TTL 86400 seconds); staff must only scan references presented by the customer. The old `GET /api/public/qr/validate` route stays removed and references are never put in URLs/query strings.
- The anonymous `/public-display` namespace and `/api/public/queue-display` expose only token labels, counter names, queue statuses and counts; they deliberately contain no customer names, contact details, token IDs, feedback or notes.
- The public display board and `/api/public/queue-display` are intentionally available without login so waiting-area screens can show queue status; do not add customer-linked fields to that payload.
- Access tokens and refresh cookies rely on HTTPS and `COOKIE_SECURE=true` in production; TLS is terminated outside the app.
- No formal penetration test, WAF/DDoS protection or third-party accessibility certification has been performed.
- Real camera scanning on physical devices, Docker runtime deployment and horizontal scaling were not validated by automated tests in this sprint. Browser tests use Chromium with mocked camera permissions where needed.

---

## 4. Verification Gaps

| Item | Status |
|---|---|
| Backend integration tests, client unit tests, lint, production build, targeted Playwright suites | Executed; see `docs/FINAL_TEST_REPORT.md` for exact results and timestamps. |
| Full Playwright E2E suite | See `docs/FINAL_TEST_REPORT.md` for the executed outcome of the full run. Individual suites can be affected by shared demo/test data order and environment timing; rerun evidence is recorded there. |
| Real camera hardware scanning | Not verifiable in headless CI; camera failures/permission paths and manual fallback are covered by unit/E2E mocks. |
| Docker Compose runtime | Not executed in this sprint's verification; configuration is documented in `README.md`/deployment docs. |
| Formal accessibility audit (axe/screen reader) | New controls have semantic labels, keyboard focus styles and live regions, but no certified audit was run. |
| Load/soak testing | Existing functional/concurrency conflict tests pass; no large-scale throughput benchmark was run. |
| Dependency audit | Fixed during final verification: lockfile resolution moved `axios` `1.21.1` → `1.23.0` (removed `proxy-from-env`); final `npm audit --omit=dev` reported **0 vulnerabilities**. Details in `docs/FINAL_TEST_REPORT.md`. |

---

## 5. Summary

The final sprint completes the requested remaining features: per-completed-token customer feedback, an anonymous public queue display with live updates and no PII, installable PWA assets with a conservative service worker that never caches sensitive/authenticated traffic, and enriched database-driven analytics and CSV reports. Appointments remain deliberately deferred and documented, while the core token lifecycle, staff workflow, QR scanning system, RBAC, realtime authenticated channels and security controls remain intact.
