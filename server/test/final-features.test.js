import { beforeAll, describe, expect, it } from 'vitest';
import {
  DEMO,
  api,
  auth,
  login,
  registerCustomer,
  resetRuntimeData,
} from './helpers.js';

describe('Final sprint features: feedback, public display, analytics and reports', () => {
  let admin;
  let staff;
  let general;
  let generalCounter;
  let customerCompleted;
  let customerOther;
  let customerServing;
  let customerWaiting;
  let tokenCompleted;
  let tokenServing;
  let tokenWaiting;

  beforeAll(async () => {
    await resetRuntimeData();
    admin = await login(DEMO.admin);
    staff = await login(DEMO.staff);

    const services = (await api.get('/api/public/services').expect(200)).body.data.services;
    general = services.find((service) => service.name === 'General Inquiry');
    expect(general).toBeTruthy();

    const counters = (await api.get('/api/admin/counters').set(auth(admin.token)).expect(200)).body
      .data.counters;
    generalCounter = counters.find((counter) => counter.service.name === 'General Inquiry');
    expect(generalCounter).toBeTruthy();

    customerCompleted = await registerCustomer({ name: 'Completed Customer' });
    customerOther = await registerCustomer({ name: 'Other Customer' });
    customerServing = await registerCustomer({ name: 'Serving Customer' });
    customerWaiting = await registerCustomer({ name: 'Waiting Customer' });

    // 1) A completed token at the general counter (also records service history).
    const generatedCompleted = await api
      .post('/api/customer/tokens')
      .set(auth(customerCompleted.token))
      .send({ serviceId: general.id })
      .expect(201);
    tokenCompleted = generatedCompleted.body.data.token;

    const calledCompleted = await api
      .post(`/api/staff/counters/${generalCounter.id}/call-next`)
      .set(auth(staff.token))
      .expect(200);
    expect(calledCompleted.body.data.token.id).toBe(tokenCompleted.id);

    await api
      .post(`/api/staff/tokens/${tokenCompleted.id}/complete`)
      .set(auth(staff.token))
      .send({ counterId: generalCounter.id })
      .expect(200);

    // 2) A token currently being served (CALLED) for the public display.
    const generatedServing = await api
      .post('/api/customer/tokens')
      .set(auth(customerServing.token))
      .send({ serviceId: general.id })
      .expect(201);
    tokenServing = generatedServing.body.data.token;

    const calledServing = await api
      .post(`/api/staff/counters/${generalCounter.id}/call-next`)
      .set(auth(staff.token))
      .expect(200);
    expect(calledServing.body.data.token.id).toBe(tokenServing.id);
    tokenServing = calledServing.body.data.token;
    expect(tokenServing.status).toBe('CALLED');

    // 3) A waiting token for "next up" on the public display.
    const generatedWaiting = await api
      .post('/api/customer/tokens')
      .set(auth(customerWaiting.token))
      .send({ serviceId: general.id })
      .expect(201);
    tokenWaiting = generatedWaiting.body.data.token;
    expect(tokenWaiting.status).toBe('WAITING');
  });

  it('accepts feedback only from the owning customer after completion, once per token', async () => {
    const notCompleted = await api
      .post(`/api/customer/tokens/${tokenServing.id}/feedback`)
      .set(auth(customerServing.token))
      .send({ rating: 5 })
      .expect(409);
    expect(notCompleted.body.error.code).toBe('TOKEN_NOT_COMPLETED');

    const notOwner = await api
      .post(`/api/customer/tokens/${tokenCompleted.id}/feedback`)
      .set(auth(customerOther.token))
      .send({ rating: 5 })
      .expect(403);
    expect(notOwner.body.error.code).toBe('FORBIDDEN');

    for (const payload of [{ rating: 0 }, { rating: 6 }, {}, { rating: 5, comment: 'x'.repeat(1001) }]) {
      const invalid = await api
        .post(`/api/customer/tokens/${tokenCompleted.id}/feedback`)
        .set(auth(customerCompleted.token))
        .send(payload)
        .expect(400);
      expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    }

    const submitted = await api
      .post(`/api/customer/tokens/${tokenCompleted.id}/feedback`)
      .set(auth(customerCompleted.token))
      .send({ rating: 5, comment: '  Great service at the counter.  ' })
      .expect(201);
    expect(submitted.body.data.feedback).toMatchObject({
      tokenId: tokenCompleted.id,
      customerId: customerCompleted.user.id,
      rating: 5,
      comment: 'Great service at the counter.',
    });

    const duplicate = await api
      .post(`/api/customer/tokens/${tokenCompleted.id}/feedback`)
      .set(auth(customerCompleted.token))
      .send({ rating: 4, comment: 'Second attempt' })
      .expect(409);
    expect(duplicate.body.error.code).toBe('FEEDBACK_EXISTS');

    const customerDetail = await api
      .get(`/api/customer/tokens/${tokenCompleted.id}`)
      .set(auth(customerCompleted.token))
      .expect(200);
    expect(customerDetail.body.data.token.feedback).toMatchObject({
      rating: 5,
      comment: 'Great service at the counter.',
    });

    const adminDetail = await api
      .get(`/api/admin/tokens/${tokenCompleted.id}`)
      .set(auth(admin.token))
      .expect(200);
    expect(adminDetail.body.data.token.feedback.rating).toBe(5);

    const history = await api
      .get('/api/customer/tokens')
      .query({ status: 'COMPLETED' })
      .set(auth(customerCompleted.token))
      .expect(200);
    const historyItem = history.body.data.items.find((item) => item.id === tokenCompleted.id);
    expect(historyItem?.feedback?.rating).toBe(5);
  });

  it('lists and filters feedback for administrators with a DB-driven summary', async () => {
    await api.get('/api/admin/feedback').set(auth(customerCompleted.token)).expect(403);
    await api.get('/api/admin/feedback').set(auth(staff.token)).expect(403);
    await api.get('/api/admin/feedback').expect(401);

    const listed = await api
      .get('/api/admin/feedback')
      .query({ rating: 5, serviceId: general.id, search: 'Great' })
      .set(auth(admin.token))
      .expect(200);

    expect(listed.body.data.items).toHaveLength(1);
    expect(listed.body.data.items[0]).toMatchObject({
      tokenId: tokenCompleted.id,
      tokenLabel: tokenCompleted.label,
      rating: 5,
      comment: 'Great service at the counter.',
    });
    expect(listed.body.data.items[0].service.name).toBe('General Inquiry');
    expect(listed.body.data.items[0].customer.name).toBe('Completed Customer');
    expect(listed.body.data.summary).toMatchObject({
      total: 1,
      averageRating: 5,
    });
    expect(listed.body.data.summary.distribution).toHaveLength(5);
    expect(listed.body.data.summary.distribution.find((entry) => entry.rating === 5)?.count).toBe(1);

    const noMatch = await api
      .get('/api/admin/feedback')
      .query({ rating: 1 })
      .set(auth(admin.token))
      .expect(200);
    expect(noMatch.body.data.items).toHaveLength(0);
    expect(noMatch.body.data.summary.total).toBe(1);

    const invalid = await api
      .get('/api/admin/feedback')
      .query({ rating: 6 })
      .set(auth(admin.token))
      .expect(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('serves an anonymous public queue display snapshot without customer PII', async () => {
    const response = await api.get('/api/public/queue-display').expect(200);
    expect(response.headers['cache-control']).toMatch(/no-store/i);

    const snapshot = response.body.data.snapshot;
    expect(snapshot.generatedAt).toBeTruthy();

    const service = snapshot.services.find((entry) => entry.id === general.id);
    expect(service).toBeTruthy();
    expect(service.name).toBe('General Inquiry');
    expect(service.waitingCount).toBeGreaterThanOrEqual(1);
    expect(service.calledCount).toBeGreaterThanOrEqual(1);
    expect(service.completedToday).toBeGreaterThanOrEqual(1);

    expect(service.nowServing).toContainEqual(
      expect.objectContaining({
        label: tokenServing.label,
        counterName: generalCounter.name,
      }),
    );
    expect(service.nextTokens).toContainEqual(
      expect.objectContaining({ label: tokenWaiting.label, position: 1 }),
    );
    expect(service.counters).toContainEqual(
      expect.objectContaining({
        name: generalCounter.name,
        currentToken: tokenServing.label,
      }),
    );

    const raw = JSON.stringify(snapshot);
    expect(raw).not.toContain('Serving Customer');
    expect(raw).not.toContain('Waiting Customer');
    expect(raw).not.toContain('Completed Customer');
    expect(raw).not.toContain(customerServing.user.email);
    expect(raw).not.toContain(customerWaiting.user.email);
    expect(raw).not.toContain(customerServing.user.phone);
    expect(raw).not.toMatch(/"customer"|"tokenId"|"email"|"phone"|"customerId"/i);
  });

  it('enriches analytics with range, period, service, staff and feedback metrics', async () => {
    const response = await api
      .get('/api/admin/analytics')
      .query({ range: '30' })
      .set(auth(admin.token))
      .expect(200);
    const data = response.body.data;

    expect(data.range).toBe(30);
    expect(data.series).toHaveLength(30);
    expect(data.peakHours).toHaveLength(24);
    expect(data.busiestHour).toBeTruthy();

    expect(data.rangeSummary).toMatchObject({
      generated: 3,
      completed: 1,
      cancelled: 0,
      skipped: 0,
      uniqueCustomers: 3,
    });
    expect(data.rangeSummary.completionRate).toBeGreaterThan(0);
    expect(data.rangeSummary.dailyAverageVisitors).toBeGreaterThan(0);

    for (const key of ['daily', 'weekly', 'monthly']) {
      expect(data.periodStats[key]).toMatchObject({
        generated: 3,
        completed: 1,
        cancelled: 0,
      });
      expect(data.periodStats[key]).toHaveProperty('avgWaitMinutes');
      expect(data.periodStats[key]).toHaveProperty('completionRate');
    }

    const todayEntry = data.series[data.series.length - 1];
    expect(todayEntry).toHaveProperty('visitors');
    expect(todayEntry).toHaveProperty('avgWaitMinutes');
    expect(todayEntry.generated).toBe(3);

    const service = data.serviceBreakdown.find((entry) => entry.serviceId === general.id);
    expect(service).toBeTruthy();
    expect(service).toMatchObject({ total: 3, completed: 1, uniqueCustomers: 3 });
    expect(service).toHaveProperty('avgWaitMinutes');
    expect(service).toHaveProperty('completionRate');

    const staffRow = data.staffPerformance.find((entry) => entry.staffId === staff.user.id);
    expect(staffRow).toBeTruthy();
    expect(staffRow.tokensCalled).toBe(2);
    expect(staffRow.completed).toBe(1);
    expect(staffRow.skipped).toBe(0);
    expect(staffRow.completionRate).toBe(50);

    expect(data.feedback).toMatchObject({ total: 1, averageRating: 5 });
    expect(data.feedback.distribution).toHaveLength(5);
  });

  it('exports feedback, staff performance and daily summary CSVs with date filters', async () => {
    const feedback = await api
      .get('/api/admin/reports/export')
      .query({ type: 'feedback' })
      .set(auth(admin.token))
      .expect(200);
    expect(feedback.headers['content-type']).toMatch(/text\/csv/);
    expect(feedback.headers['content-disposition']).toContain('queueease-feedback.csv');
    expect(feedback.text).toContain('Token,Service,Customer,Email,Rating,Comment,Submitted at');
    expect(feedback.text).toContain(tokenCompleted.label);
    expect(feedback.text).toContain('Great service at the counter.');

    const feedbackOutOfRange = await api
      .get('/api/admin/reports/export')
      .query({ type: 'feedback', to: '2000-01-01' })
      .set(auth(admin.token))
      .expect(200);
    expect(feedbackOutOfRange.text).not.toContain(tokenCompleted.label);

    const staffPerformance = await api
      .get('/api/admin/reports/export')
      .query({ type: 'staff-performance' })
      .set(auth(admin.token))
      .expect(200);
    expect(staffPerformance.headers['content-disposition']).toContain(
      'queueease-staff-performance.csv',
    );
    expect(staffPerformance.text).toContain(
      'Staff,Tokens called,Completed,Skipped,Avg service minutes,Completion %',
    );
    expect(staffPerformance.text).toContain(staff.user.name);

    const dailySummary = await api
      .get('/api/admin/reports/export')
      .query({ type: 'daily-summary' })
      .set(auth(admin.token))
      .expect(200);
    expect(dailySummary.headers['content-disposition']).toContain('queueease-daily-summary.csv');
    expect(dailySummary.text).toContain(
      'Date,Generated,Completed,Cancelled,Skipped,Avg wait minutes,Avg service minutes,Unique visitors',
    );
    expect(dailySummary.text).toContain(',3,1,0,0,');

    const dailyOutOfRange = await api
      .get('/api/admin/reports/export')
      .query({ type: 'daily-summary', to: '2000-01-01' })
      .set(auth(admin.token))
      .expect(200);
    const dataLines = dailyOutOfRange.text.trim().split(/\r?\n/);
    expect(dataLines).toHaveLength(1);

    const invalidDate = await api
      .get('/api/admin/reports/export')
      .query({ type: 'feedback', from: 'not-a-date' })
      .set(auth(admin.token))
      .expect(400);
    expect(invalidDate.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('stores whitespace-only comments as null on a newly completed token', async () => {
    await api
      .post(`/api/staff/tokens/${tokenServing.id}/complete`)
      .set(auth(staff.token))
      .send({ counterId: generalCounter.id })
      .expect(200);

    const called = await api
      .post(`/api/staff/counters/${generalCounter.id}/call-next`)
      .set(auth(staff.token))
      .expect(200);
    expect(called.body.data.token.id).toBe(tokenWaiting.id);

    await api
      .post(`/api/staff/tokens/${tokenWaiting.id}/complete`)
      .set(auth(staff.token))
      .send({ counterId: generalCounter.id })
      .expect(200);

    const submitted = await api
      .post(`/api/customer/tokens/${tokenWaiting.id}/feedback`)
      .set(auth(customerWaiting.token))
      .send({ rating: 4, comment: '   ' })
      .expect(201);
    expect(submitted.body.data.feedback.rating).toBe(4);
    expect(submitted.body.data.feedback.comment).toBeNull();

    const summary = await api
      .get('/api/admin/feedback')
      .set(auth(admin.token))
      .expect(200);
    expect(summary.body.data.summary).toMatchObject({ total: 2, averageRating: 4.5 });
  });
});
