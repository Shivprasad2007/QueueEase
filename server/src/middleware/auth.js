import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../config/db.js';
import { unauthorized, forbidden } from '../utils/errors.js';

export function signToken(user) {
  return jwt.sign({ sub: String(user.user_id), role: user.role }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
    issuer: 'queueease',
    audience: 'queueease-web',
  });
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
  return user;
}

export async function authRequired(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw unauthorized('Sign in to continue.');
    }
    req.user = await authenticateToken(token);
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
