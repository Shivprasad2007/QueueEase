import { beforeAll, describe, expect, it } from 'vitest';
import {
  DEMO,
  api,
  auth,
  login,
  registerCustomer,
  resetRuntimeData,
} from './helpers.js';

describe('Staff counter workspace and token transitions', () => {
  let admin;
  let staff;
  let staff2;
  let customerA;
  let customerB;
  let general;
  let counter;
  let unassignedCounter;
  let tokenA;
  let tokenB;

  beforeAll(async () => {
    await resetRuntimeData();
    admin = await login(DEMO.admin);
    staff = await login(DEMO.staff);
    staff2 = await login(DEMO.staff2);
    customerA = await registerCustomer({ name: 'Queue Customer A' });
    customerB = await registerCustomer({ name: 'Queue Customer B' });

    const services = (await api.get('/api/public/services').expect(200)).body.data.services;
    general = services.find((service) => service.name === 'General Inquiry');

    const overview = await api.get('/api/staff/overview').set(auth(staff.token)).expect(200);
    counter = overview.body.data.counters.find((item) => item.service.name === 'General Inquiry');
    expect(counter).toBeTruthy();

    const counters = (await api.get('/api/admin/counters').set(auth(admin.token)).expect(200)).body
      .data.counters;
    unassignedCounter = counters.find((item) => item.service.name === 'Billing & Payments');
    expect(unassignedCounter).toBeTruthy();
  });

  it('exposes only counters assigned to the signed-in staff member', async () => {
    const overview = await api.get('/api/staff/overview').set(auth(staff.token)).expect(200);
    expect(overview.body.data.counters.length).toBe(2);
    expect(overview.body.data.totals.counters).toBe(2);
    const unassigned = await api
      .get(`/api/staff/counters/${unassignedCounter.id}/queue`)
      .set(auth(staff.token))
      .expect(403);
    expect(unassigned.body.error.code).toBe('FORBIDDEN');
  });

  it('creates two waiting tokens in FIFO order', async () => {
    tokenA = (
      await api
        .post('/api/customer/tokens')
        .set(auth(customerA.token))
        .send({ serviceId: general.id })
        .expect(201)
    ).body.data.token;
    tokenB = (
      await api
        .post('/api/customer/tokens')
        .set(auth(customerB.token))
        .send({ serviceId: general.id })
        .expect(201)
    ).body.data.token;

    expect(tokenA.tokenNumber).toBeLessThan(tokenB.tokenNumber);
    const workspace = await api
      .get(`/api/staff/counters/${counter.id}/queue`)
      .set(auth(staff.token))
      .expect(200);
    expect(workspace.body.data.waiting.length).toBe(2);
    expect(workspace.body.data.waiting[0].id).toBe(tokenA.id);
    expect(workspace.body.data.waiting[0].position).toBe(1);
  });

  it('opens the counter and calls the first token', async () => {
    await api
      .patch(`/api/staff/counters/${counter.id}/availability`)
      .set(auth(staff.token))
      .send({ isAvailable: true })
      .expect(200);

    const called = await api
      .post(`/api/staff/counters/${counter.id}/call-next`)
      .set(auth(staff.token))
      .expect(200);
    expect(called.body.data.token.id).toBe(tokenA.id);
    expect(called.body.data.token.status).toBe('CALLED');
    expect(called.body.data.token.counter.id).toBe(counter.id);
    expect(called.body.message).toContain(tokenA.label);

    const duplicateCall = await api
      .post(`/api/staff/counters/${counter.id}/call-next`)
      .set(auth(staff.token))
      .expect(409);
    expect(duplicateCall.body.error.code).toBe('CURRENT_TOKEN_ACTIVE');
  });

  it('recalls and completes the active token', async () => {
    const recalled = await api
      .post(`/api/staff/tokens/${tokenA.id}/recall`)
      .set(auth(staff.token))
      .send({ counterId: counter.id })
      .expect(200);
    expect(recalled.body.data.label).toBe(tokenA.label);

    const completed = await api
      .post(`/api/staff/tokens/${tokenA.id}/complete`)
      .set(auth(staff.token))
      .send({ counterId: counter.id })
      .expect(200);
    expect(completed.body.data.token.status).toBe('COMPLETED');

    const again = await api
      .post(`/api/staff/tokens/${tokenA.id}/complete`)
      .set(auth(staff.token))
      .send({ counterId: counter.id })
      .expect(409);
    expect(again.body.error.code).toBe('INVALID_TRANSITION');
  });

  it('skips a no-show and calls the same token again', async () => {
    const called = await api
      .post(`/api/staff/counters/${counter.id}/call-next`)
      .set(auth(staff.token))
      .expect(200);
    expect(called.body.data.token.id).toBe(tokenB.id);

    const skipped = await api
      .post(`/api/staff/tokens/${tokenB.id}/skip`)
      .set(auth(staff.token))
      .send({ counterId: counter.id })
      .expect(200);
    expect(skipped.body.data.token.status).toBe('SKIPPED');

    const recallAgain = await api
      .post(`/api/staff/tokens/${tokenB.id}/call-again`)
      .set(auth(staff.token))
      .send({ counterId: counter.id })
      .expect(200);
    expect(recallAgain.body.data.token.status).toBe('CALLED');

    const finished = await api
      .post(`/api/staff/tokens/${tokenB.id}/complete`)
      .set(auth(staff.token))
      .send({ counterId: counter.id })
      .expect(200);
    expect(finished.body.data.token.status).toBe('COMPLETED');

    const customerNotifications = await api
      .get('/api/customer/notifications?limit=50')
      .set(auth(customerB.token))
      .expect(200);
    const titles = customerNotifications.body.data.items.map((item) => item.title);
    expect(titles).toContain('Your turn now');
    expect(titles).toContain('Token marked as no-show');
    expect(titles).toContain('Token called again');
    expect(titles).toContain('Service completed');
  });

  it('prevents staff from serving at another team member counter', async () => {
    const forbidden = await api
      .post(`/api/staff/counters/${counter.id}/call-next`)
      .set(auth(staff2.token))
      .expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
  });

  it('blocks calling tokens when the queue is paused or the counter is closed', async () => {
    await api
      .patch(`/api/admin/services/${general.id}/queue-status`)
      .set(auth(admin.token))
      .send({ status: 'PAUSED' })
      .expect(200);

    const paused = await api
      .post(`/api/staff/counters/${counter.id}/call-next`)
      .set(auth(staff.token))
      .expect(409);
    expect(paused.body.error.code).toBe('QUEUE_NOT_OPEN');

    await api
      .patch(`/api/admin/services/${general.id}/queue-status`)
      .set(auth(admin.token))
      .send({ status: 'OPEN' })
      .expect(200);

    await api
      .patch(`/api/staff/counters/${counter.id}/availability`)
      .set(auth(staff.token))
      .send({ isAvailable: false })
      .expect(200);

    const closed = await api
      .post(`/api/staff/counters/${counter.id}/call-next`)
      .set(auth(staff.token))
      .expect(409);
    expect(closed.body.error.code).toBe('COUNTER_CLOSED');

    await api
      .patch(`/api/staff/counters/${counter.id}/availability`)
      .set(auth(staff.token))
      .send({ isAvailable: true })
      .expect(200);
  });

  it('reports queue statistics after the workflow', async () => {
    const workspace = await api
      .get(`/api/staff/counters/${counter.id}/queue`)
      .set(auth(staff.token))
      .expect(200);
    expect(workspace.body.data.stats.COMPLETED).toBe(2);
    expect(workspace.body.data.stats.SKIPPED).toBe(0);
    expect(workspace.body.data.stats.CANCELLED).toBe(0);
    expect(workspace.body.data.skipped.length).toBe(0);
    expect(workspace.body.data.waiting.length).toBe(0);
    expect(workspace.body.data.recentCompleted.length).toBe(2);
  });
});
