# QueueEase — Demo Guide

**Date:** 24 December 2026
**Audience:** College project demonstration / evaluator walkthrough
**Purpose:** Step-by-step script showing customer, staff, admin and public-display workflows using the real application and database.

> **Important:** The demo seed contains intentionally public academic demo credentials in `server/db/seed.sql`. Do not print or reuse real secrets. For any non-demo deployment use `seed.minimal.sql` and create a private admin account. This guide refers to demo account emails only; obtain their demo-only passwords from `server/db/seed.sql` (or create fresh accounts through registration/admin UI).

---

## 1. Before the Demo

### 1.1 Environment prerequisites

- Node.js 22.12+
- MySQL 8.0+
- Dependencies installed and local env configured (see `README.md` §4 / `.env.example`; use placeholders and real local values, never commit `.env`).

### 1.2 Start cleanly (safe local setup)

```bash
npm install
npm run db:setup        # create DB if needed, apply migrations 0001–0004, load demo seed
npm run dev             # API :4000 + Vite web app :5173
```

For a production-build check (also needed to register the PWA service worker):

```bash
npm run build
NODE_ENV=production npm start   # serves built client from :4000 (configure env first)
```

Open:
- Web app: `http://localhost:5173` (dev)
- API health: `http://localhost:4000/api/health`
- Public display board: `http://localhost:5173/queue-display`

### 1.3 Seeded demo data

- **Roles:** Admin, Staff (assigned to counters), Customer.
- **Demo accounts:** admin/staff/staff2/customer accounts listed in `server/db/seed.sql` with `@queueease.local` emails; passwords are demo-only values in that seed file. Customer self-registration also works.
- **Services & queues:** General Inquiry (`GEN`), Account Services (`ACC`), Billing & Payments (`BIL`), Technical Support (`TEC`); seeded counters 1–4 with staff assignments.
- **Settings:** default queue refresh, customer cancellation allowed, average handling time fallback.

---

## 2. Demo Script (approx. 12–18 minutes)

### Act 1 — Admin setup and live overview

1. **Log in as Admin** (`/login`) using the seeded admin email and demo-only password from `seed.sql`.
2. Open **Dashboard** (`/app/admin/dashboard`): show real DB-driven counts/cards.
3. Open **Live queues** (`/app/admin/queues`): open the General Inquiry queue if it is paused/closed.
4. Visit **Services** (`/app/admin/services`) and **Counters** (`/app/admin/counters`) to show management and staff assignments.
5. Mention admin-only **Tokens**, **Customers**, **Staff**, **Analytics**, **Feedback**, **Reports**, **Settings**.

### Act 2 — Customer registration, token and QR

1. Open a second browser profile/incognito window and **register a new customer** (`/register`) with your own test details.
2. Open **Services** (`/app/customer/services`): show service cards with live waiting count, average service time, estimated wait and queue status.
3. Select **General Inquiry** → **Generate token** → confirm. The token detail modal opens showing token number, service, position/estimated wait, generated time and **QR token** section.
4. Show **QR code**, **Download PNG**, expiry information and **Manual verification** → **Show manual code / Copy reference** (do not put the reference in a URL).
5. Close the modal; show **Overview** dashboard with active token, live position and notifications bell/unread updates.
6. Open **Token history** and **Notifications** pages to show filters/read actions.
7. Keep this customer session open for the staff step (or note token label).

### Act 3 — Staff counter workflow and QR scanning

1. In another browser profile, **log in as Staff** (`/login`; seeded staff account is assigned to General Inquiry and Accounts counters).
2. Open **Queue workspace** (`/app/staff/dashboard`): show assigned counters, waiting list, open/close counter availability and waiting counts.
3. Ensure the General Inquiry counter is open/available.
4. Click **Call next** to call the waiting token; show called token details, recall and skip/complete controls.
5. Demonstrate **Scan QR** (`/app/staff/scan`):
   - **Manual verification:** paste/copy the customer's manual reference and verify it. Show success token details (token number, service, queue position/status — no customer email/phone).
   - **Camera scanning:** if a camera/permission is available, start/stop scanner; if not, show clear permission/unavailable guidance and the manual fallback. (Mocked permission-denied path is verified by automated tests; physical camera scanning depends on device.)
   - **Duplicate prevention:** attempt the same reference again and show the duplicate rejection message.
6. Back on the workspace, **Complete** the called token (or recall/skip first to show no-show handling).
7. Point out the customer dashboard/notification updating live via Socket.IO.

### Act 4 — Customer feedback after completion

