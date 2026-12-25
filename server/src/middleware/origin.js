import { env } from '../config/env.js';
import { forbidden } from '../utils/errors.js';

const allowedOrigins = env.CLIENT_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

/**
 * Returns true for configured client origins and for the request's own origin.
 * Same-origin comparisons ignore scheme because the public request may arrive
 * over HTTPS at a proxy while Express observes plain HTTP internally. Accepts
 * either an Express request or a raw Node request (used by Socket.IO).
 */
export function isPermittedOrigin(req, origin) {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;

  try {
    const parsed = new URL(origin);
    const headerHost = req.headers?.host;
    const requestHost =
      typeof req.get === 'function'
        ? req.get('host')
        : Array.isArray(headerHost)
          ? headerHost[0]
          : headerHost;
    return Boolean(requestHost) && parsed.host === requestHost;
  } catch {
    return false;
  }
}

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
  if (isPermittedOrigin(req, origin)) return next();

  return next(forbidden('This request origin is not allowed.'));
}
