import { env } from '../config/env.js';

export const REFRESH_COOKIE_NAME = 'qe_refresh';
// Presence-only hint (value carries no user data) so the client can skip a
// speculative bootstrap refresh when logged out. The HttpOnly refresh cookie
// above remains the only credential and stays HttpOnly.
export const SESSION_HINT_COOKIE_NAME = 'qe_session_hint';

const cookieOptions = {
  httpOnly: true,
  secure: env.cookieSecure,
  sameSite: 'lax',
  path: '/api/auth',
};

const hintCookieOptions = {
  httpOnly: false,
  secure: env.cookieSecure,
  sameSite: 'lax',
  path: '/',
};

export function setSessionHintCookie(res, maxAgeMs) {
  res.cookie(SESSION_HINT_COOKIE_NAME, '1', { ...hintCookieOptions, maxAge: maxAgeMs });
}

export function clearSessionHintCookie(res) {
  res.clearCookie(SESSION_HINT_COOKIE_NAME, hintCookieOptions);
}

export function setRefreshCookie(res, token, maxAgeMs) {
  res.cookie(REFRESH_COOKIE_NAME, token, { ...cookieOptions, maxAge: maxAgeMs });
  setSessionHintCookie(res, maxAgeMs);
}

export function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, cookieOptions);
  clearSessionHintCookie(res);
}

export function readRefreshCookie(req) {
  return req.cookies?.[REFRESH_COOKIE_NAME] || null;
}
