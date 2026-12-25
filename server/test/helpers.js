import { expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { pool } from '../src/config/db.js';
import { resetQrRateLimiter } from '../src/middleware/rateLimit.js';

if (!/test/i.test(env.DB_NAME)) {
  throw new Error(`Refusing to run destructive tests against "${env.DB_NAME}". Use NODE_ENV=test.`);
}

export const app = createApp();
export const api = request(app);

export const DEMO = {
  admin: { email: 'admin@queueease.local', password: 'Admin@123' },
  staff: { email: 'staff@queueease.local', password: 'Staff@123' },
  staff2: { email: 'staff2@queueease.local', password: 'Staff@123' },
  customer: { email: 'demo@queueease.local', password: 'Customer@123' },
  customer2: { email: 'priya@queueease.local', password: 'Customer@123' },
};

export async function login(credentials = DEMO.admin) {
  const response = await api.post('/api/auth/login').send(credentials).expect(200);
  expect(response.body.success).toBe(true);
  expect(response.body.data.token).toBeTruthy();
  return response.body.data;
}

export function auth(token) {
  return { Authorization: `Bearer ${token}` };
}

export function uniqueEmail(prefix = 'test') {
  return `${prefix}.${Date.now()}.${Math.random().toString(16).slice(2, 8)}@queueease.test`;
}

export async function registerCustomer(overrides = {}) {
  const email = overrides.email || uniqueEmail('customer');
  const payload = {
    name: overrides.name || 'Test Customer',
    email,
    phone: overrides.phone || '+91 98888 77777',
    password: overrides.password || 'TestPass123',
  };
  const response = await api.post('/api/auth/register').send(payload).expect(201);
  return { ...response.body.data, password: payload.password };
}

export async function getServices(token) {
  const response = await api
    .get('/api/public/services')
    .set(auth(token))
    .expect(200);
  return response.body.data.services;
}

export async function resetRuntimeData() {
  await resetQrRateLimiter();
  await pool.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const table of ['token_feedback', 'token_scans', 'notifications', 'token_history', 'tokens', 'queues']) {
    await pool.query(`TRUNCATE TABLE \`${table}\``);
  }
  await pool.query('SET FOREIGN_KEY_CHECKS = 1');
  await pool.query('UPDATE counters SET is_available = 1, is_active = 1');
  await pool.query(
    `UPDATE system_settings SET setting_value = 'true' WHERE setting_key = 'allow_customer_cancel'`,
  );
  await pool.query(
    `UPDATE system_settings SET setting_value = '20' WHERE setting_key = 'queue_refresh_seconds'`,
  );
}
