// QueueEase — Staff journey E2E tests
// Tests: staff login, counter workspace, call next, recall, skip, call again, complete.
// Uses the real frontend (Vite :5173) + backend (Express :4000) + MySQL.
//
// Setup flow for staff operations:
//   1. Log in as Admin
//   2. Open the "General Inquiry" queue on /app/admin/queues
//   3. Verify queue status is OPEN (the card's Open button becomes disabled)
//   4. Seed one WAITING token via the API (resolving tokens left active at
//      the counter by earlier tests) so "Call next" has a token to call
//   5. Log out as Admin
//   6. Log in as Staff
//   7. Perform staff operations on the assigned counter

import { request, test, expect } from '@playwright/test';

// Demo accounts from seed data
const DEMO_STAFF = {
  email: 'staff@queueease.local',
  password: 'Staff@123',
};

const DEMO_ADMIN = {
  email: 'admin@queueease.local',
  password: 'Admin@123',
};

// Log in as a given role
async function loginAs(page, email, password) {
  await page.goto('/login');
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('button:has-text("Sign in")');
}

// Log out via the dashboard layout's sidebar sign-out button. It is
// icon-only (aria-label="Sign out", no text), so text-based selectors never
// match it; the "Sign out" text item only exists inside the account menu.
async function logout(page) {
  await page.locator('button[aria-label="Sign out"]').click();
}

async function apiLogin(api, credentials) {
  const response = await api.post('/api/auth/login', { data: credentials });
  expect(response.status()).toBe(200);
  return (await response.json()).data.token;
}

// Seed exactly one WAITING token in the General Inquiry queue for the staff
// tests. Tokens left active at the counter by earlier tests are resolved
// first (complete the current call, re-call + complete skipped tokens,
// cancel waiting leftovers) so every test starts from the same state.
// Runs on a dedicated API request context so browser cookies stay untouched.
async function seedWaitingToken() {
  const api = await request.newContext({ baseURL: 'http://localhost:4000' });
  try {
    const servicesResponse = await api.get('/api/public/services');
    expect(servicesResponse.status()).toBe(200);
    const services = (await servicesResponse.json()).data.services;
    const general = services.find((service) => service.name === 'General Inquiry');
    expect(general).toBeTruthy();

    // Resolve leftovers at the General Inquiry counter (staff API).
    const staffHeaders = { Authorization: `Bearer ${await apiLogin(api, DEMO_STAFF)}` };
    const overviewResponse = await api.get('/api/staff/overview', { headers: staffHeaders });
    expect(overviewResponse.status()).toBe(200);
    const overview = (await overviewResponse.json()).data;
    const counter = overview.counters.find((item) => item.service.name === 'General Inquiry');
    expect(counter).toBeTruthy();

    const queueResponse = await api.get(`/api/staff/counters/${counter.id}/queue`, {
      headers: staffHeaders,
    });
    expect(queueResponse.status()).toBe(200);
    const workspace = (await queueResponse.json()).data;

    async function staffTokenAction(tokenId, verb) {
      const response = await api.post(`/api/staff/tokens/${tokenId}/${verb}`, {
        headers: staffHeaders,
        data: { counterId: counter.id },
      });
      expect(response.status()).toBe(200);
    }

    if (workspace.currentToken) {
      await staffTokenAction(workspace.currentToken.id, 'complete');
    }
    for (const skipped of workspace.skipped || []) {
      await staffTokenAction(skipped.id, 'call-again');
      await staffTokenAction(skipped.id, 'complete');
    }

    // Cancel any waiting leftovers so the FIFO head is this test's token.
    const adminHeaders = { Authorization: `Bearer ${await apiLogin(api, DEMO_ADMIN)}` };
    const waitingResponse = await api.get(
      `/api/admin/tokens?status=WAITING&serviceId=${general.id}&limit=100`,
      { headers: adminHeaders },
    );
    expect(waitingResponse.status()).toBe(200);
    const waitingItems = (await waitingResponse.json()).data.items;
    for (const item of waitingItems) {
      const cancelled = await api.post(`/api/admin/tokens/${item.id}/cancel`, {
        headers: adminHeaders,
      });
      expect(cancelled.status()).toBe(200);
    }

    // Fresh customer (one active token per customer per queue) + token.
    const email = `e2e.${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 8)}@queueease.test`;
    const registerResponse = await api.post('/api/auth/register', {
      data: {
        name: 'E2E Staff Setup Customer',
        email,
        phone: '+91 98888 77777',
        password: 'TestPass123',
      },
    });
    expect(registerResponse.status()).toBe(201);
    const customerToken = (await registerResponse.json()).data.token;

    const tokenResponse = await api.post('/api/customer/tokens', {
      headers: { Authorization: `Bearer ${customerToken}` },
      data: { serviceId: general.id },
    });
    expect(tokenResponse.status()).toBe(201);
    expect((await tokenResponse.json()).data.token.status).toBe('WAITING');
  } finally {
    await api.dispose();
  }
}

