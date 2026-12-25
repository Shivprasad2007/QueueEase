# QueueEase — Deployment Guide

This guide covers local setup, production build, reverse proxying, process supervision, and a hardening checklist. Replace every placeholder secret before deployment.

---

## 1. Prerequisites

| Component | Minimum | Validated |
|-----------|---------|-----------|
| Node.js | 22.12 | 24.22.1 |
| npm | 10 | 11.19.1 |
| MySQL | 8.0 | 8.4.13 LTS |
| OS | Windows/Linux/macOS | Windows 11 |

Ports:

- `4000` — Express API + Socket.IO
- `5173` — Vite dev server (development only)
- `80/443` — reverse proxy (production)

---

## 2. Local development

```bash
git clone <repository-url> QueueEase
cd QueueEase
npm install
```

Create `server/.env` from the example and fill in real values:

```bash
cp server/.env.example server/.env
```

```dotenv
PORT=4000
NODE_ENV=development
CLIENT_ORIGIN=http://localhost:5173

DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=queueease
DB_USER=queueease_app
DB_PASSWORD=<strong-password>

DB_ADMIN_USER=root
DB_ADMIN_PASSWORD=<mysql-root-password>

JWT_SECRET=<48-byte-random-hex>
QR_SECRET=<different-48-byte-random-hex>
QR_TOKEN_TTL_SECONDS=300
ACCESS_TOKEN_TTL=15m
REFRESH_TOKEN_TTL_DAYS=30
BCRYPT_ROUNDS=10
BUSINESS_TIMEZONE_OFFSET=+05:30
```

Generate independent secrets for `JWT_SECRET` and `QR_SECRET` (they must differ):

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Create the schema and demo data (development/local demo):

```bash
npm run db:setup
# or destructive: drops and recreates the database (never use against production):
npm run db:reset
```

When `NODE_ENV=production`, `setup-db.js` refuses `--reset` and refuses the demo seed unless `ALLOW_DEMO_SEED=true` is explicitly set. For production/hosted databases use `npm run db:migrate`, `npm run db:setup:minimal` and `npm run db:create-admin` instead.

Run both apps:

```bash
npm run dev
```

Open <http://localhost:5173>.

---

## 3. Production build

```bash
npm ci
npm run build
```

`client/dist` now contains the hashed, chunked assets.

Start the server with production mode:

```bash
# Linux/macOS
NODE_ENV=production npm start

# Windows PowerShell
$env:NODE_ENV='production'; npm start
```

In production Express:

- serves `client/dist` with a one-hour cache;
- falls back to `index.html` for client-side routes;
- leaves `/api` and `/socket.io` to the backend;
- enables Morgan’s combined log format;
- enables the global rate limiter.

Health check:

```bash
curl http://127.0.0.1:4000/api/health
```

Expected:

```json
{ "success": true, "data": { "status": "ok", "database": "connected" } }
```

`/api/health` and `/api/ready` both check MySQL connectivity with `SELECT 1` and return HTTP 503 when the database is unreachable. A healthy response does not prove migrations have been applied; run `npm run db:migrate:status` (or the migration step below) as part of deployment.

For a single-instance Railway deployment of this repository, see `docs/RAILWAY_DEPLOYMENT.md`.

---

## 4. Reverse proxy (Nginx example)

The SPA and API can share one origin. WebSocket upgrade headers are mandatory for Socket.IO.

```nginx
upstream queueease_api {
    server 127.0.0.1:4000;
    keepalive 32;
}

server {
    listen 80;
    server_name queueease.example.com;

    # Redirect all HTTP to HTTPS in production
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name queueease.example.com;

    ssl_certificate     /etc/letsencrypt/live/queueease.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/queueease.example.com/privkey.pem;

    client_max_body_size 1m;

    location /socket.io/ {
        proxy_pass http://queueease_api;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 75s;
    }

    location / {
        proxy_pass http://queueease_api;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Set `CLIENT_ORIGIN=https://queueease.example.com` so CORS and Socket.IO accept the production origin.

> The Node app sets `trust proxy`, so client IPs and rate limiting work correctly behind Nginx.
>
> QR generation and staff scan limits (`QR_RATE_LIMIT_WINDOW_MS`, `QR_RATE_LIMIT_MAX`) are tracked per authenticated account in an in-process store. This matches the supported single Node process architecture. If the API is ever horizontally scaled, replace the QR limiter store with a shared store (for example Redis) alongside the Socket.IO Redis adapter/sticky-session setup; otherwise each process enforces an independent bucket.

---

## 5. Process supervision (systemd example)

```ini
# /etc/systemd/system/queueease.service
[Unit]
Description=QueueEase API and web
After=network.target mysql.service
Wants=mysql.service

[Service]
Type=simple
User=queueease
WorkingDirectory=/opt/queueease
Environment=NODE_ENV=production
EnvironmentFile=/opt/queueease/server/.env
ExecStart=/usr/bin/node server/src/server.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/opt/queueease
# If serving client/dist from Express, ensure read access to /opt/queueease/client/dist
AmbientCapabilities=
CapabilityBoundingSet=

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now queueease
sudo systemctl status queueease
sudo journalctl -u queueease -f
```

For multiple API instances, add a Redis Socket.IO adapter and sticky sessions at the proxy; the current build assumes a single Node process for socket rooms.

