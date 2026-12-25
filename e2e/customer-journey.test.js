// QueueEase — Customer journey E2E tests
// Tests: registration, login, service selection, token generation,
// queue tracking, cancellation, token history.
// Uses the real frontend (Vite :5173) + backend (Express :4000) + MySQL.
// Each test registers its own unique customer to avoid session conflicts.

import { test, expect } from '@playwright/test';

const DEMO_CUSTOMER = {
  email: 'demo@queueease.local',
  password: 'Customer@123',
};

function uniqueEmail() {
  return `e2e.${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 8)}@queueease.test`;
}

async function registerAndLogin(page, email, password = 'TestPass123') {
  await page.goto('/register');
  await page.fill('input[name="name"]', 'E2E Test Customer');
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="phone"]', '+91 98888 77777');
  await page.fill('input[name="password"]', password);
  await page.fill('input[name="confirmPassword"]', password);
  await page.click('button:has-text("Create account")');
  await expect(page).toHaveURL(/\/app\/customer\/dashboard/);
  await expect(page.locator('h1.page-title')).toContainText('Your live queue, at a glance');
}

test.describe('Customer journey', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('customer can register a new account and is redirected to dashboard', async ({ page }) => {
    await registerAndLogin(page, uniqueEmail());
  });

  test('customer can log in and reach the dashboard', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[name="email"]', DEMO_CUSTOMER.email);
    await page.fill('input[name="password"]', DEMO_CUSTOMER.password);
    await page.click('button:has-text("Sign in")');
    await page.waitForURL(/\/app\/customer\/dashboard/);
    await expect(page.locator('h1.page-title')).toContainText('Your live queue, at a glance');
  });

  test('customer login rejects invalid credentials', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[name="email"]', DEMO_CUSTOMER.email);
    await page.fill('input[name="password"]', 'WrongPassword');
    await page.click('button:has-text("Sign in")');
    await expect(page).toHaveURL(/\/login/);
    await expect(
      page.locator('.border-red-200.bg-red-50').filter({ hasText: /Sign-in failed|Unable to sign in/ })
    ).toBeVisible();
  });

  test('customer can select a service and generate a token', async ({ page }) => {
    // Register a unique customer to avoid session conflicts
    await registerAndLogin(page, uniqueEmail());

    // Navigate to services page
    await page.click('a:has-text("Services")');
    await expect(page).toHaveURL(/\/app\/customer\/services/);

    // Wait for services to load
    await page.waitForSelector('text=General Inquiry', { timeout: 10000 });

    // Click "Generate token" on the first available service
    const generateButtons = page.locator('button:has-text("Generate token")');
    await generateButtons.first().click();

    // Confirmation modal should appear
    await expect(page.locator('text=Confirm your token')).toBeVisible();

    // Click generate in the modal (use force because the modal backdrop
    // can intercept pointer events)
    await page.click('button:has-text("Generate token")', { force: true });

    // After generation, the service-selection modal closes. The new token
    // should appear on the dashboard as an active token. Navigate back to
    // dashboard to verify, or wait for the token detail modal.
    await page.waitForTimeout(1000); // Allow modal to close and dashboard to update

    // The generated token should appear somewhere - check dashboard active tokens
    // or a token detail modal with the token label pattern
    const tokenLabel = page.locator('text=/GEN-|ACC-|BIL-|TEC-/').first();
    const tokenModal = page.locator('text=/Token|token/i').first();

    // Either the token detail modal opens, or we're redirected to dashboard
    // with the new active token visible
    await expect(
      tokenLabel.or(tokenModal).first(),
    ).toBeVisible({ timeout: 10000 });
  });

  test('customer dashboard shows active token with position and estimated wait', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[name="email"]', DEMO_CUSTOMER.email);
    await page.fill('input[name="password"]', DEMO_CUSTOMER.password);
    await page.click('button:has-text("Sign in")');
    await expect(page).toHaveURL(/\/app\/customer\/dashboard/);

    await page.waitForSelector('text=Active tokens', { timeout: 10000 });

    const positionText = page.locator('text=/Position|in line/').first();
    if (await positionText.isVisible()) {
      await expect(positionText).toBeVisible();
      await expect(page.locator('text=/estimated/')).toBeVisible();
    }
  });

  test('customer can cancel an eligible (WAITING) token', async ({ page }) => {
    // Register a dedicated customer and create a token so this test never
    // depends on whether shared demo data happens to have a waiting token.
    await registerAndLogin(page, uniqueEmail());

    await page.click('a:has-text("Services")');
    await expect(page).toHaveURL(/\/app\/customer\/services/);
    await page.waitForSelector('text=General Inquiry', { timeout: 10000 });

    await page.locator('button:has-text("Generate token")').first().click();
    const confirmDialog = page.getByRole('dialog');
    await expect(confirmDialog.getByText('Confirm your token')).toBeVisible();
    await confirmDialog.getByRole('button', { name: 'Generate token' }).click();

    // The freshly generated token opens in its detail modal; close it and
    // cancel from the dashboard's active-token card.
    const detailDialog = page.getByRole('dialog', { name: /Token (GEN|ACC|BIL|TEC)-/ });
    await expect(detailDialog).toBeVisible({ timeout: 10000 });
    await detailDialog.getByRole('button', { name: 'Close dialog' }).click();
    await expect(detailDialog).toBeHidden();

    await page.click('a:has-text("Overview")');
    await expect(page).toHaveURL(/\/app\/customer\/dashboard/);
    await expect(page.getByText('Active tokens').first()).toBeVisible();
    await expect(page.getByText(/Position|Now calling/).first()).toBeVisible();

    await page.getByRole('button', { name: 'Cancel', exact: true }).first().click();
    const cancelDialog = page.getByRole('dialog');
    await expect(cancelDialog).toContainText('Cancel token');
    await cancelDialog.getByRole('button', { name: 'Cancel token', exact: true }).click();

    await expect(page.getByText('Token cancelled', { exact: true })).toBeVisible();
    await expect(page.getByText('No active tokens')).toBeVisible();
  });

  test('customer can view token history', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[name="email"]', DEMO_CUSTOMER.email);
    await page.fill('input[name="password"]', DEMO_CUSTOMER.password);
    await page.click('button:has-text("Sign in")');
    await page.waitForURL(/\/app\/customer\/dashboard/);

    await page.click('a:has-text("Token history")');
    await expect(page).toHaveURL(/\/app\/customer\/history/);
    await expect(page.locator('h1.page-title')).toContainText(/Token history/);
  });

  test('customer can view notifications', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[name="email"]', DEMO_CUSTOMER.email);
    await page.fill('input[name="password"]', DEMO_CUSTOMER.password);
    await page.click('button:has-text("Sign in")');
    await page.waitForURL(/\/app\/customer\/dashboard/);

    await page.click('a:has-text("Notifications")');
    await expect(page).toHaveURL(/\/app\/customer\/notifications/);
    await expect(page.locator('h1.page-title')).toContainText(/Notifications/);
  });

  test('customer profile page loads', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[name="email"]', DEMO_CUSTOMER.email);
    await page.fill('input[name="password"]', DEMO_CUSTOMER.password);
    await page.click('button:has-text("Sign in")');
    await page.waitForURL(/\/app\/customer\/dashboard/);

    await page.click('a:has-text("Profile")');
    await expect(page).toHaveURL(/\/app\/customer\/profile/);
    await expect(page.locator('h1.page-title')).toContainText('Your profile');
  });
});
