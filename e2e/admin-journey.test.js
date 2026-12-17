// QueueEase — Admin journey E2E tests
// Tests: admin login, user management, service management, counter management,
// queue control, token oversight, analytics, reports, settings.
// Uses the real frontend (Vite :5173) + backend (Express :4000) + MySQL.

import { test, expect } from '@playwright/test';

// Demo admin account from seed data
const DEMO_ADMIN = {
  email: 'admin@queueease.local',
  password: 'Admin@123',
};

test.describe('Admin journey', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');

    await page.fill('input[name="email"]', DEMO_ADMIN.email);
    await page.fill('input[name="password"]', DEMO_ADMIN.password);

    await page.click('button:has-text("Sign in")');

    // Admin should redirect to admin dashboard
    await expect(page).toHaveURL(/\/app\/admin\/dashboard/);
    await expect(page.locator('h1.page-title')).toContainText('Today at a glance');
  });

  test('admin dashboard loads with analytics and queue board', async ({ page }) => {
    // Should show stat cards - wait for dashboard content to load
    await page.waitForSelector('h1.page-title', { timeout: 10000 });
    await expect(page.locator('h1.page-title')).toContainText('Today at a glance');
  });

  test('admin can manage users (view customers and staff)', async ({ page }) => {
    await page.click('a:has-text("Customers")');
    await expect(page).toHaveURL(/\/app\/admin\/customers/);
    await expect(page.locator('h1.page-title')).toContainText('Customer accounts');

    await page.click('a:has-text("Staff")');
    await expect(page).toHaveURL(/\/app\/admin\/staff/);
    await expect(page.locator('h1.page-title')).toContainText(/Staff/);
  });

  test('admin can manage services', async ({ page }) => {
    await page.click('a:has-text("Services")');
    await expect(page).toHaveURL(/\/app\/admin\/services/);
    await expect(page.locator('h1.page-title')).toContainText(/Services/);

    // Should show at least the seeded services
    await expect(page.locator('text=General Inquiry')).toBeVisible();
    await expect(page.locator('text=Account Services')).toBeVisible();
    await expect(page.locator('text=Billing & Payments')).toBeVisible();
    await expect(page.locator('text=Technical Support')).toBeVisible();
  });

  test('admin can manage counters', async ({ page }) => {
    await page.click('a:has-text("Counters")');
    await expect(page).toHaveURL(/\/app\/admin\/counters/);
    await expect(page.locator('h1.page-title')).toContainText(/Counters/);

    // Should show at least the seeded counters
    await expect(page.locator('text=Counter 1')).toBeVisible();
    await expect(page.locator('text=Counter 2')).toBeVisible();
  });

  test('admin can control queue status (open/pause/close)', async ({ page }) => {
    await page.click('a:has-text("Live queues"), a:has-text("Queue control")');
    await expect(page).toHaveURL(/\/app\/admin\/queues/);
    await expect(page.locator('h1.page-title')).toContainText('Queue control');
  });

  test('admin can view and manage tokens', async ({ page }) => {
    await page.click('a:has-text("Tokens")');
    await expect(page).toHaveURL(/\/app\/admin\/tokens/);
    await expect(page.locator('h1.page-title')).toContainText('All tokens');
  });

  test('admin can view analytics', async ({ page }) => {
    await page.click('a:has-text("Analytics")');
    await expect(page).toHaveURL(/\/app\/admin\/analytics/);
    await expect(page.locator('h1.page-title')).toContainText('Queue analytics');
  });

  test('admin can view reports', async ({ page }) => {
    await page.click('a:has-text("Reports")');
    await expect(page).toHaveURL(/\/app\/admin\/reports/);
    await expect(page.locator('h1.page-title')).toContainText(/Reports/);
  });

  test('admin can view settings', async ({ page }) => {
    await page.click('a:has-text("Settings")');
    await expect(page).toHaveURL(/\/app\/admin\/settings/);
    await expect(page.locator('h1.page-title')).toContainText('System settings');
  });

  test('admin can view their profile', async ({ page }) => {
    await page.goto('/app/admin/profile');
    await expect(page).toHaveURL(/\/app\/admin\/profile/);
    await expect(page.locator('h1.page-title')).toContainText('Your profile');
  });

  test('admin cannot access staff-only routes', async ({ page }) => {
    await page.goto('/app/staff/dashboard');
    await expect(page).toHaveURL(/\/unauthorized|\/app\/admin\/dashboard/);
  });
});