---

## 6. Database operations

### Create the runtime user manually

```sql
CREATE USER 'queueease_app'@'%' IDENTIFIED BY '<strong-password>';
GRANT SELECT, INSERT, UPDATE, DELETE ON queueease.* TO 'queueease_app'@'%';
FLUSH PRIVILEGES;
```

`db:setup` needs an account with `CREATE DATABASE`/`CREATE USER` rights once; the running API only needs DML rights on its schema.

### Backup

```bash
mysqldump --single-transaction --routines --triggers \
  -u root -p queueease > queueease-$(date +%F).sql
```

### Restore

```bash
mysql -u root -p queueease < queueease-2026-11-30.sql
```

### Reset demo data (development only)

```bash
npm run db:reset
```

Never run `db:reset` against production. Under `NODE_ENV=production`, `setup-db.js` refuses `--reset` before opening a connection, and the demo seed is refused unless `ALLOW_DEMO_SEED=true` is explicitly set for a disposable demo environment.

---

## 7. Environment reference

| Variable | Required | Notes |
|----------|----------|-------|
| `NODE_ENV` | yes | `development`, `test`, `production` |
| `PORT` | no | default 4000 |
| `CLIENT_ORIGIN` | yes | comma-separated allowed origins |
| `DB_HOST` | yes | |
| `DB_PORT` | no | default 3306 |
| `DB_NAME` | yes | letters/digits/underscore only |
| `DB_USER` | yes | runtime account |
| `DB_PASSWORD` | yes | may be empty for a local root-only setup |
| `DB_ADMIN_USER` | setup only | defaults to `DB_USER` |
| `DB_ADMIN_PASSWORD` | setup only | defaults to `DB_PASSWORD` |
| `QR_SECRET` | yes | at least 32 characters; must be independent from `JWT_SECRET` |
| `QR_TOKEN_TTL_SECONDS` | no | default `300`; 30-86400 |
| `QR_RATE_LIMIT_WINDOW_MS` | no | default `900000` |
| `QR_RATE_LIMIT_MAX` | no | default `60` |
| `JWT_SECRET` | yes | ≥32 characters; use 48 random bytes hex |
| `ACCESS_TOKEN_TTL` | no | default `15m`; short-lived access token |
| `REFRESH_TOKEN_TTL_DAYS` | no | default `30`; refresh session lifetime |
| `COOKIE_SECURE` | no | defaults to `true` in production; set `false` only for local HTTP smoke tests |
| `BCRYPT_ROUNDS` | no | 4–15, default 10 |
| `BUSINESS_TIMEZONE_OFFSET` | no | default `+05:30`; fixed MySQL session offset |
| `ALLOW_DEMO_SEED` | no | default unset/false; explicit demo-only opt-in, never set in production |

Configuration is validated at startup; the process refuses to boot with missing or malformed values.

---

## 8. Test deployment

Use a separate database whose name contains `test`:

```dotenv
# server/.env.test
NODE_ENV=test
PORT=4100
DB_NAME=queueease_test
```

```bash
npm test
```

The global setup drops, recreates and seeds `queueease_test`. The helper guard aborts if the configured database name does not contain `test`.

---

## 9. Production hardening checklist

- [ ] Replace all seeded demo accounts and passwords; never enable `SEED_PROFILE=demo`/`ALLOW_DEMO_SEED=true` on a public host.
- [ ] Use `db:migrate` / `db:setup:minimal` + `db:create-admin` for production; never run `db:reset`.
- [ ] Generate unique `JWT_SECRET` and `QR_SECRET` (different values); store them in a secret manager, not source control.
- [ ] Run exactly one API instance unless a shared Socket.IO adapter and rate-limit store are added.
- [ ] Use a dedicated least-privilege MySQL user for the API.
- [ ] Enable TLS and redirect HTTP → HTTPS.
- [ ] Set `CLIENT_ORIGIN` to the exact production origin(s).
- [ ] Restrict MySQL network access to the application host.
- [ ] Configure automated backups and test restores.
- [ ] Monitor `/api/health`, process restarts, disk and MySQL connections.
- [ ] Add a Redis adapter before running more than one API instance.
- [ ] Review Helmet/CSP headers for the deployed asset origins.
- [ ] Remove development ports (5173) from public exposure.
- [ ] Run `npm audit --omit=dev` before every release.
- [ ] Rotate credentials after any suspected exposure.
- [ ] Keep `server/.env*` out of version control (already git-ignored).

---

## 10. Troubleshooting production

| Symptom | Likely cause | Action |
|---------|--------------|--------|
| 502 from proxy | Node process not running / wrong port | Check `systemctl status`, logs, `PORT` |
| Socket connects then drops | Missing Upgrade headers or proxy timeout | Add `Upgrade`/`Connection` headers, raise read timeout |
| CORS error in browser | `CLIENT_ORIGIN` mismatch | Set exact scheme/host/port |
| Login works but every API returns 401 | Proxy strips `Authorization` | Preserve request headers |
| Static page loads but refresh 404s | Express not in production mode or missing `client/dist` | Build client, set `NODE_ENV=production` |
| `DATABASE_UNAVAILABLE` | MySQL down / wrong credentials | Check service, env, grants |
| Rate-limited during demo | Credential limiter (30 failed/15 min) | Wait or restart the process in development |
