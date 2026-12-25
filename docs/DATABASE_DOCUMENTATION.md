# QueueEase — Database Documentation

**Date:** 24 December 2026
**Database engine:** MySQL 8.0+ (validated on MySQL 8.4.13 LTS)
**Schema:** InnoDB, `utf8mb4` / `utf8mb4_unicode_ci`

---

## 1. Database Configuration

Create `server/.env` from `server/.env.example` and supply real values locally. Never commit `.env`, `.env.test`, dumps or credentials.

```dotenv
NODE_ENV=development
PORT=4000
CLIENT_ORIGIN=http://localhost:5173

DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=queueease
DB_USER=<application-db-user>
DB_PASSWORD=<application-db-password>

# Optional bootstrap/admin credentials used only by setup/scripts
DB_ADMIN_USER=<mysql-admin-user>
DB_ADMIN_PASSWORD=<mysql-admin-password>

JWT_SECRET=<at-least-32-random-characters>
QR_SECRET=<different-at-least-32-random-characters>
ACCESS_TOKEN_TTL=15m
REFRESH_TOKEN_TTL_DAYS=30
QR_TOKEN_TTL_SECONDS=300
QR_RATE_LIMIT_WINDOW_MS=900000
QR_RATE_LIMIT_MAX=60
BCRYPT_ROUNDS=10
BUSINESS_TIMEZONE_OFFSET=+05:30
```

`DB_NAME` must be a plain identifier (`[A-Za-z0-9_]+`). Test/reset tooling refuses non-test database names when `NODE_ENV=test`; the test database name must contain `test` (default `queueease_test` in `server/.env.test`).

Generate secrets locally instead of reusing example values, for example:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Use a different value for `JWT_SECRET` and `QR_SECRET`; startup validation rejects identical values.

---

## 2. Migration System

Executable migrations live in `server/db/migrations/` and are applied in filename order by `server/src/db/migrations.js` through:

```bash
npm run db:migrate          # apply pending migrations
npm run db:migrate:status   # show applied / pending / drift / missing-file
npm run db:setup            # create DB if needed, migrate, apply demo seed
npm run db:setup:minimal    # migrate, apply minimal settings-only seed
npm run db:reset            # destructive: drop/recreate + migrate + demo seed (guard rails apply)
```

### Migration governance

- **Version table:** `schema_migrations (version PK, checksum CHAR(64), applied_at, execution_ms)` created automatically by the runner.
- **Checksums:** SHA-256 of each SQL file is stored. A changed applied file is reported as `drift` and blocks migrations with an error; restore the original or add a new migration.
- **Locking:** `GET_LOCK('queueease_schema_migrations', 30)` serializes concurrent migration runners; pending files are re-read after acquiring the lock.
- **MySQL DDL:** DDL implicitly commits, so migrations are not wrapped in a single rollback transaction. Write new migrations idempotently (`CREATE TABLE IF NOT EXISTS`, guarded `ALTER`) and back up before destructive changes.
- **Never edit applied migrations.** Existing files `0001`–`0004` are treated as frozen; add `0005_...sql` for future schema changes.
- `server/db/schema.sql` is a readable reference snapshot of the schema; the migrations are authoritative at runtime.

### Applied migrations

| Version | File | Purpose | Key objects |
|---|---|---|---|
| `0001_baseline` | `0001_baseline.sql` | Initial domain schema | `users`, `services`, `queues`, `counters`, `counter_staff`, `tokens`, `token_history`, `notifications`, `system_settings` |
| `0002_refresh_tokens` | `0002_refresh_tokens.sql` | Rotating refresh-token sessions | `refresh_tokens` (hash-only tokens, families, expiry, revocation) |
| `0003_token_scans` | `0003_token_scans.sql` | QR scan audit and duplicate prevention | `token_scans` with `success_guard` generated uniqueness |
| `0004_token_feedback` | `0004_token_feedback.sql` | One post-completion feedback per token | `token_feedback` with unique `token_id`, rating check `1..5`, nullable comment |

