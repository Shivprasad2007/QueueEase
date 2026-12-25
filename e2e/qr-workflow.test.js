// QueueEase — QR workflow E2E tests
// Covers the customer QR display/download flow, staff camera scanning via a
// synthetic QR camera, manual verification fallback, cleanup after success /
// stop / navigation, and error states. Uses the real frontend, backend and
// dedicated test database started by Playwright.

/* global Image, document, window */

import fs from 'node:fs';
import { request, test, expect } from '@playwright/test';

const DEMO_STAFF = {
  email: 'staff@queueease.local',
  password: 'Staff@123',
};

const DEMO_ADMIN = {
  email: 'admin@queueease.local',
  password: 'Admin@123',
};

const DEMO_CUSTOMER = {
  email: 'demo@queueease.local',
  password: 'Customer@123',
};

const API_BASE_URL = process.env.E2E_API_URL || 'http://localhost:4000';
const WEB_BASE_URL = process.env.E2E_WEB_URL || WEB_BASE_URL;

function uniqueEmail() {
  return `e2e.qr.${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 8)}@queueease.test`;
}

async function loginAs(page, { email, password }) {
  await page.goto('/login');
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('button:has-text("Sign in")');
}

async function apiLogin(api, credentials) {
  const response = await api.post('/api/auth/login', { data: credentials });
  expect(response.status()).toBe(200);
  return (await response.json()).data.token;
}

async function findService(api, serviceName) {
  const response = await api.get('/api/public/services');
  expect(response.status()).toBe(200);
  const services = (await response.json()).data.services;
  const service = services.find((item) => item.name === serviceName);
  expect(service, `service "${serviceName}" should exist`).toBeTruthy();
  return service;
}

async function setServiceQueueStatus(serviceName, status) {
  const api = await request.newContext({ baseURL: API_BASE_URL });
  try {
    const adminToken = await apiLogin(api, DEMO_ADMIN);
    const service = await findService(api, serviceName);
    const response = await api.patch(`/api/admin/services/${service.id}/queue-status`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { status },
    });
    expect(response.status()).toBe(200);
  } finally {
    await api.dispose();
  }
}

async function seedQrToken({
  serviceName = 'General Inquiry',
  customerName = 'QR E2E Customer',
} = {}) {
  const api = await request.newContext({ baseURL: API_BASE_URL });
  try {
    const adminToken = await apiLogin(api, DEMO_ADMIN);
    const service = await findService(api, serviceName);
    const openResponse = await api.patch(
      `/api/admin/services/${service.id}/queue-status`,
      {
        headers: { Authorization: `Bearer ${adminToken}` },
        data: { status: 'OPEN' },
      },
    );
    expect(openResponse.status()).toBe(200);

    const email = uniqueEmail();
    const phone = '+91 98888 77777';
    const password = 'TestPass123';
    const registerResponse = await api.post('/api/auth/register', {
      data: {
        name: customerName,
        email,
        phone,
        password,
      },
    });
    expect(registerResponse.status()).toBe(201);
    const customerToken = (await registerResponse.json()).data.token;

    const tokenResponse = await api.post('/api/customer/tokens', {
      headers: { Authorization: `Bearer ${customerToken}` },
      data: { serviceId: service.id },
    });
    expect(tokenResponse.status()).toBe(201);
    const token = (await tokenResponse.json()).data.token;

    const qrResponse = await api.get(`/api/public/qr/generate/${token.id}`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    expect(qrResponse.status()).toBe(200);
    const qrData = (await qrResponse.json()).data;
    expect(qrData.qrCode).toMatch(/^data:image\/png;base64,/);
    expect(qrData.payload).toHaveProperty('sig');
    expect(typeof qrData.reference).toBe('string');
    expect(typeof qrData.expiresAt).toBe('string');
    expect(Number.isFinite(Date.parse(qrData.expiresAt))).toBe(true);

    return {
      email,
      phone,
      password,
      customerName,
      serviceName: service.name,
      token,
      reference: qrData.reference,
      qrCode: qrData.qrCode,
      expiresAt: qrData.expiresAt,
    };
  } finally {
    await api.dispose();
  }
}

/**
 * Install a synthetic camera whose video stream shows the supplied QR image.
 * Lets Playwright exercise the real html5-qrcode decode callback without a
 * physical camera while keeping the backend verification path real.
 */
async function installSyntheticQrCamera(page, qrDataUrl = null) {
  await page.evaluate(async (dataUrl) => {
    let image = null;
    if (dataUrl) {
      image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error('Synthetic QR image failed to load.'));
        image.src = dataUrl;
      });
    }

    // html5-qrcode's getCameras() briefly opens a stream to trigger permission
    // and then closes it before start() opens its own camera stream. Return a
    // fresh synthetic stream per call so the second request is the live one.
    const createStream = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 768;
      canvas.height = 768;
      const context = canvas.getContext('2d');
      const draw = () => {
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        if (image) context.drawImage(image, 128, 128, 512, 512);
      };
      draw();

      const stream = canvas.captureStream(20);
      const track = stream.getVideoTracks()[0];
      window.__fakeQrTrack = track;
      const timer = setInterval(() => {
        draw();
        if (typeof track.requestFrame === 'function') track.requestFrame();
      }, 80);
      track?.addEventListener('ended', () => clearInterval(timer));
      return stream;
    };

    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      configurable: true,
      value: async () => createStream(),
    });
    Object.defineProperty(navigator.mediaDevices, 'enumerateDevices', {
      configurable: true,
      value: async () => [
        {
          deviceId: 'fake-qr-camera',
          groupId: 'fake-qr-group',
          kind: 'videoinput',
          label: 'Fake QR Camera',
        },
      ],
    });
  }, qrDataUrl);
}

