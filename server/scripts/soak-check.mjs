// Bounded load / soak check for read endpoints (Phase 5, Issue 1 observability).
// Reproduces the Phase 4 experiments B/C in a reusable form: concurrent read
// bursts across admin/customer/staff/public endpoints, optional idle gap past
// the mysql2 pool idle-eviction window, then a second burst.
//
// Usage (backend must be running; defaults to the local demo seed accounts):
//   node scripts/soak-check.mjs [--requests=150] [--concurrency=5]
//                               [--idle-seconds=0] [--base=http://localhost:4000]
// Exit code is non-zero if any response is 5xx or a network error occurs.
// No tokens, passwords, cookies or response bodies are printed.

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, value] = arg.replace(/^--/, '').split('=');
    return [key, value ?? 'true'];
  }),
);
const BASE = args.base || process.env.SOAK_BASE_URL || 'http://localhost:4000';
const TOTAL = Math.max(1, Number.parseInt(args.requests, 10) || 150);
const CONCURRENCY = Math.max(1, Number.parseInt(args.concurrency, 10) || 5);
const IDLE_SECONDS = Math.max(0, Number.parseInt(args['idle-seconds'], 10) || 0);
const HALF = Math.floor(TOTAL / 2);

async function login(email, password) {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (res.status !== 200) throw new Error(`login failed for seeded account (status ${res.status})`);
  const json = await res.json();
  return json.data.token;
}

const clients = {
  admin: await login('admin@queueease.local', 'Admin@123'),
  staff: await login('staff@queueease.local', 'Staff@123'),
  customer: await login('demo@queueease.local', 'Customer@123'),
};
console.log(`soak-check: base=${BASE} requests=${TOTAL} concurrency=${CONCURRENCY} idleSeconds=${IDLE_SECONDS}`);

const endpoints = [
  ['admin', '/api/admin/users?role=STAFF&limit=100'],
  ['admin', '/api/admin/services'],
  ['admin', '/api/admin/counters'],
  ['admin', '/api/admin/queues'],
  ['admin', '/api/admin/overview'],
  ['customer', '/api/customer/overview'],
  ['customer', '/api/customer/services'],
  ['customer', '/api/customer/notifications?limit=20'],
  ['staff', '/api/staff/overview'],
  [null, '/api/public/config'],
  [null, '/api/health'],
];

const stats = { total: 0, byStatus: {}, errors: [], latencies: [] };

async function hit([role, path]) {
  const started = Date.now();
  try {
    const res = await fetch(`${BASE}${path}`, {
      headers: role ? { Authorization: `Bearer ${clients[role]}` } : {},
    });
    const latency = Date.now() - started;
    let errorCode = null;
    if (res.status >= 400) {
      try {
        const json = await res.json();
        errorCode = json?.error?.code || null;
      } catch {
        /* non-JSON error body: status alone is recorded */
      }
    } else {
      await res.text();
    }
    stats.total += 1;
    stats.byStatus[res.status] = (stats.byStatus[res.status] || 0) + 1;
    stats.latencies.push(latency);
    if (res.status >= 500 && stats.errors.length < 25) {
      stats.errors.push({ status: res.status, path, errorCode });
    }
    if (res.status === 429 && stats.errors.length < 25) {
      stats.errors.push({ status: 429, path, errorCode, note: 'rate-limited; reduce requests or wait for window reset' });
    }
  } catch (error) {
    stats.total += 1;
    stats.byStatus.NETWORK = (stats.byStatus.NETWORK || 0) + 1;
    if (stats.errors.length < 25) stats.errors.push({ status: 'NETWORK', path, errorCode: error?.code || null });
  }
}

async function burst(label, count) {
  const started = Date.now();
  let idx = 0;
  async function worker() {
    while (idx < count) {
      const ep = endpoints[idx % endpoints.length];
      idx += 1;
      await hit(ep);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  console.log(`${label}: elapsed=${Date.now() - started}ms cumulative=${stats.total}`);
}

const t0 = Date.now();
await burst('burst-1', HALF);
if (IDLE_SECONDS > 0) {
  console.log(`idling ${IDLE_SECONDS}s ...`);
  await new Promise((resolve) => setTimeout(resolve, IDLE_SECONDS * 1000));
}
await burst('burst-2', TOTAL - HALF);

const sorted = [...stats.latencies].sort((a, b) => a - b);
const pick = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;
console.log(`done: elapsed=${Date.now() - t0}ms total=${stats.total} byStatus=${JSON.stringify(stats.byStatus)}`);
console.log(`latencyMs p50=${pick(0.5)} p95=${pick(0.95)} max=${sorted[sorted.length - 1] ?? 0}`);
for (const e of stats.errors) console.log(`ERR status=${e.status} path=${e.path} errorCode=${e.errorCode || '-'}${e.note ? ` note=${e.note}` : ''}`);

const failures = stats.errors.filter((e) => e.status >= 500 || e.status === 'NETWORK');
if (failures.length > 0) {
  console.log(`RESULT FAIL (${failures.length} failure(s) shown)`);
  process.exitCode = 1;
} else {
  console.log('RESULT PASS (no 5xx, no network errors)');
}
