import { beforeAll, describe, expect, it } from 'vitest';
import {
  DEMO,
  api,
  auth,
  login,
  registerCustomer,
  resetRuntimeData,
} from './helpers.js';
import { pool } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { resetQrRateLimiter } from '../src/middleware/rateLimit.js';
import { generateQrPayload } from '../src/services/qrcode.service.js';

describe('QR token generation and staff scanning', () => {
  let admin;
  let staff;
  let staff2;
  let customer;
  let generalService;
  let billingService;
  let accountsService;
  let generalCounter;
  let accountsCounter;

  beforeAll(async () => {
    await resetRuntimeData();
    admin = await login(DEMO.admin);
    staff = await login(DEMO.staff);
    staff2 = await login(DEMO.staff2);
    customer = await login(DEMO.customer);

    const services = (await api.get('/api/public/services').expect(200)).body.data.services;
    generalService = services.find((service) => service.name === 'General Inquiry');
    billingService = services.find((service) => service.name === 'Billing & Payments');
    accountsService = services.find((service) => service.name === 'Account Services');
    expect(generalService).toBeTruthy();
    expect(billingService).toBeTruthy();
    expect(accountsService).toBeTruthy();

    const counters = (await api.get('/api/staff/overview').set(auth(staff.token)).expect(200)).body
      .data.counters;
    generalCounter = counters.find((counter) => counter.service.name === 'General Inquiry');
    accountsCounter = counters.find((counter) => counter.service.name === 'Account Services');
    expect(generalCounter).toBeTruthy();
    expect(accountsCounter).toBeTruthy();
  });

  async function createWaitingToken(serviceId, name = 'QR Test Customer') {
    const owner = await registerCustomer({ name });
    const response = await api
      .post('/api/customer/tokens')
      .set(auth(owner.token))
      .send({ serviceId })
      .expect(201);
    return { owner, token: response.body.data.token };
  }

  async function generateReference(ownerToken, tokenId) {
    const response = await api
      .get(`/api/public/qr/generate/${tokenId}`)
      .set(auth(ownerToken))
      .expect(200);
    expect(response.headers['cache-control']).toContain('no-store');
    expect(response.body.data.qrCode).toMatch(/^data:image\/png;base64,/);
    expect(response.body.data.payload).toHaveProperty('sig');
    expect(typeof response.body.data.reference).toBe('string');
    expect(response.body.data.reference).toBe(JSON.stringify(response.body.data.payload));
    return response.body.data.reference;
  }

  function scan(reference, token = staff.token) {
    return api.post('/api/staff/qr/scan').set(auth(token)).send({ reference });
  }

  async function latestScan(tokenId) {
    const [rows] = await pool.query(
      `SELECT result, failure_reason, nonce
       FROM token_scans WHERE token_id = ? ORDER BY scan_id DESC LIMIT 1`,
      [tokenId],
    );
    return rows[0];
  }

  it('rejects invalid scan parameters and unauthenticated requests', async () => {
    const missingAuth = await api.post('/api/staff/qr/scan').send({ reference: '{}' }).expect(401);
    expect(missingAuth.body.error.code).toBe('UNAUTHORIZED');

    const missingReference = await api
      .post('/api/staff/qr/scan')
      .set(auth(staff.token))
      .send({})
      .expect(400);
    expect(missingReference.body.error.code).toBe('VALIDATION_ERROR');

    const wrongType = await api
      .post('/api/staff/qr/scan')
      .set(auth(staff.token))
      .send({ reference: 12345 })
      .expect(400);
    expect(wrongType.body.error.code).toBe('VALIDATION_ERROR');

    const oversized = await api
      .post('/api/staff/qr/scan')
      .set(auth(staff.token))
      .send({ reference: 'x'.repeat(1025) })
      .expect(400);
    expect(oversized.body.error.code).toBe('VALIDATION_ERROR');

    await api
      .get('/api/public/qr/generate/not-a-number')
      .set(auth(customer.token))
      .expect(400);
    await api.get('/api/public/qr/generate/1').expect(401);

    // The unused query-string validation endpoint was removed; legacy links
    // must 404 without reflecting a signed reference from the query string.
    const legacyValidate = await api
      .get('/api/public/qr/validate')
      .query({ reference: JSON.stringify({ secret: 'do-not-reflect-reference' }) })
      .set(auth(customer.token))
      .expect(404);
    expect(legacyValidate.body.error.code).toBe('ROUTE_NOT_FOUND');
    expect(legacyValidate.body.error.message).toContain('/api/public/qr/validate');
    expect(JSON.stringify(legacyValidate.body)).not.toContain('do-not-reflect-reference');

    const customerScan = await scan('{}', customer.token).expect(403);
    expect(customerScan.body.error.code).toBe('FORBIDDEN');
    const adminScan = await scan('{}', admin.token).expect(403);
    expect(adminScan.body.error.code).toBe('FORBIDDEN');
  });

  it('requires customer ownership and role for public QR generation', async () => {
    const { owner, token } = await createWaitingToken(generalService.id, 'QR Owner');
    const other = await registerCustomer({ name: 'Other QR Customer' });
    await generateReference(owner.token, token.id);

    const otherGenerate = await api
      .get(`/api/public/qr/generate/${token.id}`)
      .set(auth(other.token))
      .expect(403);
    expect(otherGenerate.body.error.code).toBe('FORBIDDEN');

    const staffGenerate = await api
      .get(`/api/public/qr/generate/${token.id}`)
      .set(auth(staff.token))
      .expect(403);
    expect(staffGenerate.body.error.code).toBe('FORBIDDEN');

    const adminGenerate = await api
      .get(`/api/public/qr/generate/${token.id}`)
      .set(auth(admin.token))
      .expect(403);
    expect(adminGenerate.body.error.code).toBe('FORBIDDEN');
  });

  it('rejects wrong service and wrong counter staff assignments', async () => {
    const billing = await createWaitingToken(billingService.id, 'Billing QR Customer');
    const billingReference = await generateReference(billing.owner.token, billing.token.id);

    const wrongService = await scan(billingReference).expect(403);
    expect(wrongService.body.error.code).toBe('FORBIDDEN');
    expect(wrongService.body.error.message).toMatch(/not supported/i);
    expect((await latestScan(billing.token.id)).failure_reason).toBe('WRONG_SERVICE');

    const accounts = await createWaitingToken(accountsService.id, 'Accounts QR Customer');
    const accountsReference = await generateReference(accounts.owner.token, accounts.token.id);
    const called = await api
      .post(`/api/staff/counters/${accountsCounter.id}/call-next`)
      .set(auth(staff.token))
      .expect(200);
    expect(called.body.data.token.id).toBe(accounts.token.id);

    const extraCounter = await api
      .post('/api/admin/counters')
      .set(auth(admin.token))
      .send({
        counterName: 'QR Extra Accounts Counter',
        serviceId: accountsService.id,
        isAvailable: true,
        isActive: true,
      })
      .expect(201);
    await api
      .put(`/api/admin/counters/${extraCounter.body.data.counter.id}/staff`)
      .set(auth(admin.token))
      .send({ staffIds: [staff2.user.id] })
      .expect(200);

    const wrongCounter = await scan(accountsReference, staff2.token).expect(403);
    expect(wrongCounter.body.error.code).toBe('FORBIDDEN');
    expect(wrongCounter.body.error.message).toMatch(/another counter/i);
    expect((await latestScan(accounts.token.id)).failure_reason).toBe('WRONG_COUNTER');

    await api
      .post(`/api/staff/tokens/${accounts.token.id}/complete`)
      .set(auth(staff.token))
      .send({ counterId: accountsCounter.id })
      .expect(200);
  });

  it('rejects cancelled and completed tokens', async () => {
    const cancelled = await createWaitingToken(generalService.id, 'Cancelled QR Customer');
    const cancelledReference = await generateReference(
      cancelled.owner.token,
      cancelled.token.id,
    );
    await api
      .post(`/api/customer/tokens/${cancelled.token.id}/cancel`)
      .set(auth(cancelled.owner.token))
      .expect(200);

    const cancelledGenerate = await api
      .get(`/api/public/qr/generate/${cancelled.token.id}`)
      .set(auth(cancelled.owner.token))
      .expect(400);
    expect(cancelledGenerate.body.error.code).toBe('INELIGIBLE_TOKEN');

    const cancelledScan = await scan(cancelledReference).expect(409);
    expect(cancelledScan.body.error.code).toBe('TOKEN_NOT_ELIGIBLE');
    expect(cancelledScan.body.error.message).toMatch(/cancelled/i);

    const completed = await createWaitingToken(accountsService.id, 'Completed QR Customer');
    const completedReference = await generateReference(
      completed.owner.token,
      completed.token.id,
    );
    const called = await api
      .post(`/api/staff/counters/${accountsCounter.id}/call-next`)
      .set(auth(staff.token))
      .expect(200);
    expect(called.body.data.token.id).toBe(completed.token.id);
    await api
      .post(`/api/staff/tokens/${completed.token.id}/complete`)
      .set(auth(staff.token))
      .send({ counterId: accountsCounter.id })
      .expect(200);

    const completedGenerate = await api
      .get(`/api/public/qr/generate/${completed.token.id}`)
      .set(auth(completed.owner.token))
      .expect(400);
    expect(completedGenerate.body.error.code).toBe('INELIGIBLE_TOKEN');

    const completedScan = await scan(completedReference).expect(409);
    expect(completedScan.body.error.code).toBe('TOKEN_NOT_ELIGIBLE');
    expect(completedScan.body.error.message).toMatch(/completed/i);
  });

  it('rejects waiting tokens when the queue is paused or the token is stale', async () => {
    const paused = await createWaitingToken(generalService.id, 'Paused Queue QR Customer');
    const pausedReference = await generateReference(paused.owner.token, paused.token.id);

    await api
      .patch(`/api/admin/services/${generalService.id}/queue-status`)
      .set(auth(admin.token))
      .send({ status: 'PAUSED' })
      .expect(200);

    const pausedScan = await scan(pausedReference).expect(409);
    expect(pausedScan.body.error.code).toBe('QUEUE_NOT_OPEN');

    await api
      .patch(`/api/admin/services/${generalService.id}/queue-status`)
      .set(auth(admin.token))
      .send({ status: 'OPEN' })
      .expect(200);

    const stale = await createWaitingToken(generalService.id, 'Stale Queue QR Customer');
    const staleReference = await generateReference(stale.owner.token, stale.token.id);
    await pool.query(
      `UPDATE queues q
       JOIN tokens t ON t.queue_id = q.queue_id
       SET q.queue_date = DATE_SUB(q.queue_date, INTERVAL 1 DAY)
       WHERE t.token_id = ?`,
      [stale.token.id],
    );

    const staleGenerate = await api
      .get(`/api/public/qr/generate/${stale.token.id}`)
      .set(auth(stale.owner.token))
      .expect(400);
    expect(staleGenerate.body.error.code).toBe('INELIGIBLE_TOKEN');

    const staleScan = await scan(staleReference).expect(409);
    expect(staleScan.body.error.code).toBe('TOKEN_EXPIRED');
    expect((await latestScan(stale.token.id)).failure_reason).toBe('STALE_QUEUE');
  });

  it('enforces one consistent QR eligibility rule for generation and scanning', async () => {
    const paused = await createWaitingToken(generalService.id, 'Paused Eligibility Customer');
    const pausedReference = await generateReference(paused.owner.token, paused.token.id);
    const inactive = await createWaitingToken(generalService.id, 'Inactive Service Customer');
    const inactiveReference = await generateReference(inactive.owner.token, inactive.token.id);

    try {
      for (const queueStatus of ['PAUSED', 'CLOSED']) {
        await api
          .patch(`/api/admin/services/${generalService.id}/queue-status`)
          .set(auth(admin.token))
          .send({ status: queueStatus })
          .expect(200);

        const generatePaused = await api
          .get(`/api/public/qr/generate/${paused.token.id}`)
          .set(auth(paused.owner.token))
          .expect(400);
        expect(generatePaused.body.error.code).toBe('QUEUE_NOT_OPEN');

        const scanPaused = await scan(pausedReference).expect(409);
        expect(scanPaused.body.error.code).toBe('QUEUE_NOT_OPEN');
        expect((await latestScan(paused.token.id)).failure_reason).toBe('QUEUE_NOT_OPEN');
      }

      await api
        .patch(`/api/admin/services/${generalService.id}/queue-status`)
        .set(auth(admin.token))
        .send({ status: 'OPEN' })
        .expect(200);

      await api
        .patch(`/api/admin/services/${generalService.id}`)
        .set(auth(admin.token))
        .send({ isActive: false })
        .expect(200);

      const generateInactive = await api
        .get(`/api/public/qr/generate/${inactive.token.id}`)
        .set(auth(inactive.owner.token))
        .expect(400);
      expect(generateInactive.body.error.code).toBe('SERVICE_INACTIVE');

      const scanInactive = await scan(inactiveReference).expect(409);
      expect(scanInactive.body.error.code).toBe('SERVICE_INACTIVE');
      expect((await latestScan(inactive.token.id)).failure_reason).toBe('SERVICE_INACTIVE');
    } finally {
      await api
        .patch(`/api/admin/services/${generalService.id}/queue-status`)
        .set(auth(admin.token))
        .send({ status: 'OPEN' });
      await api
        .patch(`/api/admin/services/${generalService.id}`)
        .set(auth(admin.token))
        .send({ isActive: true });
    }
  });

  it('verifies customer-provided manual references for valid, invalid, expired and duplicate cases', async () => {
    const { owner, token } = await createWaitingToken(generalService.id, 'Manual QR Customer');
    const response = await api
      .get(`/api/public/qr/generate/${token.id}`)
      .set(auth(owner.token))
      .expect(200);
    const data = response.body.data;
    expect(data.issuedAt).toBe(new Date(data.payload.iat * 1000).toISOString());
    expect(data.expiresAt).toBe(new Date(data.payload.exp * 1000).toISOString());
    expect(data.reference).toBe(JSON.stringify(data.payload));

    const invalid = await scan('not-a-valid-reference').expect(400);
    expect(invalid.body.error.code).toBe('INVALID_QR');

    const expiredReference = JSON.stringify(
      generateQrPayload(token.id, {
        nowSeconds: Math.floor(Date.now() / 1000) - 600,
        ttlSeconds: 60,
      }),
    );
    const expired = await scan(expiredReference).expect(400);
    expect(expired.body.error.code).toBe('QR_EXPIRED');

    const valid = await scan(data.reference).expect(200);
    expect(valid.body.data.token.id).toBe(token.id);
    expect(valid.body.data.scan.result).toBe('SUCCESS');

    const duplicate = await scan(data.reference).expect(409);
    expect(duplicate.body.error.code).toBe('DUPLICATE_SCAN');
  });

  it('issues fresh references on regeneration and rejects older expired references', async () => {
    const { owner, token } = await createWaitingToken(generalService.id, 'Regeneration QR Customer');

    const olderExpiredReference = JSON.stringify(
      generateQrPayload(token.id, {
        nowSeconds: Math.floor(Date.now() / 1000) - 600,
        ttlSeconds: 60,
      }),
    );
    const expired = await scan(olderExpiredReference).expect(400);
    expect(expired.body.error.code).toBe('QR_EXPIRED');

    const first = await api
      .get(`/api/public/qr/generate/${token.id}`)
      .set(auth(owner.token))
      .expect(200);
    const second = await api
      .get(`/api/public/qr/generate/${token.id}`)
      .set(auth(owner.token))
      .expect(200);

    expect(second.body.data.payload.nonce).not.toBe(first.body.data.payload.nonce);
    expect(second.body.data.reference).not.toBe(first.body.data.reference);
    expect(Date.parse(second.body.data.expiresAt)).toBeGreaterThanOrEqual(
      Date.parse(first.body.data.expiresAt),
    );

    const scanned = await scan(second.body.data.reference).expect(200);
    expect(scanned.body.data.token.id).toBe(token.id);

    const oldStillBlocked = await scan(olderExpiredReference).expect(400);
    expect(oldStillBlocked.body.error.code).toBe('QR_EXPIRED');
    const duplicate = await scan(first.body.data.reference).expect(409);
    expect(duplicate.body.error.code).toBe('DUPLICATE_SCAN');
  });

  it('rejects expired QRs, tampered signatures and malformed payloads', async () => {
    const { owner, token } = await createWaitingToken(generalService.id, 'Expired QR Customer');

    const expired = generateQrPayload(token.id, {
      nowSeconds: Math.floor(Date.now() / 1000) - 600,
      ttlSeconds: 60,
    });
    const expiredReference = JSON.stringify(expired);

    const expiredScan = await scan(expiredReference).expect(400);
    expect(expiredScan.body.error.code).toBe('QR_EXPIRED');

    const validReference = await generateReference(owner.token, token.id);
    const tampered = JSON.parse(validReference);
    tampered.sig = `${tampered.sig.slice(0, -1)}${tampered.sig.endsWith('a') ? 'b' : 'a'}`;

    const badSignature = await scan(JSON.stringify(tampered)).expect(400);
    expect(badSignature.body.error.code).toBe('INVALID_QR');

    const malformed = await scan('not-json').expect(400);
    expect(malformed.body.error.code).toBe('INVALID_QR');

    const unknownReference = JSON.stringify(generateQrPayload(999999));
    const unknownScan = await scan(unknownReference).expect(404);
    expect(unknownScan.body.error.code).toBe('TOKEN_NOT_FOUND');

    const [successRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM token_scans WHERE token_id = ? AND result = 'SUCCESS'`,
      [token.id],
    );
    expect(Number(successRows[0].total)).toBe(0);
  });

  it('accepts a valid scan and returns a minimal safe token DTO', async () => {
    const { owner, token } = await createWaitingToken(generalService.id, 'Valid QR Customer');
    const reference = await generateReference(owner.token, token.id);

    const response = await scan(reference).expect(200);
    expect(response.body.success).toBe(true);
    expect(response.body.message).toContain(token.label);
    expect(response.body.data.scan.result).toBe('SUCCESS');
    expect(response.body.data.scan.id).toBeGreaterThan(0);
    expect(response.body.data.scan.scannedAt).toBeTruthy();
    const tokenData = response.body.data.token;
    expect(tokenData).toMatchObject({
      id: token.id,
      label: token.label,
      status: 'WAITING',
      service: { name: 'General Inquiry' },
      customer: { name: 'Valid QR Customer' },
    });
    expect(tokenData.position).toBeGreaterThanOrEqual(1);
    expect(Number.isNaN(Date.parse(tokenData.createdAt))).toBe(false);
    expect(Object.keys(tokenData.customer)).toEqual(['name']);
    expect(tokenData.customer).not.toHaveProperty('email');
    expect(tokenData.customer).not.toHaveProperty('phone');
    const serialized = JSON.stringify(response.body);
    expect(serialized).not.toMatch(/@queueease\.test/i);
    expect(serialized).not.toContain('98888');

    const recorded = await latestScan(token.id);
    expect(recorded.result).toBe('SUCCESS');
    expect(recorded.nonce).toMatch(/^[a-f0-9]{32}$/);
  });

  it('verifies a CALLED token for staff assigned to its serving counter', async () => {
    const { owner, token } = await createWaitingToken(accountsService.id, 'Called QR Customer');
    const called = await api
      .post(`/api/staff/counters/${accountsCounter.id}/call-next`)
      .set(auth(staff.token))
      .expect(200);
    expect(called.body.data.token.id).toBe(token.id);

    const reference = await generateReference(owner.token, token.id);
    const response = await scan(reference).expect(200);
    const tokenData = response.body.data.token;
    expect(tokenData).toMatchObject({
      id: token.id,
      label: token.label,
      status: 'CALLED',
      position: 0,
      service: { id: accountsService.id, name: accountsService.name },
      counter: { id: accountsCounter.id, name: accountsCounter.name },
      customer: { name: 'Called QR Customer' },
    });
    expect(Object.keys(tokenData.customer)).toEqual(['name']);
    expect(Number.isNaN(Date.parse(tokenData.createdAt))).toBe(false);
    expect(response.body.data.scan.result).toBe('SUCCESS');

    await api
      .post(`/api/staff/tokens/${token.id}/complete`)
      .set(auth(staff.token))
      .send({ counterId: accountsCounter.id })
      .expect(200);
  });

  it('prevents duplicate scans for the same token', async () => {
    const { owner, token } = await createWaitingToken(generalService.id, 'Duplicate QR Customer');
    const reference = await generateReference(owner.token, token.id);
    await scan(reference).expect(200);

    const duplicate = await scan(reference).expect(409);
    expect(duplicate.body.error.code).toBe('DUPLICATE_SCAN');
    expect((await latestScan(token.id)).failure_reason).toBe('DUPLICATE_SCAN');

    const freshReference = await generateReference(owner.token, token.id);
    const duplicateNewQr = await scan(freshReference).expect(409);
    expect(duplicateNewQr.body.error.code).toBe('DUPLICATE_SCAN');
  });

  it('serializes concurrent scans so only one succeeds', async () => {
    const { owner, token } = await createWaitingToken(generalService.id, 'Concurrent QR Customer');
    const reference = await generateReference(owner.token, token.id);

    const responses = await Promise.all([scan(reference), scan(reference)]);
    const statuses = responses.map((response) => response.status).sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);
    const conflict = responses.find((response) => response.status === 409);
    expect(conflict.body.error.code).toBe('DUPLICATE_SCAN');

    const [successRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM token_scans WHERE token_id = ? AND result = 'SUCCESS'`,
      [token.id],
    );
    expect(Number(successRows[0].total)).toBe(1);
  });

  it('rate limits QR generation per customer account with HTTP 429', async () => {
    await resetQrRateLimiter();
    const limited = await createWaitingToken(generalService.id, 'Rate Limited QR Customer');
    const other = await createWaitingToken(generalService.id, 'Unaffected QR Customer');

    try {
      for (let attempt = 0; attempt < env.QR_RATE_LIMIT_MAX; attempt += 1) {
        const response = await api
          .get('/api/public/qr/generate/not-a-number')
          .set(auth(limited.owner.token));
        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
      }

      const blocked = await api
        .get('/api/public/qr/generate/not-a-number')
        .set(auth(limited.owner.token));
      expect(blocked.status).toBe(429);
      expect(blocked.body.error.code).toBe('QR_RATE_LIMITED');
      expect(blocked.headers['retry-after']).toBeTruthy();

      // A different customer behind the same IP still has an independent bucket.
      const unaffected = await api
        .get('/api/public/qr/generate/not-a-number')
        .set(auth(other.owner.token));
      expect(unaffected.status).toBe(400);
    } finally {
      await resetQrRateLimiter();
    }
  });

  it('rate limits staff QR scans per staff account with HTTP 429', async () => {
    await resetQrRateLimiter();
    try {
      for (let attempt = 0; attempt < env.QR_RATE_LIMIT_MAX; attempt += 1) {
        const response = await api
          .post('/api/staff/qr/scan')
          .set(auth(staff.token))
          .send({});
        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
      }

      const blocked = await api
        .post('/api/staff/qr/scan')
        .set(auth(staff.token))
        .send({});
      expect(blocked.status).toBe(429);
      expect(blocked.body.error.code).toBe('QR_RATE_LIMITED');
      expect(blocked.headers['retry-after']).toBeTruthy();

      const otherStaff = await api
        .post('/api/staff/qr/scan')
        .set(auth(staff2.token))
        .send({});
      expect(otherStaff.status).toBe(400);
    } finally {
      await resetQrRateLimiter();
    }
  });
});