test.describe('QR workflow', () => {
  // Restore the non-open queue state that later journey tests rely on.
  test.afterAll(async () => {
    await setServiceQueueStatus('General Inquiry', 'CLOSED');
  });

  test('customer views and downloads an authenticated token QR code', async ({ page }) => {
    const seeded = await seedQrToken({ customerName: 'QR Download Customer' });

    await loginAs(page, { email: seeded.email, password: seeded.password });
    await expect(page).toHaveURL(/\/app\/customer\/dashboard/);
    await expect(page.locator('h1.page-title')).toContainText('Your live queue, at a glance');

    await page.getByRole('button', { name: 'View details' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const qrImage = dialog.getByRole('img', {
      name: new RegExp(`QR code for token ${seeded.token.label}`),
    });
    await expect(qrImage).toBeVisible();
    expect(await qrImage.getAttribute('src')).toMatch(/^data:image\/png;base64,/);

    await expect(dialog).toContainText(seeded.token.label);
    await expect(dialog).toContainText('General Inquiry');
    await expect(dialog).toContainText('Token number');
    await expect(dialog).toContainText('Service');
    await expect(dialog).toContainText('Date');
    await expect(dialog).toContainText('Time');
    await expect(dialog).toContainText('Waiting');
    await expect(
      dialog.getByRole('button', { name: 'Download QR Code', exact: true }),
    ).toHaveCount(0);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      dialog.getByRole('button', { name: 'Download', exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^queueease-token-.+-qr\.png$/);
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const file = fs.readFileSync(downloadPath);
    expect(file.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(file.length).toBeGreaterThan(100);
  });

  test('staff verifies a QR reference manually and duplicate scans are blocked', async ({
    page,
  }) => {
    const seeded = await seedQrToken({ customerName: 'QR Scan Customer' });

    await loginAs(page, DEMO_STAFF);
    await expect(page).toHaveURL(/\/app\/staff\/dashboard/);

    const scanLink = page.getByRole('link', { name: 'Scan QR' }).first();
    await expect(scanLink).toBeVisible();
    await scanLink.click();
    await expect(page).toHaveURL(/\/app\/staff\/scan/);
    await expect(page.locator('h1.page-title')).toContainText('Scan QR');
    await expect(page.getByRole('heading', { name: 'Assigned access' })).toBeVisible();
    await expect(page.getByText('General Inquiry').first()).toBeVisible();

    const textarea = page.getByRole('textbox', { name: 'QR reference', exact: true });

    // Bare token labels are not accepted.
    await textarea.fill(seeded.token.label);
    await page.getByRole('button', { name: /Verify reference/ }).click();
    await expect(page.getByText(/not only the token label/i)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Token verified' })).toHaveCount(0);

    // Full signed reference verifies and renders the token details.
    await textarea.fill(seeded.reference);
    await page.getByRole('button', { name: /Verify reference/ }).click();
    const resultSection = page.locator('section[aria-labelledby="qr-result-heading"]');
    await expect(resultSection).toBeVisible();
    await expect(resultSection).toContainText(seeded.token.label);
    await expect(resultSection).toContainText(seeded.customerName);
    await expect(resultSection).toContainText('General Inquiry');
    await expect(resultSection).toContainText('Waiting');
    await expect(resultSection).toContainText('Scan time');
    await expect(resultSection).toContainText(
      'this successful verification was recorded against your staff account',
    );
    await expect(resultSection).toContainText('Queue position');
    await expect(resultSection).toContainText(/Position \d+ in queue/);
    await expect(resultSection).toContainText('Token created');
    await expect(resultSection).not.toContainText(seeded.email);
    await expect(resultSection).not.toContainText(seeded.phone);
    await expect(resultSection).not.toContainText(seeded.reference.slice(0, 30));

    // Duplicate scans are blocked with a clear error.
    await textarea.fill(seeded.reference);
    await page.getByRole('button', { name: /Verify reference/ }).click();
    const duplicateAlert = page
      .locator('[role="alert"]')
      .filter({ hasText: 'Already scanned' });
    await expect(duplicateAlert).toBeVisible();
    await expect(duplicateAlert).toContainText(/already been verified/i);
    await expect(page.locator('section[aria-labelledby="qr-result-heading"]')).toHaveCount(0);

    // Malformed references show the invalid QR state.
    await textarea.fill('{invalid-json');
    await page.getByRole('button', { name: /Verify reference/ }).click();
    const invalidAlert = page.locator('[role="alert"]').filter({ hasText: 'Invalid QR code' });
    await expect(invalidAlert).toBeVisible();
  });

  test('customer manual reference can be copied and verified by staff', async ({ browser }) => {
    const seeded = await seedQrToken({ customerName: 'QR Manual Customer' });
    const customerContext = await browser.newContext({ baseURL: WEB_BASE_URL });
    const staffContext = await browser.newContext({ baseURL: WEB_BASE_URL });
    await customerContext.grantPermissions(['clipboard-read', 'clipboard-write'], {
      origin: WEB_BASE_URL,
    });

    try {
      const customerPage = await customerContext.newPage();
      await loginAs(customerPage, { email: seeded.email, password: seeded.password });
      await expect(customerPage).toHaveURL(/\/app\/customer\/dashboard/);
      await customerPage.getByRole('button', { name: 'View details' }).first().click();
      const dialog = customerPage.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect(
        dialog.getByRole('img', {
          name: new RegExp(`QR code for token ${seeded.token.label}`),
        }),
      ).toBeVisible();

      // The exact signed reference is hidden by default and only revealed on request.
      await expect(
        dialog.getByRole('textbox', { name: 'Manual verification reference' }),
      ).toHaveCount(0);
      await dialog.getByRole('button', { name: 'Show manual code', exact: true }).click();
      const referenceBox = dialog.getByRole('textbox', {
        name: 'Manual verification reference',
      });
      await expect(referenceBox).toBeVisible();
      const reference = await referenceBox.inputValue();
      expect(reference.startsWith('{')).toBe(true);
      const parsedReference = JSON.parse(reference);
      expect(parsedReference).toMatchObject({ v: 1, type: 'token', id: seeded.token.id });
      expect(parsedReference.sig).toMatch(/^[a-f0-9]{64}$/);
      expect(reference).not.toContain(seeded.email);

      await dialog.getByRole('button', { name: /Copy reference/ }).click();
      await expect(
        dialog.getByRole('button', { name: /Reference copied/ }),
      ).toBeVisible();
      const clipboardReference = await customerPage.evaluate(() => navigator.clipboard.readText());
      expect(clipboardReference).toBe(reference);

      const staffPage = await staffContext.newPage();
      await loginAs(staffPage, DEMO_STAFF);
      await expect(staffPage).toHaveURL(/\/app\/staff\/dashboard/);
      await staffPage.getByRole('link', { name: 'Scan QR' }).first().click();
      await expect(staffPage).toHaveURL(/\/app\/staff\/scan/);
      const textarea = staffPage.getByRole('textbox', { name: 'QR reference', exact: true });
      await textarea.fill(reference);
      await staffPage.getByRole('button', { name: /Verify reference/ }).click();
      const resultSection = staffPage.locator('section[aria-labelledby="qr-result-heading"]');
      await expect(resultSection).toBeVisible();
      await expect(resultSection).toContainText(seeded.token.label);
      await expect(resultSection).toContainText(seeded.customerName);
      await expect(resultSection).toContainText('General Inquiry');
      await expect(resultSection).toContainText('Queue position');
      await expect(resultSection).toContainText('Token created');
      await expect(resultSection).not.toContainText(seeded.email);
      await expect(resultSection).not.toContainText(seeded.phone);
    } finally {
      await customerContext.close();
      await staffContext.close();
    }
  });

  test('staff scan route is restricted to staff accounts', async ({ browser }) => {
    const anonymousContext = await browser.newContext({ baseURL: WEB_BASE_URL });
    try {
      const anonymousPage = await anonymousContext.newPage();
      await anonymousPage.goto('/app/staff/scan');
      await expect(anonymousPage).toHaveURL(/\/login$/);
    } finally {
      await anonymousContext.close();
    }

    const customerContext = await browser.newContext({ baseURL: WEB_BASE_URL });
    try {
      const customerPage = await customerContext.newPage();
      await loginAs(customerPage, DEMO_CUSTOMER);
      await expect(customerPage).toHaveURL(/\/app\/customer\/dashboard/);
      await customerPage.goto('/app/staff/scan');
      await expect(customerPage).toHaveURL(/\/app\/customer\/dashboard/);
      await expect(customerPage.getByRole('heading', { name: 'Scan QR' })).toHaveCount(0);
    } finally {
      await customerContext.close();
    }

    const adminContext = await browser.newContext({ baseURL: WEB_BASE_URL });
    try {
      const adminPage = await adminContext.newPage();
      await loginAs(adminPage, DEMO_ADMIN);
      await expect(adminPage).toHaveURL(/\/app\/admin\/dashboard/);
      await adminPage.goto('/app/staff/scan');
      await expect(adminPage).toHaveURL(/\/app\/admin\/dashboard/);
      await expect(adminPage.getByRole('heading', { name: 'Scan QR' })).toHaveCount(0);
    } finally {
      await adminContext.close();
    }
  });

  test('staff scanner surfaces rate-limit, malformed-response and network errors safely', async ({
    page,
  }) => {
    let mode = 'rate-limit';
    await page.route('**/api/staff/qr/scan', async (route) => {
      if (mode === 'rate-limit') {
        await route.fulfill({
          status: 429,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            error: {
              code: 'QR_RATE_LIMITED',
              message: 'Too many QR requests. Please try again later.',
            },
          }),
        });
      } else if (mode === 'incomplete') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: { token: { label: 'GI-999', status: 'WAITING' } },
          }),
        });
      } else {
        await route.abort('failed');
      }
    });

    await loginAs(page, DEMO_STAFF);
    await expect(page).toHaveURL(/\/app\/staff\/dashboard/);
    await page.getByRole('link', { name: 'Scan QR' }).first().click();
    await expect(page).toHaveURL(/\/app\/staff\/scan/);
    const textarea = page.getByRole('textbox', { name: 'QR reference', exact: true });
    const verifyButton = page.getByRole('button', { name: /Verify reference/ });
    const resultSection = page.locator('section[aria-labelledby="qr-result-heading"]');

    await textarea.fill('{"probe":true}');
    await verifyButton.click();
    const rateLimitAlert = page.locator('[role="alert"]').filter({ hasText: 'Too many attempts' });
    await expect(rateLimitAlert).toBeVisible();
    await expect(rateLimitAlert).toContainText(/Too many QR requests/i);
    await expect(resultSection).toHaveCount(0);

    mode = 'incomplete';
    await textarea.fill('{"probe":true}');
    await verifyButton.click();
    const incompleteAlert = page
      .locator('[role="alert"]')
      .filter({ hasText: 'Could not read scan result' });
    await expect(incompleteAlert).toBeVisible();
    await expect(incompleteAlert).toContainText(/incomplete or invalid/i);
    await expect(resultSection).toHaveCount(0);

    mode = 'network';
    await textarea.fill('{"probe":true}');
    await verifyButton.click();
    const networkAlert = page
      .locator('[role="alert"]')
      .filter({ hasText: 'Connection problem' });
    await expect(networkAlert).toBeVisible();
    await expect(networkAlert).toContainText(/Cannot reach the server/i);
    await expect(resultSection).toHaveCount(0);
  });

  test('staff scanner handles denied camera permission and keeps manual fallback', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: () =>
            Promise.reject(
              Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }),
            ),
          enumerateDevices: () => Promise.resolve([]),
        },
      });
    });

    await loginAs(page, DEMO_STAFF);
    await expect(page).toHaveURL(/\/app\/staff\/dashboard/);
    await page.getByRole('link', { name: 'Scan QR' }).first().click();
    await expect(page).toHaveURL(/\/app\/staff\/scan/);
    await page.getByRole('button', { name: /Start camera/ }).click();

    const cameraAlert = page.locator('[role="alert"]').filter({ hasText: 'Camera unavailable' });
    await expect(cameraAlert).toBeVisible();
    await expect(cameraAlert).toContainText(/Camera permission was denied/i);
    await expect(page.getByRole('textbox', { name: 'QR reference', exact: true })).toBeVisible();
  });

  test('customer QR display uses server expiry and rejects malformed expiry metadata', async ({
    page,
  }) => {
    const seeded = await seedQrToken({ customerName: 'QR Expiry E2E Customer' });
    let mode = 'expired';
    await page.route('**/api/public/qr/generate/*', async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      if (mode === 'expired') {
        body.data.expiresAt = new Date(Date.now() - 60_000).toISOString();
      } else if (mode === 'malformed') {
        body.data.expiresAt = 'not-a-timestamp';
      } else if (mode === 'missing-qr') {
        delete body.data.qrCode;
      } else if (mode === 'invalid-qr') {
        body.data.qrCode = 'javascript:alert(1)';
      }
      await route.fulfill({ response, json: body });
    });

    await loginAs(page, { email: seeded.email, password: seeded.password });
    await expect(page).toHaveURL(/\/app\/customer\/dashboard/);
    await page.getByRole('button', { name: 'View details' }).first().click();
    let dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const qrImageName = new RegExp(`QR code for token ${seeded.token.label}`);
    await expect(dialog.getByText('QR code expired')).toBeVisible();
    await expect(dialog.getByRole('img', { name: qrImageName })).toHaveCount(0);
    const regenerateButton = dialog.getByRole('button', { name: /Generate new QR code/ });
    await expect(regenerateButton).toBeVisible();

    // Regeneration uses the real server-provided expiry timestamp and shows a fresh QR.
    mode = 'valid';
    await regenerateButton.click();
    await expect(dialog.getByRole('img', { name: qrImageName })).toBeVisible();
    await expect(dialog.getByText('QR code expired')).toHaveCount(0);

    // Reopen with malformed expiry metadata: never display a non-expiring QR, allow retry.
    await dialog.getByRole('button', { name: 'Close dialog' }).click();
    mode = 'malformed';
    await page.getByRole('button', { name: 'View details' }).first().click();
    dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByText(
        'The QR code expiry information was invalid. Please generate a new QR code.',
      ),
    ).toBeVisible();
    await expect(dialog.getByRole('img', { name: qrImageName })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: /Try again/ })).toBeVisible();

    // Invalid QR image data fails closed and remains retryable.
    mode = 'invalid-qr';
    await dialog.getByRole('button', { name: /Try again/ }).click();
    await expect(
      dialog.getByText(
        'The QR code image returned by the server was invalid. Please try again or regenerate it.',
      ),
    ).toBeVisible();
    await expect(dialog.getByRole('img', { name: qrImageName })).toHaveCount(0);

    // Missing QR image is distinct from a missing token and remains retryable.
    mode = 'missing-qr';
    await dialog.getByRole('button', { name: /Try again/ }).click();
    await expect(
      dialog.getByText('The QR code was missing from the response. Please try again.'),
    ).toBeVisible();
    await expect(dialog.getByRole('img', { name: qrImageName })).toHaveCount(0);
  });

  test('staff camera scan decodes the full QR payload and verifies it with the backend', async ({
    page,
  }) => {
    const seeded = await seedQrToken({ customerName: 'Camera Scan Customer' });

    await loginAs(page, DEMO_STAFF);
    await expect(page).toHaveURL(/\/app\/staff\/dashboard/);
    await page.getByRole('link', { name: 'Scan QR' }).first().click();
    await expect(page).toHaveURL(/\/app\/staff\/scan/);

    await installSyntheticQrCamera(page, seeded.qrCode);
    const scanRequestPromise = page.waitForRequest(
      (request) =>
        request.method() === 'POST' && request.url().endsWith('/api/staff/qr/scan'),
    );
    const scanResponsePromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith('/api/staff/qr/scan'),
    );

    await page.getByRole('button', { name: /Start camera/ }).click();
    await expect(page.getByText('Scanning', { exact: true })).toBeVisible();

    const scanRequest = await scanRequestPromise;
    expect(scanRequest.postDataJSON()).toEqual({ reference: seeded.reference });
    expect(scanRequest.headers().authorization).toMatch(/^Bearer\s+\S+/);

    const scanResponse = await scanResponsePromise;
    expect(scanResponse.status()).toBe(200);
    const resultSection = page.locator('section[aria-labelledby="qr-result-heading"]');
    await expect(resultSection).toBeVisible();
    await expect(resultSection).toContainText('Token verified');
    await expect(resultSection).toContainText(seeded.token.label);
    await expect(resultSection).toContainText('Camera Scan Customer');
    await expect(resultSection).toContainText('General Inquiry');
    await expect(resultSection).toContainText('Waiting');
    await expect(resultSection).not.toContainText(seeded.email);
    await expect(resultSection).not.toContainText(seeded.phone);

    // The raw signed payload must not be rendered in the result or page copy.
    const pageText = await page.locator('body').innerText();
    expect(pageText).not.toContain(seeded.reference);
    expect(pageText).not.toContain('"sig"');
    await expect(page.getByRole('textbox', { name: 'QR reference', exact: true })).toHaveValue('');

    // Camera tracks are stopped after a successful decode/verification.
    await expect
      .poll(() => page.evaluate(() => window.__fakeQrTrack?.readyState))
      .toBe('ended');
  });

  test('staff camera scanner stops tracks when Stop camera is clicked', async ({ page }) => {
    await loginAs(page, DEMO_STAFF);
    await expect(page).toHaveURL(/\/app\/staff\/dashboard/);
    await page.getByRole('link', { name: 'Scan QR' }).first().click();
    await expect(page).toHaveURL(/\/app\/staff\/scan/);

    await installSyntheticQrCamera(page);
    await page.getByRole('button', { name: /Start camera/ }).click();
    await expect(page.getByText('Scanning', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Stop camera/ }).click();
    await expect(page.getByText('Camera off', { exact: true })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => window.__fakeQrTrack?.readyState))
      .toBe('ended');
  });

  test('staff camera scanner stops tracks when navigating away', async ({ page }) => {
    const seeded = await seedQrToken({ customerName: 'Camera Navigation Customer' });

    await loginAs(page, DEMO_STAFF);
    await expect(page).toHaveURL(/\/app\/staff\/dashboard/);
    await page.getByRole('link', { name: 'Scan QR' }).first().click();
    await expect(page).toHaveURL(/\/app\/staff\/scan/);

    await installSyntheticQrCamera(page, seeded.qrCode);
    await page.getByRole('button', { name: /Start camera/ }).click();
    await expect(page.getByText('Scanning', { exact: true })).toBeVisible();

    await page.getByRole('main').getByRole('link', { name: /Queue workspace/ }).click();
    await expect(page).toHaveURL(/\/app\/staff\/dashboard/);
    await expect
      .poll(() => page.evaluate(() => window.__fakeQrTrack?.readyState))
      .toBe('ended');
  });
});
