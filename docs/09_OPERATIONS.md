# QueueEase — Operations Guide

**Audience:** developer or operator running QueueEase  
**Scope:** database migrations, seed profiles, administrator bootstrap, containers, health checks, backup/restore and rollback  
**Related:** `docs/08_DEPLOYMENT_GUIDE.md`, `docs/RAILWAY_DEPLOYMENT.md`, `docs/DECISIONS.md`

---

## 1. Environments

| Environment | Database | Typical port | Seed profile | Purpose |
|-------------|----------|-------------:|--------------|---------|
| Development | `queueease` | 3307 local | Demo | Manual work and demonstration |
| Test | `queueease_test` | 3307 local / 3306 CI | Demo | Destructive integration tests |
| Container demo | `queueease` | 3306 inside Compose | Demo | Reproducible local stack |
| Hosted | Managed MySQL | 3306 private/internal | Minimal | Real use (app has no `DB_SSL`/`DATABASE_URL` option; use a private MySQL endpoint) |

The test harness refuses to run unless the database name contains `test`. Do not weaken that guard.

---

## 2. Local setup

```bash
npm install
cp server/.env.example server/.env
# edit server/.env, especially DB_PORT, DB_PASSWORD, JWT_SECRET and QR_SECRET
npm run db:setup
npm run dev
```

`db:setup` now:

1. creates the database if missing;
2. ensures the application user can access it;
3. applies pending migrations from `server/db/migrations`;
4. applies the selected seed profile.

---

## 3. Migrations

### 3.1 Commands

| Command | Purpose |
|---------|---------|
| `npm run db:migrate:status` | Show applied, pending, drifted or missing migrations |
| `npm run db:migrate` | Apply all pending migrations |
| `npm run db:setup` | Create/ensure the database, migrate, then apply the demo seed |
| `npm run db:setup:minimal` | Create/ensure the database, migrate, then apply the minimal seed |
| `npm run db:reset` | **Destructive:** drop, recreate, migrate and demo-seed the database |

### 3.2 Rules

1. `server/db/migrations/0001_baseline.sql` and `0002_refresh_tokens.sql` are **frozen**. Never edit an applied migration.
2. Every schema change is a new file named `NNNN_short_description.sql`.
3. The runner stores a SHA-256 checksum in `schema_migrations`. A changed applied file is reported as drift and blocks migration.
4. MySQL DDL auto-commits. A failed migration can leave partial changes, so:
   - keep migrations idempotent where practical;
   - take a backup before destructive changes;
   - test on a scratch database first.
5. The runner uses `GET_LOCK` so two processes cannot apply migrations simultaneously.
6. `schema.sql` is a readable reference snapshot, not the executable source of truth.

### 3.3 Verify a migration safely

```bash
# 1. Back up first
mysqldump -h 127.0.0.1 -P 3307 -u queueease_app -p queueease > queueease-before.sql

# 2. Check what is pending
npm run db:migrate:status

# 3. Apply
npm run db:migrate

# 4. Confirm
npm run db:migrate:status
npm test
```

For a completely isolated check, point `DB_NAME` at a scratch database containing `test` in its name and run `npm run db:setup:minimal`.

---

## 4. Seed profiles

### 4.1 Demo profile — `server/db/seed.sql`

Creates public demonstration accounts, four services, four counters, staff assignments and settings. It is intended for the academic demo only.

**Never deploy demo credentials to a public host.** Phase 7 of the roadmap removes or rotates them. When `NODE_ENV=production`, `server/scripts/setup-db.js` refuses the demo seed unless `ALLOW_DEMO_SEED=true` is explicitly set; the container entrypoint also requires that opt-in before seeding demo data. `--reset` is refused under `NODE_ENV=production`.

### 4.2 Minimal profile — `server/db/seed.minimal.sql`

Creates only runtime settings. No users, services or counters. Use it with the administrator bootstrap.

```bash
npm run db:setup:minimal
```

### 4.3 Administrator bootstrap

```bash
ADMIN_EMAIL=owner@example.com \
ADMIN_PASSWORD='a-strong-password-of-at-least-12-characters' \
ADMIN_NAME='Service Owner' \
ADMIN_PHONE='+91 90000 00000' \
npm run db:create-admin
```

The script:

- requires a valid e-mail and a password of at least 12 characters;
- hashes the password with the configured bcrypt cost;
- creates an `ADMIN` account, or updates an existing `ADMIN`;
- **refuses** to promote an existing customer or staff account.

After bootstrap, create services and counters through the admin UI.

---

## 5. Docker Compose

### 5.1 Files

| File | Purpose |
|------|---------|
| `Dockerfile` | Multi-stage client build + production server image |
| `docker-compose.yml` | MySQL 8.4 + application, health checks, named volume |
| `.dockerignore` | Keeps source control and generated files out of the image |
| `server/scripts/docker-entrypoint.sh` | Optional startup migration/seed, then the server |
| `deploy/nginx.conf` | Reverse-proxy/TLS sample |
| `deploy/.env.example` | Variables required by Compose |

