// QueueEase — Error handling and security E2E tests
// Tests: invalid inputs, unauthorized access, role boundaries, error states.
// Uses the real frontend (Vite :5173) + backend (Express :4000) + MySQL.

import { test, expect } from '@playwright/test';

test.describe('Error handling and security', () => {
  test.describe('Login validation', () => {
    test('rejects empty email and password', async ({ page }) => {
      await page.goto('/login');

      await page.click('button:has-text("Sign in")');

      // Should show field validation errors
      await expect(page.locator('text=/Enter your email/')).toBeVisible();
      await expect(page.locator('text=/Enter your password/')).toBeVisible();
    });

    test('rejects invalid email format', async ({ page }) => {
      await page.goto('/login');

      await page.fill('input[name="email"]', 'not-an-email');
      await page.fill('input[name="password"]', 'Password123');

      await page.click('button:has-text("Sign in")');

      // Should show field validation error
      await expect(
        page.locator('.field-error, .text-red').filter({ hasText: /valid email/ }).first(),
      ).toBeVisible();
    });

    test('rejects wrong credentials', async ({ page }) => {
      await page.goto('/login');

      await page.fill('input[name="email"]', 'demo@queueease.local');
      await page.fill('input[name="password"]', 'WrongPassword');

      await page.click('button:has-text("Sign in")');

      await expect(page).toHaveURL(/\/login/);
      await expect(page.locator('text=/Sign-in failed|Unable to sign in/')).toBeVisible();
    });
  });

  test.describe('Registration validation', () => {
    test('rejects short password', async ({ page }) => {
      await page.goto('/register');

      await page.fill('input[name="name"]', 'Test User');
      await page.fill('input[name="email"]', `e2e.${Date.now()}@queueease.test`);
      await page.fill('input[name="phone"]', '+91 98888 77777');
      await page.fill('input[name="password"]', 'short');
      await page.fill('input[name="confirmPassword"]', 'short');

      await page.click('button:has-text("Create account")');

      await expect(page.locator('text=/at least 8 characters/')).toBeVisible();
    });

    test('rejects mismatched passwords', async ({ page }) => {
      await page.goto('/register');

      await page.fill('input[name="name"]', 'Test User');
      await page.fill('input[name="email"]', `e2e.${Date.now()}@queueease.test`);
      await page.fill('input[name="phone"]', '+91 98888 77777');
      await page.fill('input[name="password"]', 'TestPass123');
      await page.fill('input[name="confirmPassword"]', 'DifferentPass123');

      await page.click('button:has-text("Create account")');

      await expect(page.locator('text=/Passwords do not match/')).toBeVisible();
    });

    test('rejects duplicate email', async ({ page }) => {
      await page.goto('/register');

      await page.fill('input[name="name"]', 'Duplicate User');
      await page.fill('input[name="email"]', 'demo@queueease.local');
      await page.fill('input[name="phone"]', '+91 98888 77777');
      await page.fill('input[name="password"]', 'TestPass123');
      await page.fill('input[name="confirmPassword"]', 'TestPass123');

      await page.click('button:has-text("Create account")');

      await expect(page).toHaveURL(/\/register/);
      await expect(
        page.locator('.field-error, .text-red, .border-red-200.bg-red-50').filter({
          hasText: /already exists/,
        }),
      ).toBeVisible();
    });
  });

  test.describe('Role-based access control', () => {
    test('customer cannot access staff routes', async ({ page }) => {
      await page.goto('/login');
      await page.fill('input[name="email"]', 'demo@queueease.local');
      await page.fill('input[name="password"]', 'Customer@123');
      await page.click('button:has-text("Sign in")');
      await page.waitForURL(/\/app\/customer\/dashboard/);
      await expect(page).toHaveURL(/\/app\/customer\/dashboard/);

      // Try to access staff dashboard directly
      await page.goto('/app/staff/dashboard');
      await expect(page).toHaveURL(/\/unauthorized|\/app\/customer\/dashboard/);
    });

    test('customer cannot access admin routes', async ({ page }) => {
      await page.goto('/login');
      await page.fill('input[name="email"]', 'demo@queueease.local');
      await page.fill('input[name="password"]', 'Customer@123');
      await page.click('button:has-text("Sign in")');
      await page.waitForURL(/\/app\/customer\/dashboard/);
      await expect(page).toHaveURL(/\/app\/customer\/dashboard/);

      await page.goto('/app/admin/dashboard');
      await expect(page).toHaveURL(/\/unauthorized|\/app\/customer\/dashboard/);
    });

    test('staff cannot access admin routes', async ({ page }) => {
      await page.goto('/login');
      await page.fill('input[name="email"]', 'staff@queueease.local');
      await page.fill('input[name="password"]', 'Staff@123');
      await page.click('button:has-text("Sign in")');
      await page.waitForURL(/\/app\/staff\/dashboard/);
      await expect(page).toHaveURL(/\/app\/staff\/dashboard/);

      await page.goto('/app/admin/dashboard');
      await expect(page).toHaveURL(/\/unauthorized|\/app\/staff\/dashboard/);
    });
  });

  test.describe('Unauthenticated access', () => {
    test('redirects to login when accessing protected routes without session', async ({ page }) => {
      // Clear any existing session by going to login and not logging in
      await page.goto('/app/customer/dashboard');
      await expect(page).toHaveURL(/\/login/);
    });

    test('login page is accessible without authentication', async ({ page }) => {
      await page.goto('/login');
      await expect(page.locator('h1')).toContainText(/Welcome back/);
    });

    test('register page is accessible without authentication', async ({ page }) => {
      await page.goto('/register');
      await expect(page.locator('h1')).toContainText(/Create your account/);
    });
  });

  test.describe('Error pages', () => {
    test('shows 404 for non-existent routes', async ({ page }) => {
      // Use a truly public non-existent route (not under /app which requires auth)
      await page.goto('/nonexistent-page');
      await expect(page.locator('h1')).toContainText(/This page has left the queue|Page not found/);
    });
  });
});
