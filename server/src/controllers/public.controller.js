import { getPublicServices } from '../services/queue.service.js';
import { getPublicSettings } from '../services/setting.service.js';
import { pool } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import { generateQrPayload, generateQrCode } from '../services/qrcode.service.js';
import { evaluateQrEligibility } from '../services/qr.eligibility.service.js';
import { getPublicQueueDisplay } from '../services/public-display.service.js';

function eligibilityError(eligibility) {
  const status = String(eligibility.status || '').toLowerCase();
  switch (eligibility.reason) {
    case 'INELIGIBLE_STATUS':
      return new AppError(
        400,
        `Token cannot be shared because it is ${status}.`,
        'INELIGIBLE_TOKEN',
      );
    case 'STALE_QUEUE':
      return new AppError(400, 'This token is not valid for today’s queue.', 'INELIGIBLE_TOKEN');
    case 'QUEUE_NOT_OPEN':
      return new AppError(
        400,
        'This queue is not open for service right now.',
        'QUEUE_NOT_OPEN',
      );
    case 'SERVICE_INACTIVE':
      return new AppError(400, 'This service is currently unavailable.', 'SERVICE_INACTIVE');
    case 'UNASSIGNED_TOKEN':
      return new AppError(
        400,
        'This called token is not assigned to an active counter.',
        'INELIGIBLE_TOKEN',
      );
    default:
      return new AppError(400, 'This token is not eligible for a QR code.', 'INELIGIBLE_TOKEN');
  }
}

export async function health(_req, res) {
  try {
    await pool.query('SELECT 1');
    res.json({
      success: true,
      data: {
        status: 'ok',
        database: 'connected',
        timestamp: new Date().toISOString(),
      },
    });
  } catch {
    res.status(503).json({
      success: false,
      error: { code: 'DATABASE_UNAVAILABLE', message: 'Database connection is unavailable.' },
    });
  }
}

export async function ready(_req, res) {
  try {
    await pool.query('SELECT 1');
    res.json({
      success: true,
      data: {
        status: 'ready',
        database: 'connected',
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      },
    });
  } catch {
    res.status(503).json({
      success: false,
      error: { code: 'NOT_READY', message: 'The application is not ready to serve traffic.' },
    });
  }
}

export async function services(_req, res) {
  const items = await getPublicServices();
  res.json({ success: true, data: { services: items } });
}

export async function config(_req, res) {
  const settings = await getPublicSettings();
  res.json({ success: true, data: { config: settings } });
}

export async function queueDisplay(_req, res) {
  const snapshot = await getPublicQueueDisplay();
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: { snapshot } });
}

export async function qrGenerate(req, res) {
  const tokenId = req.params.tokenId;

  const [[token]] = await pool.query(
    `SELECT t.token_id, t.customer_id, t.status, t.serving_counter_id,
            q.status AS queue_status,
            (q.queue_date = CURDATE()) AS queue_is_today,
            s.is_active AS service_is_active
     FROM tokens t
     JOIN queues q ON q.queue_id = t.queue_id
     JOIN services s ON s.service_id = q.service_id
     WHERE t.token_id = ?`,
    [tokenId],
  );
  if (!token) {
    throw new AppError(404, 'Token not found.', 'TOKEN_NOT_FOUND');
  }
  if (Number(token.customer_id) !== Number(req.user.user_id)) {
    throw new AppError(403, 'This token belongs to another customer.', 'FORBIDDEN');
  }
  const eligibility = evaluateQrEligibility({
    status: token.status,
    queueIsToday: token.queue_is_today,
    queueStatus: token.queue_status,
    serviceIsActive: token.service_is_active,
    servingCounterId: token.serving_counter_id,
  });
  if (!eligibility.eligible) {
    throw eligibilityError(eligibility);
  }

  const payload = generateQrPayload(tokenId);
  let qrCode;
  try {
    qrCode = await generateQrCode(payload);
  } catch {
    throw new AppError(
      500,
      'QR code could not be generated. Please try again.',
      'QR_GENERATION_ERROR',
    );
  }

  // The response contains a short-lived signed reference; never allow it to be
  // stored in intermediate or browser caches.
  res.set('Cache-Control', 'no-store');
  res.json({
    success: true,
    data: {
      tokenId,
      qrCode,
      reference: JSON.stringify(payload),
      issuedAt: new Date(payload.iat * 1000).toISOString(),
      expiresAt: new Date(payload.exp * 1000).toISOString(),
      payload,
    },
  });
}
