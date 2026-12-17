# QueueEase — Database Design

**Engine:** MySQL 8.0+ / 8.4 LTS · **Schema:** `server/db/schema.sql` · **Seed:** `server/db/seed.sql`

---

## 1. Design goals

1. Preserve the UML entities and multiplicities.
2. Guarantee queue correctness under concurrent requests.
3. Keep an auditable history of every token transition.
4. Reset token numbering naturally each service day.
5. Allow safe deactivation instead of destructive deletion of referenced records.
6. Store only the five UML-approved token states.

---

## 2. Entity–relationship model

```mermaid
erDiagram
    USERS ||--o{ TOKENS : "generates (customer_id)"
    USERS ||--o{ TOKENS : "serves (called_by)"
    USERS ||--o{ COUNTER_STAFF : "assigned"
    COUNTERS ||--o{ COUNTER_STAFF : "staffed by"
    SERVICES ||--o{ COUNTERS : "has"
    SERVICES ||--o{ QUEUES : "opens daily"
    QUEUES ||--o{ TOKENS : "contains"
    COUNTERS ||--o{ TOKENS : "serves at"
    TOKENS ||--o{ TOKEN_HISTORY : "audited by"
    TOKENS ||--o{ NOTIFICATIONS : "triggers"
    USERS ||--o{ NOTIFICATIONS : "receives"
    USERS ||--o{ SYSTEM_SETTINGS : "updates"

    USERS {
        int user_id PK
        varchar name
        varchar email UK
        varchar password_hash
        varchar phone
        enum role
        tinyint is_active
        datetime created_at
        datetime updated_at
    }
    SERVICES {
        int service_id PK
        varchar service_name UK
        text description
        varchar prefix UK
        smallint avg_service_minutes
        tinyint is_active
        datetime created_at
        datetime updated_at
    }
    QUEUES {
        int queue_id PK
        int service_id FK
        date queue_date
        enum status
        datetime created_at
        datetime updated_at
    }
    COUNTERS {
        int counter_id PK
        varchar counter_name UK
        int service_id FK
        tinyint is_available
        tinyint is_active
        datetime created_at
        datetime updated_at
    }
    COUNTER_STAFF {
        int counter_id PK,FK
        int staff_id PK,FK
        datetime assigned_at
    }
    TOKENS {
        int token_id PK
        int queue_id FK
        int token_number
        varchar token_label
        int customer_id FK
        enum status
        datetime created_at
        datetime called_at
        datetime last_called_at
        datetime completed_at
        datetime cancelled_at
        datetime skipped_at
        int called_by FK
        int serving_counter_id FK
        int active_guard "generated"
    }
    TOKEN_HISTORY {
        bigint history_id PK
        int token_id FK
        enum from_status
        enum to_status
        varchar action
        int performed_by FK
        varchar notes
        datetime created_at
    }
    NOTIFICATIONS {
        bigint notification_id PK
        int user_id FK
        int token_id FK
        varchar title
        varchar message
        enum type
        tinyint is_read
        datetime sent_at
        datetime read_at
    }
    SYSTEM_SETTINGS {
        varchar setting_key PK
        varchar setting_value
        varchar label
        varchar description
        datetime updated_at
        int updated_by FK
    }
```

---

## 3. Tables

### 3.1 `users`

Single-table inheritance of UML `User` and `Admin`.

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `user_id` | `INT UNSIGNED` | PK, auto-increment | |
| `name` | `VARCHAR(100)` | NOT NULL | |
| `email` | `VARCHAR(190)` | NOT NULL, unique | Stored lowercase by validation |
| `password_hash` | `VARCHAR(255)` | NOT NULL | bcrypt; never selected by public APIs |
| `phone` | `VARCHAR(20)` | NOT NULL, `CHAR_LENGTH >= 7` | |
| `role` | `ENUM('CUSTOMER','STAFF','ADMIN')` | NOT NULL, default `CUSTOMER` | UML role discriminator |
| `is_active` | `TINYINT(1)` | NOT NULL, default 1 | Deactivation blocks login and API access |
| `created_at`, `updated_at` | `DATETIME` | defaults/auto-update | |

Indexes: `uq_users_email`, `idx_users_role`, `idx_users_active`.

### 3.2 `services`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `service_id` | `INT UNSIGNED` | PK | |
| `service_name` | `VARCHAR(120)` | NOT NULL, unique | |
| `description` | `TEXT` | NOT NULL | shown to customers |
| `prefix` | `VARCHAR(4)` | NOT NULL, unique, 2–4 letters via validation | token label prefix, e.g. `GEN` |
| `avg_service_minutes` | `SMALLINT UNSIGNED` | NOT NULL, default 5, `CHECK 1..240` | fallback handling time |
| `is_active` | `TINYINT(1)` | NOT NULL, default 1 | inactive services hidden from customers |
| timestamps | `DATETIME` | | |

