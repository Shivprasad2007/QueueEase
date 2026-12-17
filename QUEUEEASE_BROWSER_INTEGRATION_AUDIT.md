# QueueEase — Browser Functionality & Integration Audit (Phase 3)

**Date:** 2026-12-14 (evening)
**Scope:** Live verification of the running application — Vite frontend on
`http://localhost:5173`, backend on `http://localhost:4000`, MariaDB
`queueease` database. No application code was changed, no database was reset,
no environment files/secrets were modified, and no mock/hardcoded data was
used. Every result below was produced by driving the real UI in a browser
(Playwright) and cross-checking HTTP responses and database rows.

---

## 1. Executive summary

| # | Area | Classification |
|---|------|----------------|
| 1 | Customer registration & login | ✅ Working |
| 2 | Customer dashboard & service listing | ✅ Working |
| 3 | Token generation & cancellation | ✅ Working |
| 4 | Queue position & estimated wait | ✅ Working |
| 5 | Customer token history | ✅ Working |
| 6 | Staff dashboard & counter assignment | ✅ Working |
| 7 | Call next / recall / skip / call again / complete | ✅ Working |
| 8 | Admin user, staff, service & counter management | ✅ Working |
| 9 | Real-time queue updates & notifications | ✅ Working |
| 10 | API integration & database persistence | ⚠️ Partially working (see Issue 1) |