Test setup output confirmed all four migrations apply cleanly (`Applied 4 pending migration(s)`, database ready with 13 base tables).

---

## 3. Table Inventory

Thirteen MySQL base tables exist at runtime: twelve reference tables documented below plus `schema_migrations` created by the migration runner.

### 3.1 `users`

| Column | Type / Constraints | Notes |
|---|---|---|
| `user_id` | `INT UNSIGNED AUTO_INCREMENT PK` | Internal identifier |
| `name` | `VARCHAR(100) NOT NULL` | Display name |
| `email` | `VARCHAR(190) NOT NULL UNIQUE` | Login identifier (`uq_users_email`) |
| `password_hash` | `VARCHAR(255) NOT NULL` | bcrypt hash; never returned by API |
| `phone` | `VARCHAR(20) NOT NULL`, `CHECK CHAR_LENGTH >= 7` | Contact number |
| `role` | `ENUM('CUSTOMER','STAFF','ADMIN') NOT NULL DEFAULT 'CUSTOMER'` | Role-based access control |
| `is_active` | `TINYINT(1) NOT NULL DEFAULT 1` | Deactivated users are blocked at login/auth |
| `created_at`, `updated_at` | `DATETIME` | Audit timestamps |

Indexes: `uq_users_email`, `idx_users_role`, `idx_users_active`.

### 3.2 `refresh_tokens`

| Column | Type / Constraints | Notes |
|---|---|---|
| `token_id` | `INT UNSIGNED AUTO_INCREMENT PK` | Row id |
| `user_id` | `INT UNSIGNED NOT NULL` FK → `users` ON DELETE CASCADE | Owner |
| `family_id` | `CHAR(36) NOT NULL` | Login session family UUID, also bound into access token `sid` claim |
| `token_hash` | `CHAR(64) NOT NULL UNIQUE` | SHA-256 of refresh token; raw value is never stored |
| `user_agent`, `ip_address` | `VARCHAR(255)` / `VARCHAR(64)`, defaults `''` | Device metadata for session list |
| `expires_at` | `DATETIME NOT NULL` | Expiry timestamp |
| `revoked_at` | `DATETIME NULL` | Revocation time; reuse revokes entire family |
| `replaced_by_hash` | `CHAR(64) NULL` | Rotation chain pointer |
| `created_at`, `last_used_at` | `DATETIME` | Lifecycle timestamps |

Indexes: `uq_refresh_tokens_hash`, `idx_refresh_tokens_family (family_id, revoked_at)`, `idx_refresh_tokens_user`, `idx_refresh_tokens_expiry`.

### 3.3 `services`

| Column | Type / Constraints | Notes |
|---|---|---|
| `service_id` | `INT UNSIGNED AUTO_INCREMENT PK` | |
| `service_name` | `VARCHAR(120) NOT NULL UNIQUE` | Display name |
| `description` | `TEXT NOT NULL` | Shown to customers/admin |
| `prefix` | `VARCHAR(4) NOT NULL UNIQUE` | Token label prefix (e.g. `GEN`) |
| `avg_service_minutes` | `SMALLINT UNSIGNED NOT NULL DEFAULT 5`, `CHECK BETWEEN 1 AND 240` | Used for wait estimates |
| `is_active` | `TINYINT(1) NOT NULL DEFAULT 1` | Inactive services are hidden/blocked for new tokens and QR eligibility |
| `created_at`, `updated_at` | `DATETIME` | |

### 3.4 `queues`

One queue per service per calendar day.

| Column | Type / Constraints | Notes |
|---|---|---|
| `queue_id` | `INT UNSIGNED AUTO_INCREMENT PK` | |
| `service_id` | `INT UNSIGNED NOT NULL` FK → `services` ON UPDATE CASCADE ON DELETE RESTRICT | |
| `queue_date` | `DATE NOT NULL` | Business day (`CURDATE()` based on DB/server time zone) |
| `status` | `ENUM('OPEN','PAUSED','CLOSED') NOT NULL DEFAULT 'OPEN'` | Controls token generation and staff call-next |
| `created_at`, `updated_at` | `DATETIME` | |