### 5.2 Safe default start (no demo accounts)

```bash
cp deploy/.env.example .env
# edit .env: set strong passwords, JWT_SECRET and a different QR_SECRET
docker compose up --build
```

Open `http://localhost:4000`. MySQL is exposed on host port `3307`.

The default Compose settings are `RUN_DB_SETUP=true`, `SEED_PROFILE=minimal` and `ALLOW_DEMO_SEED=false`: the first start applies pending migrations and the settings-only seed, with no demo users and no database reset.

To load the public demo accounts into a disposable local stack, explicitly opt in through the root `.env`:

```dotenv
SEED_PROFILE=demo
ALLOW_DEMO_SEED=true
```

Never use `SEED_PROFILE=demo` / `ALLOW_DEMO_SEED=true` on a public host. For a production-style stack, set `RUN_DB_SETUP=false` (or keep `SEED_PROFILE=minimal` with `ALLOW_DEMO_SEED=false`):

```dotenv
RUN_DB_SETUP=false
SEED_PROFILE=minimal
ALLOW_DEMO_SEED=false
```

Then run migrations and bootstrap explicitly:

```bash
docker compose run --rm app node server/scripts/migrate.js
docker compose run --rm -e ADMIN_EMAIL=... -e ADMIN_PASSWORD=... app node server/scripts/create-admin.js
docker compose up -d
```

### 5.4 Health checks

| Endpoint | Meaning |
|----------|---------|
| `GET /api/health` | Process is alive and the database is reachable |
| `GET /api/ready` | Same check with readiness semantics for load balancers |

Compose marks the app healthy only when `/api/ready` returns HTTP 200.

> **Verification note:** the container assets are provided and reviewed, but Docker was not installed on the analysis machine. Run `docker compose up --build` on a Docker-capable machine before the release gate.

---

## 6. Reverse proxy

`deploy/nginx.conf` provides:

- HTTP to application proxying;
- WebSocket upgrade for `/socket.io/`;
- forwarded client/protocol headers;
- commented TLS certificate lines.

For a host-based Nginx, keep the upstream at `127.0.0.1:4000`. If Nginx runs as a Compose service, change it to `app:4000`.

Set `CLIENT_ORIGIN` to the public HTTPS origin. CORS and Socket.IO both use this value.

---

## 7. Graceful shutdown

The server handles `SIGINT` and `SIGTERM`:

1. stop accepting new connections;
2. close Socket.IO clients and the HTTP server;
3. close the MySQL pool;
4. exit `0`, or exit `1` after a 10-second forced-shutdown timeout.

Give the process manager a termination grace period of at least 15 seconds.

---

## 8. Business time zone

`BUSINESS_TIMEZONE_OFFSET` (default `+05:30`) is applied to every new MySQL pool connection. It controls:

- `CURDATE()` for the queue day;
- `NOW()` and `CURRENT_TIMESTAMP` defaults;
- analytics “today” and date-range boundaries.

Set it to the offset of the business location. Use a fixed offset, not an IANA name, because offset strings work without MySQL time-zone tables. If the location observes daylight saving, adjust the offset at the DST boundary or add a future enhancement for named zones.

Verify a connection:

```sql
SELECT @@session.time_zone, CURDATE(), NOW();
```

Expected: the configured offset and the business date.

### 8.1 Session security and revocation

The application uses short-lived access tokens plus rotating refresh tokens.

| Credential | Storage | Lifetime | Notes |
|------------|---------|----------|-------|
| Access token (JWT) | Browser memory only | `ACCESS_TOKEN_TTL` (default 15m) | Sent as `Authorization: Bearer …`; never persisted to `localStorage` |
| Refresh token | `HttpOnly` cookie `qe_refresh` | `REFRESH_TOKEN_TTL_DAYS` (default 30d) | `SameSite=Lax`, `Path=/api/auth`, `Secure` in production; stored only as a SHA-256 hash |

Each login creates a **session family** in `refresh_tokens`. Every refresh
revokes the presented token and issues its replacement in the same family.
Presenting a revoked token is treated as reuse: the entire family is revoked and
the request is rejected.

Relevant endpoints:

| Endpoint | Purpose |
|----------|---------|
| `POST /api/auth/refresh` | Rotate the refresh cookie and return a new access token |
| `POST /api/auth/logout` | Revoke the current family and clear the cookie |
| `POST /api/auth/logout-all` | Revoke every family for the signed-in user |
| `GET /api/auth/sessions` | List active device sessions (marks the current one) |
| `DELETE /api/auth/sessions` | Revoke all other devices |
| `DELETE /api/auth/sessions/:familyId` | Revoke one device session |

Security properties:

- The refresh token is never returned in JSON and cannot be read by JavaScript.
- Cookie-backed endpoints enforce an `Origin` allow-list (`CLIENT_ORIGIN` or the
  same host) as CSRF defence, in addition to `SameSite=Lax`.
- A password change revokes every other session.
- Access tokens carry a `sid` claim. Revoking a family invalidates its access
  tokens immediately, not only when the JWT expires.
- Tokens issued before session tracking (no `sid`) remain valid until they
  expire, which keeps an upgrade from signing everyone out abruptly.

Operational tasks:

```sql
-- Inspect a user's active sessions
SELECT family_id, user_agent, ip_address, created_at, last_used_at, expires_at
FROM refresh_tokens
WHERE user_id = ? AND revoked_at IS NULL AND expires_at > NOW();

-- Incident response: revoke every session for a user
UPDATE refresh_tokens SET revoked_at = NOW()
WHERE user_id = ? AND revoked_at IS NULL;

-- Housekeeping: remove rows that expired or were revoked long ago
DELETE FROM refresh_tokens
WHERE (expires_at < DATE_SUB(NOW(), INTERVAL 30 DAY))
   OR (revoked_at IS NOT NULL AND revoked_at < DATE_SUB(NOW(), INTERVAL 30 DAY));
```

Take a backup before running bulk revocation or cleanup. The session table is
included in normal logical backups.

---

## 9. Backup and restore

### 9.1 Logical backup

```bash
mysqldump \
  --single-transaction \
  --routines \
  --triggers \
  --set-gtid-purged=OFF \
  -h 127.0.0.1 -P 3307 \
  -u queueease_app -p \
  queueease > backups/queueease-$(date +%Y%m%d-%H%M).sql
```

For Docker:

```bash
docker compose exec -T db sh -c \
  'mysqldump --single-transaction --routines --triggers -uroot -p"$MYSQL_ROOT_PASSWORD" queueease' \
  > backups/queueease.sql
```

### 9.2 Restore into a scratch database

Never restore directly over production first.

```bash
mysql -h 127.0.0.1 -P 3307 -u root -p -e \
  'CREATE DATABASE queueease_restore_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;'

mysql -h 127.0.0.1 -P 3307 -u root -p queueease_restore_test < backups/queueease.sql
```

Point a temporary `DB_NAME=queueease_restore_test` at it and run read-only checks or the test suite’s non-destructive paths. Drop the scratch database afterwards.

### 9.3 Restore drill

A backup is not verified until a restore succeeds. Record:

- backup timestamp and size;
- restore target;
- table count;
- row counts for `users`, `services`, `tokens`, `refresh_tokens` and `system_settings`;
- `schema_migrations` versions;
- application `/api/ready` result.

---

## 10. Rollback

| Change type | Rollback |
|-------------|----------|
| Application code | Deploy the previous tagged release |
| Migration | Prefer a new forward migration; otherwise restore the pre-migration dump |
| Seed | Re-run the intended profile; demo seed uses idempotent upserts |
| Container | Keep the previous image tag and Compose file |
| Configuration | Restore the previous environment file and restart |

Never edit an applied migration to “roll back”. Add a new migration or restore the database.

---

## 11. Troubleshooting

| Symptom | Check |
|---------|-------|
| `Invalid environment configuration` | Missing or invalid variable in `server/.env`; `JWT_SECRET` must be at least 32 characters |
| `ECONNREFUSED` on database | `DB_HOST`, `DB_PORT`, MySQL service health |
| `Migration checksum mismatch` | An applied migration was edited; restore it or add a new migration |
| App healthy but data/settings missing | `SEED_PROFILE` / `RUN_DB_SETUP`; run `db:migrate` and `db:setup:minimal` explicitly |
| Login fails after reseed | Demo seed resets demo passwords; use the documented demo credentials |
| Socket updates fail behind proxy | WebSocket upgrade headers and `/socket.io/` route |
| Wrong queue day | `BUSINESS_TIMEZONE_OFFSET`, then inspect `@@session.time_zone` |
| Docker app exits immediately | `JWT_SECRET` missing; Compose requires it |

---

## 12. Current verification status

| Item | Status |
|------|--------|
| Migration runner on fresh test database | Verified by `npm test` (drop -> migrate -> seed -> 36 tests) |
| Migration adoption on existing development database | Verified (`0001_baseline` recorded) |
| Refresh-token migration | Verified (`0002_refresh_tokens`; 11 tables on a fresh test database) |
| Session rotation, reuse detection and revocation | Verified by 8 integration tests in `server/test/session.test.js` |
| Minimal seed + admin bootstrap | Verified on a scratch database |
| Session business time zone | Verified (`@@session.time_zone = +05:30`) |
| Production SPA serving | Verified `/` and `/login` return the built client; `/api/ready` returns 200 |
| Docker Compose YAML | Passed YAML validation |
| Docker Compose runtime | **Not yet verified** — Docker unavailable on the analysis machine |
| Backup/restore drill | Procedure documented; execute before release |
