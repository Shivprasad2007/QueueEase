// QueueEase — Final development sprint E2E coverage
// Covers: PWA assets/safety, public queue display + live updates, customer
// feedback submission + admin feedback monitoring, enriched analytics/reports.

/* global document, window */

import { expect, request, test } from '@playwright/test';

const API_BASE_URL = 'http://localhost:4000';

const DEMO_ADMIN = {
  email: 'admin@queueease.local',
  password: 'Admin@123',
};

const DEMO_STAFF = {
  email: 'staff@queueease.local',
  password: 'Staff@123',
};

function uniqueEmail() {
  return `e2e.final.${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 8)}@queueease.test`;
}

async function loginAs(page, credentials) {
  await page.goto('/login');
  await page.fill('input[name="email"]', credentials.email);
  await page.fill('input[name="password"]', credentials.password);
  await page.click('button:has-text("Sign in")');
}

async function apiLogin(api, credentials) {
  const response = await api.post('/api/auth/login', { data: credentials });
  expect(response.status()).toBe(200);
  return (await response.json()).data.token;
}

async function setGeneralQueueStatus(status) {
  const api = await request.newContext({ baseURL: API_BASE_URL });
  try {
    const adminToken = await apiLogin(api, DEMO_ADMIN);
    const servicesResponse = await api.get('/api/public/services');
    expect(servicesResponse.status()).toBe(200);
    const services = (await servicesResponse.json()).data.services;
    const general = services.find((service) => service.name === 'General Inquiry');
    expect(general).toBeTruthy();

    const response = await api.patch(`/api/admin/services/${general.id}/queue-status`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { status },
    });
    expect(response.status()).toBe(200);
  } finally {
    await api.dispose();
  }
}

/**
 * Puts the General Inquiry queue into a clean, open state:
 * resolves any active/skipped counter tokens, cancels waiting leftovers and
 * returns an API context plus auth headers for the test to drive its scenario.
 */
async function prepareGeneralQueue() {
  const api = await request.newContext({ baseURL: API_BASE_URL });
  try {
    const adminToken = await apiLogin(api, DEMO_ADMIN);
    const staffToken = await apiLogin(api, DEMO_STAFF);
    const adminHeaders = { Authorization: `Bearer ${adminToken}` };
    const staffHeaders = { Authorization: `Bearer ${staffToken}` };

    const servicesResponse = await api.get('/api/public/services');
    expect(servicesResponse.status()).toBe(200);
    const services = (await servicesResponse.json()).data.services;
    const general = services.find((service) => service.name === 'General Inquiry');
    expect(general).toBeTruthy();

    const openResponse = await api.patch(`/api/admin/services/${general.id}/queue-status`, {
      headers: adminHeaders,
      data: { status: 'OPEN' },
    });
    expect(openResponse.status()).toBe(200);

    const overviewResponse = await api.get('/api/staff/overview', { headers: staffHeaders });
    expect(overviewResponse.status()).toBe(200);
    const overview = (await overviewResponse.json()).data;
    const counter = overview.counters.find((item) => item.service.name === 'General Inquiry');
    expect(counter).toBeTruthy();

    const workspaceResponse = await api.get(`/api/staff/counters/${counter.id}/queue`, {
      headers: staffHeaders,
    });
    expect(workspaceResponse.status()).toBe(200);
    const workspace = (await workspaceResponse.json()).data;

    async function staffAction(tokenId, verb) {
      const response = await api.post(`/api/staff/tokens/${tokenId}/${verb}`, {
        headers: staffHeaders,
        data: { counterId: counter.id },
      });
      expect(response.status()).toBe(200);
    }

    if (workspace.currentToken) {
      await staffAction(workspace.currentToken.id, 'complete');
    }
    for (const skipped of workspace.skipped || []) {
      await staffAction(skipped.id, 'call-again');
      await staffAction(skipped.id, 'complete');
    }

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

    return { api, general, counter, adminHeaders, staffHeaders, staffAction };
  } catch (error) {
    await api.dispose();
    throw error;
  }
}

async function registerCustomerViaApi(api, { name, email }) {
  const password = 'TestPass123';
  const response = await api.post('/api/auth/register', {
    data: { name, email, phone: '+91 98888 77777', password },
  });
  expect(response.status()).toBe(201);
  const data = (await response.json()).data;
  return { token: data.token, user: data.user, email, password };
}