Uniques/indexes: `uq_queues_service_date (service_id, queue_date)`, `idx_queues_date_status (queue_date, status)`.

### 3.5 `counters`

| Column | Type / Constraints | Notes |
|---|---|---|
| `counter_id` | `INT UNSIGNED AUTO_INCREMENT PK` | |
| `counter_name` | `VARCHAR(80) NOT NULL UNIQUE` | Display counter name |
| `service_id` | `INT UNSIGNED NOT NULL` FK → `services` ON UPDATE CASCADE ON DELETE RESTRICT | Counter belongs to one service |
| `is_available` | `TINYINT(1) NOT NULL DEFAULT 1` | Staff open/close availability |
| `is_active` | `TINYINT(1) NOT NULL DEFAULT 1` | Deactivated counters excluded from assignment/scanning |
| `created_at`, `updated_at` | `DATETIME` | |

### 3.6 `counter_staff`

Many-to-many staff assignment to counters.

| Column | Type / Constraints | Notes |
|---|---|---|
| `counter_id` | `INT UNSIGNED NOT NULL` FK → `counters` ON DELETE CASCADE | Composite PK |
| `staff_id` | `INT UNSIGNED NOT NULL` FK → `users` ON DELETE CASCADE | Composite PK |
| `assigned_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | |

Index: `idx_counter_staff_staff (staff_id)`.

### 3.7 `tokens`

Core queue entity with exactly five lifecycle states.

| Column | Type / Constraints | Notes |
|---|---|---|
| `token_id` | `INT UNSIGNED AUTO_INCREMENT PK` | |
| `queue_id` | `INT UNSIGNED NOT NULL` FK → `queues` ON DELETE RESTRICT | |
| `token_number` | `INT UNSIGNED NOT NULL`, `CHECK >= 1` | Sequential within queue |
| `token_label` | `VARCHAR(12) NOT NULL` | Display label (prefix-number); unique per `(queue_id, token_number)` |
| `customer_id` | `INT UNSIGNED NOT NULL` FK → `users` ON DELETE RESTRICT | Token owner |
| `status` | `ENUM('WAITING','CALLED','COMPLETED','CANCELLED','SKIPPED') NOT NULL DEFAULT 'WAITING'` | `CALLED` = being served/announced; `SKIPPED` = no-show |
| `created_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | |
| `called_at`, `last_called_at` | `DATETIME NULL` | First call / latest call or recall |
| `completed_at`, `cancelled_at`, `skipped_at` | `DATETIME NULL` | State timestamps |
| `called_by` | `INT UNSIGNED NULL` FK → `users` ON DELETE SET NULL | Staff member |
| `serving_counter_id` | `INT UNSIGNED NULL` FK → `counters` ON DELETE SET NULL | Assigned/called counter |
| `active_guard` | Generated stored `INT UNSIGNED NULL` | `customer_id` while status is `WAITING`/`CALLED`, else `NULL` |

Key constraints:
- `uq_tokens_queue_number (queue_id, token_number)` — unique token numbers per queue.
- `uq_tokens_queue_active_customer (queue_id, active_guard)` — prevents a customer holding more than one active (`WAITING` or `CALLED`) token per queue.
- `idx_tokens_queue_status_number`, `idx_tokens_customer_created`, `idx_tokens_counter_status`, `idx_tokens_created`.

### 3.8 `token_history`

Audit trail of every accepted token transition.