### 3.3 `queues`

A **runtime row per service per day** — the central design decision behind daily token numbers.

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `queue_id` | `INT UNSIGNED` | PK | |
| `service_id` | `INT UNSIGNED` | FK → `services`, `ON DELETE RESTRICT` | |
| `queue_date` | `DATE` | NOT NULL | server local date |
| `status` | `ENUM('OPEN','PAUSED','CLOSED')` | NOT NULL, default `OPEN` | pause/close blocks new tokens and staff calls |
| timestamps | `DATETIME` | | |

Unique: `uq_queues_service_date (service_id, queue_date)`  
Index: `idx_queues_date_status (queue_date, status)`

### 3.4 `counters`

Long-lived workstations attached to one service.

| Column | Type | Constraints |
|--------|------|-------------|
| `counter_id` | `INT UNSIGNED` | PK |
| `counter_name` | `VARCHAR(80)` | NOT NULL, unique |
| `service_id` | `INT UNSIGNED` | FK → `services`, `ON DELETE RESTRICT` |
| `is_available` | `TINYINT(1)` | NOT NULL, default 1 |
| `is_active` | `TINYINT(1)` | NOT NULL, default 1 |
| timestamps | `DATETIME` | |

### 3.5 `counter_staff`

Many-to-many assignment between staff and counters.

| Column | Type | Constraints |
|--------|------|-------------|
| `counter_id` | `INT UNSIGNED` | PK part, FK → `counters`, `ON DELETE CASCADE` |
| `staff_id` | `INT UNSIGNED` | PK part, FK → `users`, `ON DELETE CASCADE` |
| `assigned_at` | `DATETIME` | default now |

Index: `idx_counter_staff_staff (staff_id)`.

Staff APIs reject counters that are not assigned to the authenticated staff member.

### 3.6 `tokens`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `token_id` | `INT UNSIGNED` | PK | |
| `queue_id` | `INT UNSIGNED` | FK → `queues`, `ON DELETE RESTRICT` | |
| `token_number` | `INT UNSIGNED` | NOT NULL, `CHECK >= 1` | sequential per queue/day |
| `token_label` | `VARCHAR(12)` | NOT NULL | e.g. `GEN-001` |
| `customer_id` | `INT UNSIGNED` | FK → `users`, `ON DELETE RESTRICT` | owner |
| `status` | `ENUM('WAITING','CALLED','COMPLETED','CANCELLED','SKIPPED')` | NOT NULL, default `WAITING` | exactly the UML enum |
| `created_at` | `DATETIME` | default now | generation time |
| `called_at` | `DATETIME` | null | first call time |
| `last_called_at` | `DATETIME` | null | most recent recall/announcement |
| `completed_at` | `DATETIME` | null | |
| `cancelled_at` | `DATETIME` | null | |
| `skipped_at` | `DATETIME` | null | |
| `called_by` | `INT UNSIGNED` | FK → `users`, `ON DELETE SET NULL` | staff who last served |
| `serving_counter_id` | `INT UNSIGNED` | FK → `counters`, `ON DELETE SET NULL` | counter association |
| `active_guard` | `INT UNSIGNED GENERATED ... STORED` | | see below |

Unique keys:

- `uq_tokens_queue_number (queue_id, token_number)`
- `uq_tokens_queue_active_customer (queue_id, active_guard)`

The generated column is:

```sql
active_guard INT UNSIGNED GENERATED ALWAYS AS (
  CASE WHEN status IN ('WAITING', 'CALLED') THEN customer_id ELSE NULL END
) STORED
```

Because MySQL unique indexes allow multiple `NULL`s, any number of completed/cancelled/skipped tokens can coexist, while at most **one** WAITING/CALLED token per customer per queue can exist. This enforces the “one active token per service” rule even under concurrent requests, independent of application code.

Indexes: `(queue_id, status, token_number)`, `(customer_id, created_at)`, `(serving_counter_id, status)`, `(created_at)`.

### 3.7 `token_history`

Append-only audit trail.

| Column | Type | Constraints |
|--------|------|-------------|
| `history_id` | `BIGINT UNSIGNED` | PK |
| `token_id` | `INT UNSIGNED` | FK → `tokens`, `ON DELETE CASCADE` |
| `from_status` | `ENUM(...)` nullable | null for generation |
| `to_status` | `ENUM(...)` | required |
| `action` | `VARCHAR(40)` | `GENERATED`, `CALLED`, `RECALLED`, `SKIPPED`, `COMPLETED`, `CANCELLED_BY_CUSTOMER`, `CANCELLED_BY_ADMIN`, `CALLED_AGAIN` |
| `performed_by` | `INT UNSIGNED` nullable | FK → `users`, `ON DELETE SET NULL` |
| `notes` | `VARCHAR(255)` nullable | readable description |
| `created_at` | `DATETIME` | default now |