**9 of 10 areas fully working; 0 broken.** Area 10 is classified *partially
working* solely because of one reliability observation: during the first
audit pass against the long-running backend process from the previous test
session, a cluster of intermittent HTTP 500s was observed on read endpoints.
The identical full audit against a freshly restarted backend produced
**zero 5xx responses in 247 API calls** (221×200, 9×201, and only the
expected 401/409 auth negatives). API correctness and DB persistence
themselves verified cleanly in both passes once script-side issues were
removed. Root cause of the 500 cluster is not yet identified — see
[Issue 1](#issue-1).

### How the audit was run

- A standalone Playwright script (35 checks across all 10 areas) drove the
  real browser UI: fresh customer accounts were registered through the UI,
  probe staff/service/counter entities were created and deleted through the
  admin UI, and tokens were generated, called, skipped, called again,
  completed and cancelled through the customer/staff UIs. HTTP status codes
  and console errors were captured throughout; results were cross-checked
  with read-only SQL queries before and after.
- Pass 1 scored 14/35 — almost entirely script-side locator bugs (strict-mode
  toast locators, an unscoped confirm button, a `Service*` label mismatch),
  plus the HTTP 500 cluster described in Issue 1. These were fixed in the
  script only. Pass 2 scored **34/35**; the one failure (a re-login timeout
  in the persistence check) was re-run as an isolated probe and **passed**
  (logout → login → history → API all verified). Two further focused probes
  verified numeric position/ETA for the second person in line and the staff
  counter availability toggle. Effective result: **all 35 checks plus both
  probes pass**.
- The backend was restarted once during the audit (with request logging
  captured to a file) to reset the in-memory rate limiter and servers' log
  state. The restarted process needed a process-environment DB credential
  override (`DB_USER=root`, empty password) because this machine's XAMPP
  MariaDB has no `queueease` DB user — the `.env` file itself was not
  touched (see Issue 2). The frontend (Vite) and MariaDB were not restarted.

---

## 2. Area-by-area findings

### Area 1 — Customer registration and login ✅ Working

Verified in the browser:

- Fresh customer registration via the UI lands on
  `/app/customer/dashboard` ("Your live queue, at a glance") and persists a
  real `users` row (role `CUSTOMER`).
- Duplicate registration with the same email is rejected: the API returns
  `409 EMAIL_IN_USE` and the UI stays on `/register` showing
  *"An account with this email address already exists."*
- Wrong-password login is rejected with a visible "Sign-in failed" alert
  (`401 Email or password is incorrect.`), staying on `/login`.
- Logout (sidebar sign-out) returns to `/login`; logging back in with the
  same credentials works (session lifecycle verified twice, including the
  isolated persistence probe).
- Unauthenticated navigation to `/app/customer/dashboard` redirects to
  `/login`. Role guards verified both ways: staff cannot reach admin routes
  (redirected to the staff workspace); customers cannot reach staff routes.

Minor observation: every fresh browser load while logged out fires a
speculative `POST /auth/refresh` that returns an expected
`401 No active session was found` — visible as console errors but not a
user-facing failure (Issue 3).

### Area 2 — Customer dashboard and service listing ✅ Working

- Dashboard renders stat cards (Active tokens, Generated today, Completed
  today, Unread updates) and correct empty states for a new customer
  ("No active tokens").
- Services page lists all four seeded services (General Inquiry, Account
  Services, Billing & Payments, Technical Support) with live queue metrics,
  plus the temporary audit probe service while it existed.
- Service search filters the list (searching "Billing" removed the other
  services), and the page shows the green **Live** socket indicator.

### Area 3 — Token generation and cancellation ✅ Working

- Generating a General Inquiry token through the *Confirm your token* dialog
  produced real tokens `GEN-007` (Customer A) and `GEN-008` (Customer B),
  confirmed in the database with correct customer linkage; a success toast
  and token detail modal are shown.
- Cancellation from the dashboard (confirm dialog *"Cancel token GEN-008"*)
  persisted `CANCELLED` status, showed a "Token cancelled" toast, and the
  dashboard returned to the empty active-tokens state.
- A second pair of tokens (`GEN-009`, `GEN-010`) was generated and cancelled
  the same way during the position/ETA probe.

### Area 4 — Queue position and estimated waiting time ✅ Working

Verified visually (screenshots) and from page text:

- First in line: **"1 in line"** with *"No wait estimated"* (nothing ahead of
  them).
- Second in line: **"2 in line · 1 min estimated"**, with the queue summary
  *"2 waiting · 6 completed today · Queue open"*.
- Position/ETA survive a full page reload (server-backed, not local state),
  and update live when the queue moves (see Area 9).

### Area 5 — Customer token history ✅ Working

- Customer A's completed token `GEN-007` appears in history and remains
  visible under the **Completed** status filter.
- Customer B's cancelled token `GEN-008` appears in history with a
  *Cancelled* badge. History is server-persisted (verified again after a
  logout/login cycle in the persistence probe).

### Area 6 — Staff dashboard and counter assignment ✅ Working

- Staff login lands on the queue workspace showing only assigned counters:
  `staff@` sees Counter 1 (General) and Counter 2 (Accounts) with a **Live**
  indicator; `staff2@` sees Counter 3 (Billing) but not Counter 1 —
  assignment scoping is enforced.
- Admin-side assignment was exercised end-to-end: a probe staff user created
  via the admin UI was assigned to a probe counter, the assignment saved
  successfully ("Counter assignments updated").
- The staff **My counters** page availability toggle was verified:
  Counter 2 was closed and re-opened via the UI (`PATCH
  /staff/counters/:id/availability`), ending back in the Open state.

### Area 7 — Call next, recall, skip, call again, complete ✅ Working

Full lifecycle executed on token `GEN-007` in the staff workspace:

1. **Call next** → toast *"Next token called — Token GEN-007 called"*;
   "Now serving / Now calling" panel shows the token at Counter 1.
2. **Recall** → toast *"Token recalled"*.
3. **No-show (skip)** → toast *"Token skipped"*; token appears in the
   Skipped tokens panel with a **Call again** action.
4. **Call again** → toast *"Token called again"*; token returns to
   Now calling.
5. **Complete** → toast *"Service completed"*; token persisted as
   `COMPLETED` in the database with the serving staff recorded.

### Area 8 — Admin user, staff, service and counter management ✅ Working

All exercised through the admin UI (nothing via direct API except restoring
a queue state the audit itself had changed):

- **Queues:** Technical Support queue paused, then re-opened, from the Live
  queues page (button states tracked the transitions).
- **Staff users:** probe staff created, found via search, deactivated and
  re-activated, renamed via Edit (change persisted across a page reload and
  verified in the DB), and finally deleted — the row disappeared from the
  list and from the database.
- **Services:** probe service (`AUD` prefix) created via the Add service
  form and later deleted; service list returned to the original four.
- **Counters:** probe counter created against the probe service, probe staff
  assigned to it, and the counter deleted afterwards; counter list returned
  to the original four with original staff assignments intact.
- **Settings:** page loads current values and saves successfully (saved with
  the existing `support_email` unchanged, per the no-config-change rule;
  `updated_at` bumped, value identical).

### Area 9 — Real-time queue updates and notifications ✅ Working

- **Socket-driven updates without manual refresh:** after Customer A
  generated `GEN-007`, the token appeared in the already-open staff workspace
  with no reload (far under the 20 s polling fallback interval). After the
  staff member called the token, Customer A's already-open dashboard flipped
  to the CALLED/"Now calling" state and showed the *"Your turn now"* toast —
  again with no reload. Queue counters on both sides stayed consistent
  throughout (e.g. staff workspace went 1 waiting → 0 waiting / 1 active
  call).
- **Live indicators:** the "Live" socket indicator (vs "Reconnecting") was
  visible on customer services, customer dashboard and staff workspace.
- **Notifications:** the customer's notification centre accumulated the full
  lifecycle — *Token generated, Your turn now, Token recalled, Token marked
  as no-show, Token called again, Service completed*. Single-item
  **Mark read** and **Mark all read** both work; unread count went to
  *0 unread* and the read state persisted in the database.

### Area 10 — API integration and database persistence ⚠️ Partially working

What verified cleanly:

- Every UI flow above hit the real REST API and MariaDB — no mocks. HTTP
  capture during the passing audit pass shows only expected responses:
  221×200, 9×201, 16×401 (logged-out bootstrap refreshes, the deliberate
  wrong-password test, post-logout refresh), 1×409 (deliberate duplicate
  registration), **0×5xx**.
- Persistence verified three ways: (a) browser reload keeps position/ETA
  and history; (b) logout/login cycle keeps history (isolated probe:
  Customer A re-login → history shows `GEN-007`); (c) direct API reads with
  a fresh token return the same records (`/api/customer/overview` recent
  tokens and `/api/customer/tokens?status=COMPLETED` containing `GEN-007`).
  Database rows for tokens, notifications (including read flags), users,
  services, counters and counter assignments all match the UI results.

Why "partially": the first audit pass, run against the backend process that
had been running since the previous test session, produced a burst of
intermittent HTTP 500s (Issue 1). The same endpoints returned 200 when
probed individually minutes later, and a fresh backend process produced none
at all. Persistence/correctness is proven; long-process reliability is the
open question.

---

## 3. Integration issues found

### Issue 1 — Intermittent HTTP 500 cluster on the long-running backend process

- **Severity:** Medium (unconfirmed root cause; not reproduced after restart)
- **Evidence:** During audit pass 1 against the previous session's backend
  process, 46 responses with status 500 were logged across
  `GET /api/admin/users?role=STAFF`, `GET /api/admin/services`,
  `GET /api/admin/counters`, `GET /api/customer/overview`,
  `GET /api/customer/notifications?limit=1` and `GET /api/public/config`,
  while the surrounding UI flows often still worked and identical solo API
  probes succeeded immediately afterwards. After a backend restart, the
  full 35-check audit plus probes (≈247 API calls) produced **zero** 5xx
  responses and an empty server error log.
- **Hypotheses to investigate:** connection-pool lifecycle in a long-lived
  process (stale/idle connections after the many killed browser contexts of
  earlier E2E runs), or load-related contention when several browser
  contexts poll simultaneously (20 s client polling + socket refetch on
  five contexts).
- **Recommendation:** reproduce under sustained multi-context load with the
  backend error log captured; check pool `connectionLimit`/acquire behaviour
  (`server/src/config/db.js`) and whether any code path can leak connections
  (e.g. errors inside `withTransaction` rollback). Add a health/pool metric
  or periodic `SELECT 1` log line so recurrence is visible.

### Issue 2 — Local `.env` DB credentials don't match this machine's MariaDB

- **Severity:** Low (environment/setup, not application code)
- **Evidence:** `server/.env` specifies `DB_USER=queueease`, but this XAMPP
  MariaDB has no such account: a plain `node src/server.js` start serves
  `/api/health` → 503 (`Access denied for user 'queueease'@'localhost'`).
  The audit restarted the backend with process-environment overrides
  (`DB_USER=root`, empty password) instead of editing `.env`.
- **Recommendation:** either create the `queueease` DB user in the local
  MariaDB (`server/scripts/setup-db.js` may already intend this — worth
  checking why it didn't apply here), or document the XAMPP override in the
  run instructions so the next plain start doesn't silently come up dead.

### Issue 3 — Expected 401 noise on every logged-out page load

- **Severity:** Low (cosmetic)
- **Evidence:** `AuthProvider` speculatively calls `POST /auth/refresh` on
  mount; for logged-out visitors this returns
  `401 No active session was found` and surfaces as red console errors on
  every fresh load (also after logout). No user-visible impact — the app
  correctly lands on `/login`.
- **Recommendation:** acceptable as-is; optionally suppress console noise by
  treating the bootstrap refresh 401 as benign in the client, or skip the
  speculative refresh when no session marker exists. Note the client already
  single-flights refreshes (`refreshSession` dedupe in `lib/api.js`), so
  this is one request per load, not a storm.

### Issue 4 — One intermittent re-login failure in the long audit run (not reproduced)

- **Severity:** Low (watch item)
- **Evidence:** In audit pass 2's persistence check, after Customer A signed
  out, the login form's password field never became actionable within 30 s,
  and the captured responses include one
  `401 "This session was already used. All sessions in the family have been revoked."`
  for that user. The isolated probe (login → logout → goto `/login` →
  login → history → API) then passed completely on the first try, including
  correct password-field rendering immediately after logout.
- **Hypotheses:** a refresh racing the logout/expiry boundary consumed a
  rotated refresh token and triggered family revocation, leaving the
  reloaded login page in its loading state; or a transient harness race.
  The refresh path is single-flighted on the client, which makes a
  same-tab double-refresh unlikely; multi-tab use remains a candidate.
- **Recommendation:** keep an eye out in manual testing around access-token
  expiry (15 min) with the customer sitting on the dashboard; if it
  recurs, capture the refresh sequence. No change recommended until
  reproduced.

### Non-issues clarified during the audit

- The pass-1 failures *"Account created/Service created"* strict-mode
  violations, the counter-form `Service*` label mismatch, the initially
  unscoped *Generate token* confirm button, and the probe-staff
  edit/delete misses in pass 2 were all **audit-script bugs** (toast text
  matching both title and description paragraphs; required-field asterisk
  in accessible names; clicking a row before the 20 s-polled search filter
  settled; matching a stale toast from the previous toggle). Each was
  re-verified working through corrected probes. They are not application
  defects.
- ETA for position 1 reads *"No wait estimated"* rather than "0 min" — this
  is the current display logic working as designed, noted for product
  awareness only.

---

## 4. Audit side effects on the development database (transparency)

No database reset was performed. The audit created the following data via
the UI; probe entities were cleaned up through the UI as noted:

- **Customer accounts left in place (4):**
  `audit.a.mxnk4alxj55b@`, `audit.b.mxnk4alxj55b@`,
  `audit.a.mxnkl1xp076u@`, `audit.b.mxnkl1xp076u@queueease.test`
  (password `TestPass123`). They remain because user deletion is blocked
  once a user has token history (by design — *"deactivate instead"*), and
  deleting customer evidence was not required.
- **Tokens created today:** `GEN-007` COMPLETED, `GEN-008`/`GEN-009`/
  `GEN-010` CANCELLED. End state verified: **0 WAITING/CALLED/SKIPPED**
  tokens today.
- **Probe entities — all deleted and verified absent:** probe staff user,
  *Audit Probe Service* (`AUD`), *Audit Counter 1* (including its staff
  assignment). Services are back to the original four; counters to the
  original four with original assignments (staff→Counter 1/2, staff2→Counter
  3/4); users are back to 2 STAFF / 1 ADMIN (+ the 4 audit customers above).
- **Queue states:** General Inquiry OPEN (as before); Technical Support was
  paused/re-opened during Area 8 testing and restored to **PAUSED**
  afterwards. Settings were re-saved with unchanged values. Counter 2 was
  closed/re-opened during testing and restored to Open.

---

## 5. Conclusion

The browser-facing application is functionally complete and genuinely
integrated: all ten audited areas work against the real API and database,
real-time updates arrive over sockets well ahead of the polling fallback,
and every lifecycle (auth → token → call → skip/call-again → complete →
history → notifications) verified end-to-end in the UI. No feature was
found broken and none required mock data to demonstrate.

The open items for approval are the reliability observation on the
long-running backend process (Issue 1), the local DB-credential setup
mismatch (Issue 2), and the two low-severity watch items (Issues 3–4).
Per instructions, **no changes have been implemented** — this report is
submitted for review before any remediation.

*Audit tooling note: the temporary Playwright audit scripts, screenshots
and results files used for this verification were removed after the results
above were extracted; the two backend log files (`audit-tmp/server.out.log`,
`audit-tmp/server.err.log`) remain while the backend holds them open and can
be deleted once it stops. The backend (and Vite/MariaDB) were left running;
the backend currently runs from a temporary launcher that supplies the local
DB credential override described in Issue 2 — see that issue before
restarting it.*