| Column | Type / Constraints | Notes |
|---|---|---|
| `history_id` | `BIGINT UNSIGNED AUTO_INCREMENT PK` | |
| `token_id` | `INT UNSIGNED NOT NULL` FK → `tokens` ON DELETE CASCADE | |
| `from_status`, `to_status` | `ENUM(...)` (`from` nullable) | Five-state transitions |
| `action` | `VARCHAR(40) NOT NULL` | Action identifier |
| `performed_by` | `INT UNSIGNED NULL` FK → `users` ON DELETE SET NULL | Actor (customer/staff/system) |
| `notes` | `VARCHAR(255) NULL` | Human-readable detail |
| `created_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | |

### 3.9 `notifications`

In-app notifications (persisted, delivered via authenticated Socket.IO).

| Column | Type / Constraints | Notes |
|---|---|---|
| `notification_id` | `BIGINT UNSIGNED AUTO_INCREMENT PK` | |
| `user_id` | `INT UNSIGNED NOT NULL` FK → `users` ON DELETE CASCADE | Recipient |
| `token_id` | `INT UNSIGNED NULL` FK → `tokens` ON DELETE SET NULL | Optional related token |
| `title` | `VARCHAR(120) NOT NULL` | |
| `message` | `VARCHAR(500) NOT NULL` | |
| `type` | `ENUM('TOKEN','QUEUE','SYSTEM') NOT NULL DEFAULT 'TOKEN'` | |
| `is_read` | `TINYINT(1) NOT NULL DEFAULT 0` | Unread count / mark read |
| `sent_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | |
| `read_at` | `DATETIME NULL` | |

Indexes: `idx_notifications_user_read (user_id, is_read, sent_at)`, `idx_notifications_token`.

### 3.10 `token_scans`

QR scan audit with duplicate/concurrency protection.