// Open the General Inquiry queue as admin so staff can call tokens, then seed
// a waiting token (see seedWaitingToken). Queue-opening is driven through the
// real admin UI, scoped to the General Inquiry card: a page-wide
// button:has-text("Open") also matches the status-filter button rendered
// before the cards, which would only filter the list instead of opening the
// queue.
async function openGeneralInquiryQueue(page) {
  await loginAs(page, DEMO_ADMIN.email, DEMO_ADMIN.password);
  await expect(page).toHaveURL(/\/app\/admin\/dashboard/);

  // Navigate to queue control
  await page.click('a:has-text("Live queues")');
  await expect(page).toHaveURL(/\/app\/admin\/queues/);

  // Scope actions to the General Inquiry card (title is an <h2> in section.card).
  const card = page.locator('section.card').filter({
    has: page.getByRole('heading', { name: 'General Inquiry' }),
  });
  await expect(card).toBeVisible();

  // Click the card's own "Open" button (skipped when the queue is already open).
  const openButton = card.getByRole('button', { name: 'Open', exact: true });
  if (await openButton.isEnabled()) {
    await openButton.click();
  }
  // The Open button is disabled while the queue is OPEN — wait for that state
  // instead of fixed sleeps.
  await expect(openButton).toBeDisabled();

  // Give staff a token to call.
  await seedWaitingToken();

  // Log out as admin
  await logout(page);
  await expect(page).toHaveURL(/\/login/);
}

// Log in as staff and verify dashboard
async function loginAsStaff(page) {
  await loginAs(page, DEMO_STAFF.email, DEMO_STAFF.password);
  await expect(page).toHaveURL(/\/app\/staff\/dashboard/);
  await expect(page.locator('h1.page-title')).toContainText('Serve the live queue');
}