test.describe('Final development sprint', () => {
  // Preserve the queue state later journey tests expect (same cleanup contract
  // used by the QR workflow suite).
  test.afterAll(async () => {
    await setGeneralQueueStatus('CLOSED');
  });

  test('PWA manifest, icons and safe service worker are served', async ({ page, request: apiRequest }) => {
    const manifestResponse = await apiRequest.get('/manifest.webmanifest');
    expect(manifestResponse.status()).toBe(200);
    const manifest = await manifestResponse.json();
    expect(manifest.short_name).toBe('QueueEase');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);

    for (const icon of manifest.icons) {
      const iconResponse = await apiRequest.get(icon.src);
      expect(iconResponse.status(), `icon ${icon.src}`).toBe(200);
      expect(iconResponse.headers()['content-type']).toMatch(/image\/(png|svg\+xml)/);
    }

    const swResponse = await apiRequest.get('/sw.js');
    expect(swResponse.status()).toBe(200);
    const swSource = await swResponse.text();
    expect(swSource).toContain("url.pathname.startsWith('/api')");
    expect(swSource).toContain("url.pathname.startsWith('/socket.io')");
    expect(swSource).toContain("request.headers.has('authorization')");

    await page.goto('/');
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
      'href',
      '/icons/apple-touch-icon.png',
    );
  });

  test('public display board shows live anonymous tokens and updates when cancelled', async ({ page }) => {
    const context = await prepareGeneralQueue();
    try {
      const email = uniqueEmail();
      const customer = await registerCustomerViaApi(context.api, {
        name: 'Display Board Secret Name',
        email,
      });
      const generated = await context.api.post('/api/customer/tokens', {
        headers: { Authorization: `Bearer ${customer.token}` },
        data: { serviceId: context.general.id },
      });
      expect(generated.status()).toBe(201);
      const token = (await generated.json()).data.token;

      await page.goto('/queue-display');
      await expect(page.getByRole('heading', { name: 'Now serving' })).toBeVisible();
      await expect(page.getByText('Public display board')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'General Inquiry' })).toBeVisible();
      await expect(page.locator('main')).toContainText(token.label);
      await expect(page.locator('main')).not.toContainText('Display Board Secret Name');
      await expect(page.locator('main')).not.toContainText(email);

      // The live indicator turns on only after the public namespace connects.
      await expect(page.getByText('Live', { exact: true })).toBeVisible({ timeout: 15000 });

      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.getByRole('heading', { name: 'Now serving' })).toBeVisible();
      const hasHorizontalOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(hasHorizontalOverflow).toBe(false);

      const cancelled = await context.api.post(`/api/customer/tokens/${token.id}/cancel`, {
        headers: { Authorization: `Bearer ${customer.token}` },
      });
      expect(cancelled.status()).toBe(200);

      await expect(page.locator('main')).not.toContainText(token.label, { timeout: 10000 });
    } finally {
      await context.api.dispose();
    }
  });

  test('customer submits one star rating and admin reviews it', async ({ page }) => {
    const context = await prepareGeneralQueue();
    try {
      const email = uniqueEmail();
      const customer = await registerCustomerViaApi(context.api, {
        name: 'Feedback E2E Customer',
        email,
      });
      const generated = await context.api.post('/api/customer/tokens', {
        headers: { Authorization: `Bearer ${customer.token}` },
        data: { serviceId: context.general.id },
      });
      expect(generated.status()).toBe(201);
      const token = (await generated.json()).data.token;

      const called = await context.api.post(`/api/staff/counters/${context.counter.id}/call-next`, {
        headers: context.staffHeaders,
      });
      expect(called.status()).toBe(200);
      expect((await called.json()).data.token.id).toBe(token.id);

      const completed = await context.api.post(`/api/staff/tokens/${token.id}/complete`, {
        headers: context.staffHeaders,
        data: { counterId: context.counter.id },
      });
      expect(completed.status()).toBe(200);

      await loginAs(page, { email: customer.email, password: customer.password });
      await expect(page).toHaveURL(/\/app\/customer\/dashboard/);

      await page.click('a:has-text("Token history")');
      await expect(page).toHaveURL(/\/app\/customer\/history/);
      await expect(page.locator('h1.page-title')).toContainText(/Token history/);

      const row = page.locator('tr', { hasText: token.label }).first();
      await expect(row).toBeVisible();
      await row.getByRole('button', { name: 'Rate / details' }).click();

      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText('Rate your service')).toBeVisible();

      await dialog.getByRole('button', { name: 'Rate 5 out of 5 stars' }).click();
      await dialog.getByLabel('Comment (optional)').fill('Excellent service, very quick.');
      await dialog.getByRole('button', { name: /Submit feedback/ }).click();

      await expect(dialog.getByText('Customer feedback')).toBeVisible();
      await expect(dialog).toContainText('5/5');
      await expect(dialog).toContainText('Excellent service, very quick.');
      await dialog.getByRole('button', { name: 'Close dialog' }).click();
      await expect(dialog).toBeHidden();

      await page.locator('button[aria-label="Sign out"]').click();
      await expect(page).toHaveURL(/\/login/);

      await loginAs(page, DEMO_ADMIN);
      await expect(page).toHaveURL(/\/app\/admin\/dashboard/);

      await page.click('a:has-text("Feedback")');
      await expect(page).toHaveURL(/\/app\/admin\/feedback/);
      await expect(page.locator('h1.page-title')).toContainText(/Feedback/);
      await expect(page.locator('table')).toContainText(token.label);
      await expect(page.locator('table')).toContainText('Feedback E2E Customer');
      await expect(page.locator('table')).toContainText('Excellent service, very quick.');
    } finally {
      await context.api.dispose();
    }
  });

  test('admin analytics and reports expose the enriched views and new exports', async ({ page }) => {
    await loginAs(page, DEMO_ADMIN);
    await expect(page).toHaveURL(/\/app\/admin\/dashboard/);

    await page.click('a:has-text("Analytics")');
    await expect(page).toHaveURL(/\/app\/admin\/analytics/);
    await expect(page.locator('h1.page-title')).toContainText('Queue analytics');
    await expect(page.getByText('Daily visitors & average wait')).toBeVisible();
    await expect(page.getByText('This week')).toBeVisible();
    await expect(page.getByText('This month')).toBeVisible();
    await expect(page.getByText('Daily summary')).toHaveCount(0);
    await expect(page.getByText('Staff performance').first()).toBeVisible();
    await expect(page.getByText('Customer feedback').first()).toBeVisible();

    await page.click('a:has-text("Reports")');
    await expect(page).toHaveURL(/\/app\/admin\/reports/);
    await expect(page.locator('h1.page-title')).toContainText(/Reports/);
    await expect(page.getByRole('button', { name: /Customer feedback/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Staff performance/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Daily summary/ })).toBeVisible();

    await page.getByRole('button', { name: /Daily summary/ }).click();
    await expect(
      page.getByText(
        'Date, generated, completed, cancelled, skipped, avg wait, avg service, unique visitors',
      ),
    ).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download Daily summary', exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('queueease-daily-summary.csv');
  });
});
