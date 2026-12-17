# KILO_REVIEW.md — Independent Review of QueueEase

## 1. UML understanding
OpenCode's docs correctly identify all seven diagrams and the collaboration/deployment discrepancy. The five-state token model is the correct UML-consistent resolution; rejecting SERVING/NO_SHOW is sound.

## 2. Missing functional requirements
- No password reset / MFA.
- No scheduled reminders or no-show follow-up.
- No appointments/booking, multi-branch, kiosk/QR, payments.
- No global audit export, bulk import.
These are documented limitations, not hidden gaps.

## 3. Incorrect assumptions
- Queue day uses MySQL server local CURDATE(); multi-timezone deployments would be inconsistent.
- Native mobile app is represented by responsive web.
- External notification gateway replaced by in-app notifications.
- Admin/staff split refined from single Admin (Staff) actor; acceptable.

## 4. Frontend/backend architecture
- Layered Express (routes/controllers/services) is appropriate.
- Socket.IO JWT handshake is appropriate.
- Frontend React/Vite with context providers is coherent.
- Potential issue: JWT in localStorage (XSS exposure).
- No refresh token rotation/revocation.

## 5. Database design
- Strong: generated active_guard enforces one active token per customer per queue; transactions + row locks; audit history.
- Risk: schema evolution via schema.sql only; no versioned migrations.
- Risk: date/timezone server-local.

## 6. Security problems
- JWT stored in localStorage; no CSP beyond Helmet defaults.
- No refresh-token revocation; stolen token valid until expiry.
- Demo credentials public.
- Rate limiting in-memory per process.
- Account enumeration on registration.

## 7. Reduce development time
- Reuse existing modules; avoid rewriting.
- Add CI and Docker Compose early.
- Implement PWA before native app.
- Use notification adapter interface for future gateways.

## 8. Performance/integration issues
- Single Node process owns Socket.IO state; horizontal scaling needs Redis adapter.
- Polling fallback adds load.
- CSV/report generation in memory.
- No E2E/load tests.
- Analytics queries run live; caching may be needed at scale.

## Conclusion
Architecture is sound and UML-aligned. Main risks are security hardening and scalability, not correctness. Tests pass (36/36), build passes.
