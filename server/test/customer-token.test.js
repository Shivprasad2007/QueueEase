import { beforeAll, describe, expect, it } from 'vitest';
import {
  DEMO,
  api,
  auth,
  login,
  registerCustomer,
  resetRuntimeData,
} from './helpers.js';

describe('Customer token lifecycle', () => {
  let customer;
  let otherCustomer;
  let admin;
  let services;
  let general;
  let billing;
  let generalToken;
  let billingToken;

  beforeAll(async () => {
    await resetRuntimeData();
    customer = await login(DEMO.customer);
    otherCustomer = await registerCustomer({ name: 'Other Customer' });
    admin = await login(DEMO.admin);
    const response = await api.get('/api/public/services').expect(200);
    services = response.body.data.services;
    general = services.find((service) => service.name === 'General Inquiry');
    billing = services.find((service) => service.name === 'Billing & Payments');
    expect(general).toBeTruthy();
    expect(billing).toBeTruthy();
  });

  it('lists active services with live queue information', () => {
    expect(Array.isArray(services)).toBe(true);
    expect(general.queue).toHaveProperty('waitingCount');
    expect(general.queue).toHaveProperty('estimatedWaitMinutes');
    expect(general).toHaveProperty('openCounters');
  });

  it('generates tokens and computes live position', async () => {
    const response = await api
      .post('/api/customer/tokens')
      .set(auth(customer.token))
      .send({ serviceId: general.id })
      .expect(201);

    generalToken = response.body.data.token;
    expect(generalToken.status).toBe('WAITING');
    expect(generalToken.label).toMatch(/^GEN-\d{3,}$/);
    expect(generalToken.position).toBeGreaterThanOrEqual(1);
    expect(generalToken.estimatedWaitMinutes).toBeGreaterThanOrEqual(0);
    expect(generalToken.queueState).toHaveProperty('waitingCount');
    expect(generalToken.customer.id).toBe(customer.user.id);

    const second = await api
      .post('/api/customer/tokens')
      .set(auth(customer.token))
      .send({ serviceId: billing.id })
      .expect(201);
    billingToken = second.body.data.token;
    expect(billingToken.service.name).toBe('Billing & Payments');
  });

  it('prevents a second active token for the same service', async () => {
    const duplicate = await api
      .post('/api/customer/tokens')
      .set(auth(customer.token))
      .send({ serviceId: general.id })
      .expect(409);
    expect(duplicate.body.error.code).toBe('ACTIVE_TOKEN_EXISTS');
    expect(duplicate.body.error.message).toContain(generalToken.label);
  });

  it('returns the live customer overview and token history', async () => {
    const overview = await api
      .get('/api/customer/overview')
      .set(auth(customer.token))
      .expect(200);
    expect(overview.body.data.activeTokens.length).toBe(2);
    expect(overview.body.data.today.generated).toBeGreaterThanOrEqual(2);
    expect(overview.body.data.unreadCount).toBeGreaterThanOrEqual(2);

    const detail = await api
      .get(`/api/customer/tokens/${generalToken.id}`)
      .set(auth(customer.token))
      .expect(200);
    expect(detail.body.data.token.id).toBe(generalToken.id);
    expect(detail.body.data.history.length).toBeGreaterThanOrEqual(1);
    expect(detail.body.data.history[0]).toHaveProperty('action');
  });

  it('prevents customers from reading another customer token', async () => {
    const forbidden = await api
      .get(`/api/customer/tokens/${generalToken.id}`)
      .set(auth(otherCustomer.token))
      .expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
  });

  it('cancels a waiting token once and records the transition', async () => {
    const cancelled = await api
      .post(`/api/customer/tokens/${billingToken.id}/cancel`)
      .set(auth(customer.token))
      .expect(200);
    expect(cancelled.body.data.token.status).toBe('CANCELLED');
    expect(cancelled.body.message).toContain('cancelled');

    const detail = await api
      .get(`/api/customer/tokens/${billingToken.id}`)
      .set(auth(customer.token))
      .expect(200);
    expect(detail.body.data.history.some((entry) => entry.action === 'CANCELLED_BY_CUSTOMER')).toBe(true);

    const again = await api
      .post(`/api/customer/tokens/${billingToken.id}/cancel`)
      .set(auth(customer.token))
      .expect(409);
    expect(again.body.error.code).toBe('INVALID_TRANSITION');
  });

  it('respects the administrator cancellation setting', async () => {
    await api
      .put('/api/admin/settings')
      .set(auth(admin.token))
      .send({ settings: { allow_customer_cancel: 'false' } })
      .expect(200);

    const blocked = await api
      .post(`/api/customer/tokens/${generalToken.id}/cancel`)
      .set(auth(customer.token))
      .expect(403);
    expect(blocked.body.error.message).toMatch(/disabled/i);

    await api
      .put('/api/admin/settings')
      .set(auth(admin.token))
      .send({ settings: { allow_customer_cancel: 'true' } })
      .expect(200);
  });

  it('stored customer notifications for token events', async () => {
    const notifications = await api
      .get('/api/customer/notifications?limit=50')
      .set(auth(customer.token))
      .expect(200);
    const titles = notifications.body.data.items.map((item) => item.title);
    expect(titles).toContain('Token generated');
    expect(titles).toContain('Token cancelled');

    const markAll = await api
      .post('/api/customer/notifications/read-all')
      .set(auth(customer.token))
      .expect(200);
    expect(markAll.body.data.updated).toBeGreaterThan(0);

    const after = await api
      .get('/api/customer/notifications?limit=1')
      .set(auth(customer.token))
      .expect(200);
    expect(after.body.data.unreadCount).toBe(0);
  });
});