Index: `idx_history_token_created (token_id, created_at)`.

### 3.8 `notifications`

| Column | Type | Constraints |
|--------|------|-------------|
| `notification_id` | `BIGINT UNSIGNED` | PK |
| `user_id` | `INT UNSIGNED` | FK → `users`, `ON DELETE CASCADE` |
| `token_id` | `INT UNSIGNED` nullable | FK → `tokens`, `ON DELETE SET NULL` |
| `title` | `VARCHAR(120)` | NOT NULL |
| `message` | `VARCHAR(500)` | NOT NULL |
| `type` | `ENUM('TOKEN','QUEUE','SYSTEM')` | default `TOKEN` |
| `is_read` | `TINYINT(1)` | default 0 |
| `sent_at` | `DATETIME` | default now |
| `read_at` | `DATETIME` nullable | |

Indexes: `(user_id, is_read, sent_at)`, `(token_id)`.

### 3.9 `system_settings`

Key/value runtime configuration with validation in `setting.service.js`.

| Key | Default | Validation |
|-----|---------|------------|
| `system_name` | `QueueEase` | 2–80 chars |
| `support_email` | `support@queueease.local` | e-mail format |
| `default_service_minutes` | `5` | 1–240 |
| `allow_customer_cancel` | `true` | `true`/`false` |
| `queue_refresh_seconds` | `20` | 5–300 |

| Column | Type | Constraints |
|--------|------|-------------|
| `setting_key` | `VARCHAR(64)` | PK |
| `setting_value` | `VARCHAR(255)` | NOT NULL |
| `label`, `description` | `VARCHAR` | NOT NULL |
| `updated_at` | `DATETIME` | auto-update |
| `updated_by` | `INT UNSIGNED` nullable | FK → `users`, `ON DELETE SET NULL` |

---

## 4. Deletion and retention policy

| Entity | Policy |
|--------|--------|
| User with token history or served tokens | Cannot be deleted; deactivate instead (`USER_HAS_HISTORY`) |
| Service with counters or queues | Cannot be deleted; deactivate instead (`SERVICE_IN_USE`) |
| Counter referenced by token history | Cannot be deleted; deactivate instead (`COUNTER_IN_USE`) |
| Token | Never hard-deleted by the application; history is retained |
| Notification | Cascades with its user; token reference becomes `NULL` if a token is removed |
| History | Cascades only if a token is removed |

This keeps operational history intact and avoids dangling reports.

---

## 5. Setup and reset

```bash
# from repository root
npm run db:setup      # CREATE DATABASE IF NOT EXISTS + schema + seed
npm run db:reset      # DROP DATABASE + recreate + schema + seed
```

`server/scripts/setup-db.js`:

1. Connects using `DB_ADMIN_USER` / `DB_ADMIN_PASSWORD` (falls back to the runtime user).
2. Optionally drops the database when `--reset` is passed.
3. Creates the database with `utf8mb4_unicode_ci`.
4. Creates/updates the runtime database user and grants access (when different from the admin user).
5. Applies `db/schema.sql`.
6. Applies `db/seed.sql` unless `--no-seed`.
7. Prints the final table count.

The test harness invokes the same script with `NODE_ENV=test` and `--reset`, guaranteeing a deterministic `queueease_test` database for every run.

---

## 6. Seed data summary

| Entity | Seeded values |
|--------|---------------|
| Users | 1 admin, 2 staff, 3 customers |
| Services | General Inquiry, Account Services, Billing & Payments, Technical Support |
| Counters | Counter 1 (GEN), Counter 2 (ACC), Counter 3 (BIL), Counter 4 (TEC) |
| Assignments | `staff` → Counters 1–2; `staff2` → Counters 3–4 |
| Settings | the five keys listed in §3.9 |
| Queues/tokens | none; generated at runtime so the demo starts clean |

Demo passwords are intentionally public for the academic demo and must be changed before deployment.

---

## 7. Time and numbering semantics

- `queue_date` is the MySQL server’s local `CURDATE()`.
- Token numbers restart at 1 for each new `(service_id, queue_date)` queue.
- `created_at`/audit timestamps use the server timezone; reports display them as stored.
- “Today” views (staff workspace, admin overview, analytics summary) filter on `queue_date = CURDATE()`.
- Analytics series are generated from local date keys, filling days with zero activity so charts remain continuous.

---

## 8. Query and integrity notes

- All runtime SQL uses parameter placeholders (`?`); no user input is concatenated.
- Multi-step mutations run in `withTransaction` with `SELECT … FOR UPDATE` on the queue/token/counter rows that decide the outcome.
- `mysql2` is configured with a connection pool; transactions acquire a dedicated connection and always release it.
- Counts and positions are computed from committed rows, never cached in memory.
- Report CSV headers are static strings; values are escaped (`"` doubled, commas/newlines quoted) and prefixed with a UTF-8 BOM for Excel compatibility.
