// QueueEase — Auth session E2E regression tests (Phase 5)
// Covers: logged-out bootstrap must not issue speculative refresh requests
// (session-hint cookie), logged-in reload restores the session with one
// refresh, and two tabs reloading concurrently stay authenticated
// (Web Locks cross-tab serialization in client/src/lib/api.js).
// Uses the real frontend (Vite :5173) + backend (Express :4000).

import { test, expect } from '@playwright/test';

const DEMO_CUSTOMER = { email: 'demo@queueease.local', password: 'Customer@123' };

function trackRefreshRequests(page) {
  const tracker = { count: 0 };
  page.on('request', (req) => {
    if (req.url().includes('/auth/refresh')) tracker.count += 1;
  });
  return tracker;
}

async function loginAsCustomer(page) {
  await page.goto('/login');
  await page.fill('input[name="email"]', DEMO_CUSTOMER.email);
  await page.fill('input[name="password"]', DEMO_CUSTOMER.password);
  await page.click('button:has-text("Sign in")');
  await expect(page).toHaveURL(/\/app\/customer\/dashboard/);
  await expect(page.locator('h1.page-title')).toContainText('Your live queue, at a glance');
}

test.describe('Auth session bootstrap and concurrency', () => {
  test('logged-out visits issue no speculative refresh request', async ({ page }) => {
    const tracker = trackRefreshRequests(page);

    await page.goto('/login');
    await expect(page.locator('input[name="email"]')).toBeVisible();
    await page.waitForTimeout(1000);
    expect(tracker.count).toBe(0);

    tracker.count = 0;
    await page.goto('/');
    await page.waitForTimeout(1000);
    expect(tracker.count).toBe(0);
    expect(page.url()).toMatch(/\/(login)?$/);
  });

  test('logged-in reload restores the session with exactly one refresh', async ({ page }) => {
    await loginAsCustomer(page);

    // The non-HttpOnly hint is what allows the reload bootstrap to refresh.
    const cookies = await page.context().cookies();
    const hint = cookies.find((cookie) => cookie.name === 'qe_session_hint');
    expect(hint?.value).toBe('1');
    expect(hint?.httpOnly).toBe(false);
    const refreshCookie = cookies.find((cookie) => cookie.name === 'qe_refresh');
    expect(refreshCookie?.httpOnly).toBe(true);

    const tracker = trackRefreshRequests(page);
    await page.reload();
    await expect(page.locator('h1.page-title')).toContainText('Your live queue, at a glance');
    await page.waitForTimeout(1000);
    expect(tracker.count).toBe(1);
  });

  test('two tabs reloading concurrently both stay authenticated', async ({ page }) => {
    await loginAsCustomer(page);

    const second = await page.context().newPage();
    await second.goto('/app/customer/dashboard');
    await expect(second.locator('h1.page-title')).toContainText('Your live queue, at a glance');

    const trackerA = trackRefreshRequests(page);
    const trackerB = trackRefreshRequests(second);

    await Promise.all([page.reload(), second.reload()]);
    await expect(page.locator('h1.page-title')).toContainText('Your live queue, at a glance', { timeout: 15000 });
    await expect(second.locator('h1.page-title')).toContainText('Your live queue, at a glance', { timeout: 15000 });
    await page.waitForTimeout(1000);

    // Neither tab was bounced to /login (family-revocation would do that),
    // and refreshes were serialized rather than duplicated against the
    // same cookie (at most one per tab).
    expect(page.url()).toMatch(/\/app\/customer\/dashboard/);
    expect(second.url()).toMatch(/\/app\/customer\/dashboard/);
    expect(trackerA.count + trackerB.count).toBeGreaterThan(0);
    expect(trackerA.count + trackerB.count).toBeLessThanOrEqual(2);

    // The shared session is still usable afterwards.
    await page.reload();
    await expect(page.locator('h1.page-title')).toContainText('Your live queue, at a glance');
  });
});
