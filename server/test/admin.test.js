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

describe('Administrator management, analytics and reporting', () => {
  let admin;
  let staff;
  let customer;
  let general;
  let generalCounter;
  let createdStaff;
  let createdCustomer;
  let createdService;
  let createdCounter;

  beforeAll(async () => {
    await resetRuntimeData();
    admin = await login(DEMO.admin);
    staff = await login(DEMO.staff);
    customer = await login(DEMO.customer);

    const services = (await api.get('/api/admin/services').set(auth(admin.token)).expect(200)).body
      .data.services;
    general = services.find((service) => service.name === 'General Inquiry');
    expect(general).toBeTruthy();

    const counters = (await api.get('/api/admin/counters').set(auth(admin.token)).expect(200)).body
      .data.counters;
    generalCounter = counters.find((counter) => counter.service.name === 'General Inquiry');
    expect(generalCounter).toBeTruthy();
  });

  it('returns the dashboard snapshot and queue board', async () => {
    const overview = await api.get('/api/admin/overview').set(auth(admin.token)).expect(200);
    expect(overview.body.data.summary).toHaveProperty('generated');
    expect(overview.body.data.summary).toHaveProperty('openQueues');
    expect(Array.isArray(overview.body.data.queues)).toBe(true);
    expect(overview.body.data.queues.length).toBeGreaterThanOrEqual(4);
    expect(Array.isArray(overview.body.data.recentTokens)).toBe(true);
    expect(overview.body.data.statusDistribution).toHaveLength(5);

    const queues = await api.get('/api/admin/queues').set(auth(admin.token)).expect(200);
    expect(queues.body.data.queues.length).toBeGreaterThanOrEqual(4);
    for (const queue of queues.body.data.queues) {
      expect(queue).toHaveProperty('serviceName');
      expect(queue).toHaveProperty('status');
      expect(queue).toHaveProperty('waitingCount');
    }
  });

  it('creates, searches, updates, deactivates and deletes staff accounts', async () => {
    const email = uniqueEmail('staff.admin');
    const created = await api
      .post('/api/admin/users')
      .set(auth(admin.token))
      .send({
        role: 'STAFF',
        name: 'Admin Created Staff',
        email,
        phone: '+91 90000 11111',
        password: 'StaffPass123',
        counterIds: [generalCounter.id],
      })
      .expect(201);
    createdStaff = created.body.data.user;
    expect(createdStaff.role).toBe('STAFF');
    expect(createdStaff.isActive).toBe(true);
    expect(createdStaff.counters.map((counter) => counter.id)).toContain(generalCounter.id);

    const found = await api
      .get('/api/admin/users')
      .query({ role: 'STAFF', search: 'Admin Created Staff' })
      .set(auth(admin.token))
      .expect(200);
    expect(found.body.data.items.some((user) => user.id === createdStaff.id)).toBe(true);
    expect(found.body.data.summary.staff).toBeGreaterThanOrEqual(3);

    const detail = await api
      .get(`/api/admin/users/${createdStaff.id}`)
      .set(auth(admin.token))
      .expect(200);
    expect(detail.body.data.user.email).toBe(email);

    const updated = await api
      .patch(`/api/admin/users/${createdStaff.id}`)
      .set(auth(admin.token))
      .send({ name: 'Renamed Staff', counterIds: [] })
      .expect(200);
    expect(updated.body.data.user.name).toBe('Renamed Staff');
    expect(updated.body.data.user.counters).toHaveLength(0);

    const duplicate = await api
      .post('/api/admin/users')
      .set(auth(admin.token))
      .send({
        role: 'CUSTOMER',
        name: 'Duplicate Email',
        email,
        phone: '+91 90000 22222',
        password: 'CustomerPass123',
      })
      .expect(409);
    expect(duplicate.body.error.code).toBe('EMAIL_IN_USE');

    const forbiddenAdmin = await api
      .post('/api/admin/users')
      .set(auth(admin.token))
      .send({
        role: 'ADMIN',
        name: 'Rogue Admin',
        email: uniqueEmail('rogue'),
        phone: '+91 90000 33333',
        password: 'RoguePass123',
      })
      .expect(400);
    expect(forbiddenAdmin.body.error.code).toBe('VALIDATION_ERROR');

    const selfUpdate = await api
      .patch(`/api/admin/users/${admin.user.id}`)
      .set(auth(admin.token))
      .send({ isActive: false })
      .expect(403);
    expect(selfUpdate.body.error.code).toBe('FORBIDDEN');

    const deactivated = await api
      .patch(`/api/admin/users/${createdStaff.id}`)
      .set(auth(admin.token))
      .send({ isActive: false })
      .expect(200);
    expect(deactivated.body.data.user.isActive).toBe(false);

    const blockedLogin = await api
      .post('/api/auth/login')
      .send({ email, password: 'StaffPass123' })
      .expect(403);
    expect(blockedLogin.body.error.message).toMatch(/deactivated/i);

    await api.delete(`/api/admin/users/${createdStaff.id}`).set(auth(admin.token)).expect(200);
    await api.get(`/api/admin/users/${createdStaff.id}`).set(auth(admin.token)).expect(404);
  });

  it('creates customers but protects accounts that own token history', async () => {
    const email = uniqueEmail('customer.admin');
    const created = await api
      .post('/api/admin/users')
      .set(auth(admin.token))
      .send({
        role: 'CUSTOMER',
        name: 'Admin Created Customer',
        email,
        phone: '+91 90000 44444',
        password: 'CustomerPass123',
      })
      .expect(201);
    createdCustomer = created.body.data.user;
    expect(createdCustomer.role).toBe('CUSTOMER');

    const session = await login({ email, password: 'CustomerPass123' });
    await api
      .post('/api/customer/tokens')
      .set(auth(session.token))
      .send({ serviceId: general.id })
      .expect(201);

    const protectedDelete = await api
      .delete(`/api/admin/users/${createdCustomer.id}`)
      .set(auth(admin.token))
      .expect(409);
    expect(protectedDelete.body.error.code).toBe('USER_HAS_HISTORY');

    const deactivated = await api
      .patch(`/api/admin/users/${createdCustomer.id}`)
      .set(auth(admin.token))
      .send({ isActive: false })
      .expect(200);
    expect(deactivated.body.data.user.isActive).toBe(false);
  });

  it('creates, validates, updates and deletes services', async () => {
    const prefix = 'ZZ';
    const created = await api
      .post('/api/admin/services')
      .set(auth(admin.token))
      .send({
        serviceName: 'Automation Test Service',
        description: 'A temporary service created by the integration test suite.',
        prefix,
        avgServiceMinutes: 8,
        isActive: true,
      })
      .expect(201);
    createdService = created.body.data.service;
    expect(createdService.prefix).toBe(prefix);

    const duplicate = await api
      .post('/api/admin/services')
      .set(auth(admin.token))
      .send({
        serviceName: 'Automation Duplicate Service',
        description: 'A second temporary service using an existing prefix.',
        prefix,
        avgServiceMinutes: 6,
      })
      .expect(409);
    expect(duplicate.body.error.code).toBe('SERVICE_EXISTS');

    const invalid = await api
      .post('/api/admin/services')
      .set(auth(admin.token))
      .send({
        serviceName: 'Bad Prefix',
        description: 'This service uses an invalid prefix value.',
        prefix: 'A1',
        avgServiceMinutes: 5,
      })
      .expect(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');

    const updated = await api
      .patch(`/api/admin/services/${createdService.id}`)
      .set(auth(admin.token))
      .send({ serviceName: 'Automation Test Service Updated', avgServiceMinutes: 12 })
      .expect(200);
    expect(updated.body.data.service.name).toBe('Automation Test Service Updated');
    expect(updated.body.data.service.avgServiceMinutes).toBe(12);

    const inUse = await api
      .delete(`/api/admin/services/${general.id}`)
      .set(auth(admin.token))
      .expect(409);
    expect(inUse.body.error.code).toBe('SERVICE_IN_USE');
  });

  it('manages counters, staff assignments and references', async () => {
    const created = await api
      .post('/api/admin/counters')
      .set(auth(admin.token))
      .send({ counterName: 'Integration Counter A', serviceId: createdService.id, isAvailable: true })
      .expect(201);
    createdCounter = created.body.data.counter;
    expect(createdCounter.service.id).toBe(createdService.id);

    const duplicate = await api
      .post('/api/admin/counters')
      .set(auth(admin.token))
      .send({ counterName: 'Integration Counter A', serviceId: createdService.id })
      .expect(409);
    expect(duplicate.body.error.code).toBe('COUNTER_EXISTS');

    const assigned = await api
      .put(`/api/admin/counters/${createdCounter.id}/staff`)
      .set(auth(admin.token))
      .send({ staffIds: [staff.user.id] })
      .expect(200);
    expect(assigned.body.data.counter.staff.map((member) => member.id)).toContain(staff.user.id);

    const invalidStaff = await api
      .put(`/api/admin/counters/${createdCounter.id}/staff`)
      .set(auth(admin.token))
      .send({ staffIds: [customer.user.id] })
      .expect(400);
    expect(invalidStaff.body.error.message).toMatch(/staff/i);

    const updated = await api
      .patch(`/api/admin/counters/${createdCounter.id}`)
      .set(auth(admin.token))
      .send({ counterName: 'Integration Counter B', isAvailable: false })
      .expect(200);
    expect(updated.body.data.counter.name).toBe('Integration Counter B');
    expect(updated.body.data.counter.isAvailable).toBe(false);

    const called = await api
      .post(`/api/staff/counters/${generalCounter.id}/call-next`)
      .set(auth(staff.token))
      .expect(200);
    await api
      .post(`/api/staff/tokens/${called.body.data.token.id}/complete`)
      .set(auth(staff.token))
      .send({ counterId: generalCounter.id })
      .expect(200);

    const inUse = await api
      .delete(`/api/admin/counters/${generalCounter.id}`)
      .set(auth(admin.token))
      .expect(409);
    expect(inUse.body.error.code).toBe('COUNTER_IN_USE');

    await api.delete(`/api/admin/counters/${createdCounter.id}`).set(auth(admin.token)).expect(200);
    await api.delete(`/api/admin/services/${createdService.id}`).set(auth(admin.token)).expect(200);
    await api.get(`/api/admin/services/${createdService.id}`).set(auth(admin.token)).expect(404);
  });

  it('pauses, closes and reopens a service queue', async () => {
    const paused = await api
      .patch(`/api/admin/services/${general.id}/queue-status`)
      .set(auth(admin.token))
      .send({ status: 'PAUSED' })
      .expect(200);
    expect(paused.body.data.queue.status).toBe('PAUSED');

    const freshCustomer = await registerCustomer({ name: 'Paused Queue Customer' });
    const blocked = await api
      .post('/api/customer/tokens')
      .set(auth(freshCustomer.token))
      .send({ serviceId: general.id })
      .expect(409);
    expect(blocked.body.error.code).toBe('QUEUE_NOT_OPEN');

    const closed = await api
      .patch(`/api/admin/services/${general.id}/queue-status`)
      .set(auth(admin.token))
      .send({ status: 'CLOSED' })
      .expect(200);
    expect(closed.body.data.queue.status).toBe('CLOSED');

    const invalid = await api
      .patch(`/api/admin/services/${general.id}/queue-status`)
      .set(auth(admin.token))
      .send({ status: 'BROKEN' })
      .expect(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');

    const reopened = await api
      .patch(`/api/admin/services/${general.id}/queue-status`)
      .set(auth(admin.token))
      .send({ status: 'OPEN' })
      .expect(200);
    expect(reopened.body.data.queue.status).toBe('OPEN');
  });

  it('lists, filters, inspects and cancels tokens', async () => {
    const tokenOwner = await registerCustomer({ name: 'Admin Token Owner' });
    const generated = await api
      .post('/api/customer/tokens')
      .set(auth(tokenOwner.token))
      .send({ serviceId: general.id })
      .expect(201);
    const token = generated.body.data.token;

    const filtered = await api
      .get('/api/admin/tokens')
      .query({ status: 'WAITING', serviceId: general.id, search: 'Admin Token Owner' })
      .set(auth(admin.token))
      .expect(200);
    const listed = filtered.body.data.items.find((item) => item.id === token.id);
    expect(listed).toBeTruthy();
    expect(listed.status).toBe('WAITING');
    expect(listed.customer.name).toBe('Admin Token Owner');

    const detail = await api
      .get(`/api/admin/tokens/${token.id}`)
      .set(auth(admin.token))
      .expect(200);
    expect(detail.body.data.token.id).toBe(token.id);
    expect(detail.body.data.history[0].action).toBe('GENERATED');

    const cancelled = await api
      .post(`/api/admin/tokens/${token.id}/cancel`)
      .set(auth(admin.token))
      .expect(200);
    expect(cancelled.body.data.token.status).toBe('CANCELLED');

    const cancelledDetail = await api
      .get(`/api/admin/tokens/${token.id}`)
      .set(auth(admin.token))
      .expect(200);
    expect(
      cancelledDetail.body.data.history.some((entry) => entry.action === 'CANCELLED_BY_ADMIN'),
    ).toBe(true);

    const again = await api
      .post(`/api/admin/tokens/${token.id}/cancel`)
      .set(auth(admin.token))
      .expect(409);
    expect(again.body.error.code).toBe('INVALID_TRANSITION');

    const invalidFilter = await api
      .get('/api/admin/tokens')
      .query({ status: 'SERVING' })
      .set(auth(admin.token))
      .expect(400);
    expect(invalidFilter.body.error.code).toBe('VALIDATION_ERROR');

    await api.get('/api/admin/tokens/999999').set(auth(admin.token)).expect(404);
  });

  it('reads and updates validated system settings', async () => {
    const before = await api.get('/api/admin/settings').set(auth(admin.token)).expect(200);
    const originalName = before.body.data.settings.find((setting) => setting.key === 'system_name');
    expect(originalName).toBeTruthy();

    const updated = await api
      .put('/api/admin/settings')
      .set(auth(admin.token))
      .send({ settings: { system_name: 'QueueEase Integration' } })
      .expect(200);
    const changed = updated.body.data.settings.find((setting) => setting.key === 'system_name');
    expect(changed.value).toBe('QueueEase Integration');

    await api
      .put('/api/admin/settings')
      .set(auth(admin.token))
      .send({ settings: { system_name: originalName.value } })
      .expect(200);

    const unknown = await api
      .put('/api/admin/settings')
      .set(auth(admin.token))
      .send({ settings: { unsupported_key: 'value' } })
      .expect(400);
    expect(unknown.body.error.message).toMatch(/unknown setting/i);

    const invalidValue = await api
      .put('/api/admin/settings')
      .set(auth(admin.token))
      .send({ settings: { queue_refresh_seconds: '1' } })
      .expect(400);
    expect(invalidValue.body.error.message).toMatch(/invalid value/i);

    const empty = await api
      .put('/api/admin/settings')
      .set(auth(admin.token))
      .send({ settings: {} })
      .expect(400);
    expect(empty.body.error.message).toMatch(/no settings/i);
  });

  it('serves analytics across supported ranges', async () => {
    const analytics = await api
      .get('/api/admin/analytics')
      .query({ range: '30' })
      .set(auth(admin.token))
      .expect(200);
    expect(analytics.body.data.range).toBe(30);
    expect(analytics.body.data.series).toHaveLength(30);
    expect(analytics.body.data.statusDistribution).toHaveLength(5);
    expect(analytics.body.data.peakHours).toHaveLength(24);
    expect(analytics.body.data.summary.generated).toBeGreaterThanOrEqual(1);

    const invalid = await api
      .get('/api/admin/analytics')
      .query({ range: '15' })
      .set(auth(admin.token))
      .expect(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('exports CSV reports for every dataset', async () => {
    const expectations = {
      tokens: 'Token,Service,Customer,Email,Phone,Status,Generated at,Called at,Completed at,Counter,Served by',
      services: 'Service,Prefix,Total tokens,Completed,Cancelled,Skipped,Waiting now,Avg service minutes',
      customers: 'Customer,Email,Phone,Account status,Total tokens,Last token,Registered',
      staff: 'Staff,Email,Phone,Account status,Assigned counters,Tokens called,Completed',
    };

    for (const [type, header] of Object.entries(expectations)) {
      const response = await api
        .get('/api/admin/reports/export')
        .query({ type })
        .set(auth(admin.token))
        .expect(200);
      expect(response.headers['content-type']).toMatch(/text\/csv/);
      expect(response.headers['content-disposition']).toContain('attachment; filename="queueease-');
      expect(response.text.charCodeAt(0)).toBe(0xfeff);
      expect(response.text).toContain(header);
    }

    const invalid = await api
      .get('/api/admin/reports/export')
      .query({ type: 'unknown' })
      .set(auth(admin.token))
      .expect(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });
});