test.describe('Staff journey', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('Call Next is disabled when the queue is not open', async ({ page }) => {
    // Log in as staff without opening any queue
    await loginAsStaff(page);

    // Wait for dashboard to load
    await page.waitForSelector('text=Counter', { timeout: 10000 });

    // The Call next button should be disabled because the queue is not_opened
    const callNextButton = page.locator('button:has-text("Call next")').first();
    await expect(callNextButton).toBeDisabled();
    await expect(callNextButton).toHaveAttribute('disabled');
  });

  test('staff dashboard loads with assigned counters after queue is open', async ({ page }) => {
    // Admin opens the General Inquiry queue first
    await openGeneralInquiryQueue(page);

    // Now log in as staff
    await loginAsStaff(page);

    // Should show at least one assigned counter — the "Counter" card only
    // renders when the staff member has counters assigned (a bare
    // text=Counter matches many labels and would strict-mode fail).
    await expect(page.getByRole('heading', { name: 'Counter', exact: true })).toBeVisible();
  });

  test('staff can call the next token', async ({ page }) => {
    // Admin opens the queue
    await openGeneralInquiryQueue(page);

    // Log in as staff
    await loginAsStaff(page);

    // Ensure counter is open
    const openButton = page.locator('button:has-text("Open counter")').first();
    if (await openButton.isVisible()) {
      await openButton.click();
      await expect(page.locator('.border-emerald-200.bg-emerald-50')).toBeVisible();
    }

    // Click "Call next"
    await page.getByRole('button', { name: 'Call next', exact: true }).click();

    // Should show the called token
    await expect(page.locator('text=/Now calling|Now serving/')).toBeVisible();
  });

  test('staff can recall a called token', async ({ page }) => {
    // Admin opens the queue
    await openGeneralInquiryQueue(page);

    // Log in as staff
    await loginAsStaff(page);

    // Ensure counter is open
    const openButton = page.locator('button:has-text("Open counter")').first();
    if (await openButton.isVisible()) {
      await openButton.click();
      await expect(page.locator('.border-emerald-200.bg-emerald-50')).toBeVisible();
    }

    // Call a token first
    await page.getByRole('button', { name: 'Call next', exact: true }).click();
    await expect(page.locator('text=/Now calling|Now serving/')).toBeVisible();

    // Click Recall
    await page.click('button:has-text("Recall")');
    await expect(page.locator('text=Token recalled')).toBeVisible();
  });

  test('staff can skip a called token (no-show)', async ({ page }) => {
    // Admin opens the queue
    await openGeneralInquiryQueue(page);

    // Log in as staff
    await loginAsStaff(page);

    // Ensure counter is open
    const openButton = page.locator('button:has-text("Open counter")').first();
    if (await openButton.isVisible()) {
      await openButton.click();
      await expect(page.locator('.border-emerald-200.bg-emerald-50')).toBeVisible();
    }

    // Call a token first
    await page.getByRole('button', { name: 'Call next', exact: true }).click();
    await expect(page.locator('text=/Now calling|Now serving/')).toBeVisible();

    // Click Skip (No-show)
    await page.click('button:has-text("No-show")');
    await expect(page.locator('text=Token skipped')).toBeVisible();
  });

  test('staff can call again a skipped token', async ({ page }) => {
    // Admin opens the queue
    await openGeneralInquiryQueue(page);

    // Log in as staff
    await loginAsStaff(page);

    // Ensure counter is open
    const openButton = page.locator('button:has-text("Open counter")').first();
    if (await openButton.isVisible()) {
      await openButton.click();
      await expect(page.locator('.border-emerald-200.bg-emerald-50')).toBeVisible();
    }

    // Call a token, skip it, then call again
    await page.getByRole('button', { name: 'Call next', exact: true }).click();
    await expect(page.locator('text=/Now calling|Now serving/')).toBeVisible();
    await page.click('button:has-text("No-show")');
    await expect(page.locator('text=Token skipped')).toBeVisible();

    // Click Call Again
    await page.click('button:has-text("Call again")');
    await expect(page.locator('text=Token called again')).toBeVisible();
  });

  test('staff can complete a called token', async ({ page }) => {
    // Admin opens the queue
    await openGeneralInquiryQueue(page);

    // Log in as staff
    await loginAsStaff(page);

    // Ensure counter is open
    const openButton = page.locator('button:has-text("Open counter")').first();
    if (await openButton.isVisible()) {
      await openButton.click();
      await expect(page.locator('.border-emerald-200.bg-emerald-50')).toBeVisible();
    }

    // Call a token then complete it
    await page.getByRole('button', { name: 'Call next', exact: true }).click();
    await expect(page.locator('text=/Now calling|Now serving/')).toBeVisible();
    await page.click('button:has-text("Complete")');
    await expect(page.locator('text=Service completed')).toBeVisible();
  });

  test('staff cannot access admin routes', async ({ page }) => {
    await loginAs(page, DEMO_STAFF.email, DEMO_STAFF.password);
    await expect(page).toHaveURL(/\/app\/staff\/dashboard/);

    await page.goto('/app/admin/dashboard');
    await expect(page).toHaveURL(/\/unauthorized|\/app\/staff\/dashboard/);
  });

  test('staff can view their counters page', async ({ page }) => {
    await loginAsStaff(page);

    await page.click('a:has-text("My counters")');
    await expect(page).toHaveURL(/\/app\/staff\/counters/);
    await expect(page.locator('h1.page-title')).toContainText(/My counters|Service points/);
  });

  test('staff can view their profile', async ({ page }) => {
    await loginAsStaff(page);

    await page.click('a:has-text("Profile")');
    await expect(page).toHaveURL(/\/app\/staff\/profile/);
    await expect(page.locator('h1.page-title')).toContainText('Your profile');
  });
});
