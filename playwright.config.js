// QueueEase — Playwright E2E configuration
//
// Servers are started automatically (webServer below) — no manual startup:
//   * API on :4000 with NODE_ENV=test, i.e. bound to the dedicated TEST
//     database from server/.env.test (never the development database).
//     `reuseExistingServer: false` is deliberate: if something unknown is
//     already listening on :4000 (e.g. a dev backend), Playwright fails
//     loudly instead of silently testing against the wrong database.
//   * Vite dev server on :5173, proxying /api and /socket.io to :4000.
//
// Global setup (e2e/global-setup.js) resets and seeds that same TEST
// database before the run, after explicit safety checks. It never touches
// the development database. See resolveE2eTestDatabase() there.

import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: 'list',
  // Timeouts accommodate a cold Vite dev server: on Windows the first
  // transform of a lazy route module (e.g. the admin dashboard, which pulls
  // in the charts bundle) was measured at ~8s, exceeding Playwright's
  // default 5s expect timeout and failing otherwise-correct logins.
  // Assertions are unchanged — only the wait allowance is larger.
  timeout: 60 * 1000,
  expect: { timeout: 20 * 1000 },
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 10000,
    navigationTimeout: 30000,
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  webServer: [
    {
      name: 'API (NODE_ENV=test, test database)',
      command: 'npm run start -w server',
      // Explicit test environment wins over any inherited development
      // values: the API under test must use server/.env.test (test DB),
      // on the port the Vite proxy targets (4000, not .env.test's 4100).
      env: { ...process.env, NODE_ENV: 'test', PORT: '4000' },
      url: 'http://localhost:4000/api/health',
      reuseExistingServer: false,
      timeout: 120 * 1000,
    },
    {
      name: 'Web (Vite)',
      command: 'npm run dev -w client',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 120 * 1000,
    },
  ],

  // Global setup: reset + seed the dedicated TEST database (safety-checked).
  globalSetup: './e2e/global-setup.js',

  outputDir: './e2e/results',
});
