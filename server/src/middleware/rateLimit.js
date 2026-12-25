import rateLimit, { MemoryStore } from 'express-rate-limit';
import { env } from '../config/env.js';

/**
 * Dedicated limiter for QR generation and staff scan endpoints. Kept separate
 * from the general API limiter so QR abuse is bounded even when the rest of
 * the API is under its normal traffic budget.
 *
 * Intended deployment architecture: one Node process (see the deployment
 * guide and docs/DECISIONS.md). Socket.IO already keeps realtime state in a
 * single process, so this limiter deliberately uses an in-process MemoryStore
 * behind the authenticated account key. The store is created behind this
 * factory so a shared store (for example Redis) can be supplied without
 * changing route wiring if the app is ever scaled horizontally.
 *
 * Keying by authenticated user id (the limiter runs after authRequired) stops
 * one customer or staff account behind a shared NAT from exhausting another
 * account's QR budget, and lets each account be rate-limited consistently
 * across devices. Unauthenticated fallback keying by IP only applies if this
 * limiter is ever mounted before authentication.
 */
export function createQrRateLimiter({ store = new MemoryStore() } = {}) {
  return rateLimit({
    windowMs: env.QR_RATE_LIMIT_WINDOW_MS,
    limit: env.QR_RATE_LIMIT_MAX,
    store,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    statusCode: 429,
    keyGenerator: (req) => {
      const userId = req.user?.user_id;
      if (userId !== undefined && userId !== null) {
        return `user:${userId}`;
      }
      return `ip:${req.ip || 'unknown'}`;
    },
    message: {
      success: false,
      error: {
        code: 'QR_RATE_LIMITED',
        message: 'Too many QR requests. Please try again later.',
      },
    },
  });
}

const qrRateLimitStore = new MemoryStore();
export const qrRateLimiter = createQrRateLimiter({ store: qrRateLimitStore });

/**
 * Clears every QR rate-limit bucket. Used by the isolated test harness and
 * operational reset hooks; never exposed over HTTP.
 */
export async function resetQrRateLimiter() {
  await qrRateLimitStore.resetAll();
}