| Column | Type / Constraints | Notes |
|---|---|---|
| `scan_id` | `BIGINT UNSIGNED AUTO_INCREMENT PK` | |
| `token_id` | `INT UNSIGNED NOT NULL` FK → `tokens` ON DELETE CASCADE | |
| `scanned_by` | `INT UNSIGNED NOT NULL` FK → `users` ON DELETE CASCADE | Staff account |
| `nonce` | `CHAR(32) NULL` | QR payload nonce |
| `result` | `ENUM('SUCCESS','FAILURE') NOT NULL` | Both failures and successes are logged |
| `failure_reason` | `VARCHAR(64) NULL` | Diagnostic reason code |
| `scanned_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | |
| `success_guard` | Generated stored `TINYINT UNSIGNED NULL` | `1` only for `SUCCESS`, else `NULL` |

Uniques: `uq_token_scans_success_token (token_id, success_guard)` allows at most one successful scan per token; `uq_token_scans_success_nonce (nonce, success_guard)` blocks replay of a successful nonce while allowing repeated failures. Service-layer row locks (`FOR UPDATE`) serialize concurrent scans.

### 3.11 `token_feedback`

One customer rating/comment per completed token.

| Column | Type / Constraints | Notes |
|---|---|---|
| `feedback_id` | `BIGINT UNSIGNED AUTO_INCREMENT PK` | |
| `token_id` | `INT UNSIGNED NOT NULL UNIQUE` FK → `tokens` ON DELETE CASCADE | `uq_feedback_token` |
| `customer_id` | `INT UNSIGNED NOT NULL` FK → `users` ON DELETE RESTRICT | Owner must match token owner (service-enforced) |
| `rating` | `TINYINT UNSIGNED NOT NULL`, `CHECK BETWEEN 1 AND 5` | Star rating |
| `comment` | `VARCHAR(1000) NULL` | Optional, trimmed; whitespace becomes `NULL` |
| `created_at`, `updated_at` | `DATETIME` | |

Indexes: `idx_feedback_customer_created`, `idx_feedback_rating_created`, `idx_feedback_created`.

### 3.12 `system_settings`

Key/value runtime configuration edited by administrators.

| Column | Type / Constraints | Notes |
|---|---|---|
| `setting_key` | `VARCHAR(64) PK` | e.g. `system_name`, `support_email`, `allow_customer_cancel`, `queue_refresh_seconds` |
| `setting_value` | `VARCHAR(255) NOT NULL` | Stored value |
| `label`, `description` | `VARCHAR(120)` / `VARCHAR(255) NOT NULL` | Admin presentation |
| `updated_at` | `DATETIME` | |
| `updated_by` | `INT UNSIGNED NULL` FK → `users` ON DELETE SET NULL | Last editor |

### 3.13 `schema_migrations`

Runner-managed table (`version VARCHAR(191) PK`, `checksum CHAR(64)`, `applied_at DATETIME`, `execution_ms INT UNSIGNED`). Not present in `schema.sql` by design; created at first migration run.

---

## 4. Relationships and Invariants

```
users 1───* refresh_tokens
users 1───* tokens (customer_id)          users 1───* notifications
services 1───* queues                     services 1───* counters
services 1───* queues 1───* tokens        counters *───* users (counter_staff)
tokens 1───* token_history                tokens 1───* token_scans
tokens 1───1 token_feedback               tokens 1───* notifications (token_id, SET NULL)
users 1───* system_settings (updated_by)
```

Key invariants enforced by schema + transactional service layer:
1. **Five token states only:** `WAITING → CALLED → COMPLETED`, plus `WAITING → CANCELLED`, `CALLED → CANCELLED` (where permitted), `CALLED → SKIPPED` (no-show), and `SKIPPED → CALLED` (call again). Invalid transitions return HTTP `409`.
2. **One active token per customer per queue** via `active_guard` unique index, plus transaction row locks preventing double generation.
3. **FIFO ordering** by `token_number` within the current day's queue; call-next locks queue/token rows and checks queue/counter state.
4. **One successful QR scan per token** via `success_guard` unique index; concurrent scans serialize and the second returns `DUPLICATE_SCAN`.
5. **One feedback per token** via `uq_feedback_token`, with rating CHECK and completed-only/ownership rules enforced in `feedback.service.js`.
6. **Every accepted token transition writes a `token_history` row** inside the same transaction.
7. **Refresh tokens are stored only as hashes**; rotation/reuse revokes the family and invalidates access tokens bound to that session id.
8. **Token scan/queue/date eligibility** is centralized in `qr.eligibility.service.js` and shared by QR generation and staff scanning.

---

## 5. Seeds and Safe Operations

- **Demo seed (`server/db/seed.sql`):** creates demo admin/staff/customer accounts (intentionally public academic credentials — change/remove before any real deployment), four services (`GEN`, `ACC`, `BIL`, `TEC`), counters, staff assignments and default settings. Never deploy demo credentials publicly.
- **Minimal seed (`server/db/seed.minimal.sql`):** creates only default `system_settings` and no users/services/counters. Bootstrap an admin via `npm run db:create-admin` with `ADMIN_EMAIL`/`ADMIN_PASSWORD` supplied only in the local environment, then create services/counters through the admin API/UI.

Backup before schema changes:

```bash
mysqldump --single-transaction --routines --triggers -u <db-user> -p <db-name> > backup.sql
```

Restore only into a dedicated target database; never test destructive recovery against the development database. `npm run db:reset` is destructive and should be used only for disposable/demo environments or the guarded test database.

---

## 6. Reporting and Analytics Support

Analytics (`server/src/services/analytics.service.js`) and CSV exports (`report.service.js`) are computed directly from live tables with parameterized SQL and date filters:
- token counts by day/service/status/queue date;
- average wait (created → called) and average service time (called → completed);
- unique customers (`COUNT(DISTINCT customer_id)`);
- staff performance via `tokens.called_by`, status, and call/complete timestamps;
- feedback summary and distribution from `token_feedback`.

The schema indexes support these aggregations on course-scale datasets. For large production datasets, add pre-aggregated rollup tables or a cache layer and stream CSVs rather than building them fully in memory.
