import { beforeAll, describe, expect, it } from 'vitest';
import {
  DEMO,
  api,
  auth,
  login,
  registerCustomer,
  resetRuntimeData,
  uniqueEmail,
} from './helpers.js';

describe('Authentication, identity and role security', () => {
  beforeAll(async () => {
    await resetRuntimeData();
  });

  it('reports service health and public configuration', async () => {
    const health = await api.get('/api/health').expect(200);
    expect(health.body.data).toMatchObject({ status: 'ok', database: 'connected' });

    const ready = await api.get('/api/ready').expect(200);
    expect(ready.body.data).toMatchObject({ status: 'ready', database: 'connected' });

    const config = await api.get('/api/public/config').expect(200);
    expect(config.body.data.config).toHaveProperty('system_name');
    expect(config.body.data.config).toHaveProperty('queue_refresh_seconds');

    const services = await api.get('/api/public/services').expect(200);
    expect(Array.isArray(services.body.data.services)).toBe(true);
    expect(services.body.data.services.length).toBeGreaterThanOrEqual(4);
    expect(services.body.data.services[0]).toHaveProperty('queue.estimatedWaitMinutes');
  });

  it('validates registration input and rejects duplicate emails', async () => {
    const invalid = await api
      .post('/api/auth/register')
      .send({ name: 'A', email: 'not-an-email', phone: '12', password: 'short' })
      .expect(400);
    expect(invalid.body.success).toBe(false);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    expect(invalid.body.error.details.issues.length).toBeGreaterThan(0);

    const email = uniqueEmail('duplicate');
    const created = await registerCustomer({ email, name: 'Duplicate Test' });
    expect(created.user.role).toBe('CUSTOMER');
    expect(created.token).toBeTruthy();

    const duplicate = await api
      .post('/api/auth/register')
      .send({
        name: 'Duplicate Test',
        email,
        phone: '+91 98888 77777',
        password: 'TestPass123',
      })
      .expect(409);
    expect(duplicate.body.error.code).toBe('EMAIL_IN_USE');
  });

  it('signs in valid users and rejects invalid credentials', async () => {
    const session = await login(DEMO.customer);
    expect(session.user.email).toBe(DEMO.customer.email);
    expect(session.user).not.toHaveProperty('password_hash');

    const wrong = await api
      .post('/api/auth/login')
      .send({ email: DEMO.customer.email, password: 'WrongPassword1' })
      .expect(401);
    expect(wrong.body.error.code).toBe('UNAUTHORIZED');

    const me = await api.get('/api/auth/me').set(auth(session.token)).expect(200);
    expect(me.body.data.user.email).toBe(DEMO.customer.email);
  });

  it('enforces authentication and role boundaries', async () => {
    await api.get('/api/customer/overview').expect(401);
    await api.get('/api/admin/overview').set(auth('not-a-token')).expect(401);

    const customer = await login(DEMO.customer);
    const staff = await login(DEMO.staff);
    const admin = await login(DEMO.admin);

    await api.get('/api/admin/overview').set(auth(customer.token)).expect(403);
    await api.get('/api/staff/overview').set(auth(customer.token)).expect(403);
    await api.get('/api/customer/overview').set(auth(staff.token)).expect(403);

    const staffOverview = await api.get('/api/staff/overview').set(auth(staff.token)).expect(200);
    expect(staffOverview.body.data.totals.counters).toBeGreaterThan(0);
    const adminOverview = await api.get('/api/admin/overview').set(auth(admin.token)).expect(200);
    expect(adminOverview.body.data.summary).toHaveProperty('generated');
  });

  it('updates profile details and rotates the password', async () => {
    const session = await registerCustomer({ name: 'Profile Owner' });
    const updated = await api
      .patch('/api/auth/profile')
      .set(auth(session.token))
      .send({ name: 'Profile Updated', phone: '+91 90000 12345' })
      .expect(200);
    expect(updated.body.data.user.name).toBe('Profile Updated');
    expect(updated.body.data.user.phone).toBe('+91 90000 12345');

    const wrongCurrent = await api
      .patch('/api/auth/password')
      .set(auth(session.token))
      .send({ currentPassword: 'NotThePassword1', newPassword: 'NewSecret123' })
      .expect(401);
    expect(wrongCurrent.body.error.message).toMatch(/current password/i);

    await api
      .patch('/api/auth/password')
      .set(auth(session.token))
      .send({ currentPassword: session.password, newPassword: 'NewSecret123' })
      .expect(200);

    await api
      .post('/api/auth/login')
      .send({ email: session.user.email, password: session.password })
      .expect(401);

    const fresh = await api
      .post('/api/auth/login')
      .send({ email: session.user.email, password: 'NewSecret123' })
      .expect(200);
    expect(fresh.body.data.user.email).toBe(session.user.email);
  });

  it('blocks deactivated accounts from signing in', async () => {
    const admin = await login(DEMO.admin);
    const session = await registerCustomer({ name: 'Deactivation Target' });

    await api
      .patch(`/api/admin/users/${session.user.id}`)
      .set(auth(admin.token))
      .send({ isActive: false })
      .expect(200);

    const blocked = await api
      .post('/api/auth/login')
      .send({ email: session.user.email, password: session.password })
      .expect(403);
    expect(blocked.body.error.message).toMatch(/deactivated/i);
  });
});