1. Switch back to the customer window. In **Token history**, find the `COMPLETED` token → **Rate / details**.
2. Submit a **5-star rating** and a short comment (one feedback per completed token is enforced).
3. Show the submitted feedback confirmation displayed read-only. Optionally attempt duplicate submission via another token/modal to show it cannot be submitted twice.
4. Log in as **Admin** → **Feedback** (`/app/admin/feedback`): show summary cards, rating distribution, search/rating/service filters and the new review with customer/token details.
5. Show **Analytics** (`/app/admin/analytics`) with period cards (Today/Week/Month), daily visitors/average-wait chart, busiest hour, service performance, staff performance and customer feedback summary.
6. Show **Reports** (`/app/admin/reports`): point out existing token/service/customer/staff exports plus new **Customer feedback**, **Staff performance** and **Daily summary** CSV cards; download one to show CSV export.

### Act 5 — Public queue display board (anonymous)

1. Open a fresh incognito window (no login) at `/queue-display`.
2. Show live totals, per-service lanes, **Now serving** token + counter, **Next up** tokens and counters, plus **Live** indicator.
3. Have staff cancel/call/complete a token or have customer cancel a waiting token; show the board updating without login.
4. Emphasize that only token labels/counter names/counts are shown — no customer names, emails, phones, token IDs, feedback or QR references appear. Resize browser/mobile view to demonstrate responsive layout.

### Act 6 — PWA and security highlights

1. In the **production build** served over `npm start`, show DevTools Application → Manifest (`QueueEase`, standalone, icons) and Service Worker registration (production only). Explain the service worker caches only public static shell/assets and never `/api`, `/socket.io`, authenticated/JSON or `no-store` responses.
2. Open browser network tab/Sources to note production registration; in dev mode (`npm run dev`) note service worker is intentionally not registered.
3. Briefly show README test evidence: backend integration tests, client unit tests, Playwright E2E, QR security fixes and final reports.

---

## 3. Optional Feature Checks

- **Skip / call again (no-show):** As Staff, call next → Skip (no-show) → Call again → Complete. Admin Analytics/Reports include skipped counts.
- **Queue pause/close:** As Admin, close a service queue; generation/scan for waiting tokens is rejected consistently with clear messages; reopen to continue.
- **QR expiry/regeneration:** QR display uses server expiry; expired codes are hidden/rejected and can be regenerated only while the token remains eligible.
- **Customer cancellation:** With customer cancellation enabled in settings, cancel a `WAITING` token from Overview/detail; dashboards and public display update live.

---

## 4. What Not to Claim in the Demo

- **Appointments, external SMS/email/push notifications, native apps, payments, multi-tenancy, password reset/MFA, priority queue and AI prediction** are not implemented; they are documented as deferred/future work in `docs/KNOWN_LIMITATIONS.md`.
- **Physical camera scanning** was not hardware-verified in automated tests; say so honestly and demonstrate manual reference verification / mocked error behavior if no camera is available.
- **Offline queue operation:** the PWA caches only a public static shell; live queue data requires network/API. Do not claim offline API/queue functionality.
- **Production readiness:** application is demonstration-ready for the college demo; production deployment needs TLS, secrets rotation, removing demo accounts, custom CSP, backups/monitoring and shared stores for horizontal scaling (see `docs/SECURITY_REVIEW.md`).

---

## 5. Recovery / Troubleshooting

| Symptom | Fix |
|---|---|
| API cannot connect / env invalid | Ensure `server/.env` exists with valid placeholders replaced locally (`DB_*`, `JWT_SECRET`, `QR_SECRET`); restart dev servers. |
| Database not initialized | Run `npm run db:setup` (adds migrations and demo seed). Use `npm run db:migrate` on existing DB. |
| Port in use | Stop existing dev process (Playwright refuses unknown servers on `:4000`); use configured ports consistently. |
| Staff cannot call next | Admin must open the service queue; staff must open the assigned counter; complete/recall/skip any active called token at that counter before calling next. |
| QR rejected | Check queue is open, service active, token is `WAITING`/`CALLED` for today and staff assigned to the token's service/counter; QR may have expired (regenerate). |
| Demo state messy | Use a disposable local database / `seed.minimal.sql` or `npm run db:reset` **only** on a non-production database you intend to reset. Never reset the development database if it contains data you need. |

---

## 6. Quick Verification Commands (Post-Demo)

```bash
npm run lint
$env:NODE_ENV='test'; npm test -w server
npm test -w client
npm run build -w client
npx playwright test
npm audit --omit=dev
```

See `docs/FINAL_TEST_REPORT.md` for the latest executed counts and outcomes.
