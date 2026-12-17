import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../config/db.js';
import { unauthorized, forbidden } from '../utils/errors.js';
import { isSessionActive } from '../services/session.service.js';

export function signAccessToken(user, { sessionId } = {}) {
  const payload = { sub: String(user.user_id), role: user.role, jti: crypto.randomUUID() };
  if (sessionId) payload.sid = sessionId;

  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.ACCESS_TOKEN_TTL,
    issuer: 'queueease',
    audience: 'queueease-web',
  });
}

// Backwards-compatible alias used by older imports.
export function signToken(user) {
  return signAccessToken(user);
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, env.JWT_SECRET, { issuer: 'queueease', audience: 'queueease-web' });
  } catch {
    throw unauthorized('Your session is invalid or has expired. Please sign in again.');
  }
}

export async function authenticateToken(token) {
  const payload = verifyToken(token);
  const rows = await query(
    `SELECT user_id, name, email, phone, role, is_active, created_at, updated_at
     FROM users WHERE user_id = ? LIMIT 1`,
    [payload.sub],
  );
  const user = rows[0];
  if (!user) throw unauthorized('Account not found.');
  if (!user.is_active) throw forbidden('This account has been deactivated. Contact an administrator.');

  // Tokens issued before session tracking have no sid claim and remain valid
  // until they expire. New tokens are bound to a refresh-token family so that
  // revoking the session invalidates its access tokens immediately.
  const sessionId = payload.sid || null;
  if (sessionId && !(await isSessionActive(sessionId))) {
    throw unauthorized('Your session has been revoked. Please sign in again.');
  }

  return { user, sessionId };
}

export function extractBearerToken(req) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  return scheme === 'Bearer' && token ? token : null;
}

export async function authRequired(req, _res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      throw unauthorized('Sign in to continue.');
    }
    const { user, sessionId } = await authenticateToken(token);
    req.user = user;
    req.auth = { sessionId, legacy: !sessionId };
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(forbidden('Your role does not permit this action.'));
    }
    next();
  };
}

export function extractSocketToken(socket) {
  const authToken = socket.handshake.auth?.token;
  if (authToken) return String(authToken).replace(/^Bearer\s+/i, '');
  const header = socket.handshake.headers?.authorization || '';
  const [, token] = header.split(' ');
  return token || null;
}
