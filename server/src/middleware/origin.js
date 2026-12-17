import { env } from '../config/env.js';
import { forbidden } from '../utils/errors.js';

const allowedOrigins = env.CLIENT_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

/**
 * CSRF defence for cookie-backed endpoints.
 *
 * Browsers always send Origin on cross-site state-changing requests. Requests
 * without an Origin header come from non-browser clients and cannot ride a
 * victim's cookie. Same-origin requests are accepted after a proxy even when
 * CLIENT_ORIGIN is not yet configured for the public host.
 */
export function trustedOrigin(req, _res, next) {
  const origin = req.get('origin');
  if (!origin) return next();
  if (allowedOrigins.includes(origin)) return next();

  try {
    const parsed = new URL(origin);
    if (parsed.host === req.get('host')) return next();
  } catch {
    return next(forbidden('This request origin is not allowed.'));
  }

  return next(forbidden('This request origin is not allowed.'));
}
