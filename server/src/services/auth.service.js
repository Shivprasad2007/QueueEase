import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { query, withTransaction } from '../config/db.js';
import { conflict, unauthorized, forbidden } from '../utils/errors.js';
import { signAccessToken } from '../middleware/auth.js';
import { createSession, rotateRefreshToken, revokeOtherSessions } from './session.service.js';
import { USER_COLUMNS, serializeUser } from '../utils/serializers.js';

export { serializeUser };

async function startSession(user, metadata) {
  const session = await createSession(user, metadata);
  return {
    token: signAccessToken(user, { sessionId: session.familyId }),
    user: serializeUser(user),
    session: { id: session.familyId, expiresAt: session.expiresAt },
    refreshToken: session.refreshToken,
    refreshMaxAgeMs: session.maxAgeMs,
  };
}

export async function refresh(rawToken, metadata = {}) {
  const rotated = await rotateRefreshToken(rawToken, metadata);
  return {
    token: signAccessToken(rotated.account, { sessionId: rotated.familyId }),
    user: rotated.user,
    session: { id: rotated.familyId, expiresAt: rotated.expiresAt },
    refreshToken: rotated.refreshToken,
    refreshMaxAgeMs: rotated.maxAgeMs,
  };
}

export async function register({ name, email, phone, password }, metadata = {}) {
  const existing = await query('SELECT user_id FROM users WHERE email = ? LIMIT 1', [email]);
  if (existing.length) {
    throw conflict('An account with this email address already exists.', 'EMAIL_IN_USE');
  }

  const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);

  const result = await withTransaction(async (connection) => {
    const [insertResult] = await connection.query(
      `INSERT INTO users (name, email, password_hash, phone, role, is_active)
       VALUES (?, ?, ?, ?, 'CUSTOMER', 1)`,
      [name, email, passwordHash, phone],
    );
    await connection.query(
      `INSERT INTO notifications (user_id, title, message, type)
       VALUES (?, 'Welcome to QueueEase', 'Your account is ready. Browse services and generate a digital token whenever you need one.', 'SYSTEM')`,
      [insertResult.insertId],
    );
    return insertResult.insertId;
  });

  const rows = await query(`SELECT ${USER_COLUMNS} FROM users WHERE user_id = ?`, [result]);
  return startSession(rows[0], metadata);
}

export async function login({ email, password }, metadata = {}) {
  const rows = await query(
    `SELECT ${USER_COLUMNS}, password_hash FROM users WHERE email = ? LIMIT 1`,
    [email],
  );
  const user = rows[0];
  if (!user) {
    throw unauthorized('Email or password is incorrect.');
  }
  if (!user.is_active) {
    throw forbidden('This account has been deactivated. Contact an administrator.');
  }

  const matches = await bcrypt.compare(password, user.password_hash);
  if (!matches) {
    throw unauthorized('Email or password is incorrect.');
  }

  return startSession(user, metadata);
}

export async function updateProfile(userId, updates) {
  const fields = [];
  const values = [];

  if (updates.name !== undefined) {
    fields.push('name = ?');
    values.push(updates.name);
  }
  if (updates.email !== undefined) {
    const existing = await query('SELECT user_id FROM users WHERE email = ? AND user_id <> ? LIMIT 1', [
      updates.email,
      userId,
    ]);
    if (existing.length) {
      throw conflict('Another account already uses this email address.', 'EMAIL_IN_USE');
    }
    fields.push('email = ?');
    values.push(updates.email);
  }
  if (updates.phone !== undefined) {
    fields.push('phone = ?');
    values.push(updates.phone);
  }

  if (fields.length) {
    values.push(userId);
    await query(`UPDATE users SET ${fields.join(', ')} WHERE user_id = ?`, values);
  }

  const rows = await query(`SELECT ${USER_COLUMNS} FROM users WHERE user_id = ?`, [userId]);
  return serializeUser(rows[0]);
}

export async function changePassword(userId, { currentPassword, newPassword }, options = {}) {
  const rows = await query('SELECT password_hash FROM users WHERE user_id = ? LIMIT 1', [userId]);
  if (!rows.length) throw unauthorized('Account not found.');

  const matches = await bcrypt.compare(currentPassword, rows[0].password_hash);
  if (!matches) {
    throw unauthorized('Your current password is incorrect.');
  }
  if (currentPassword === newPassword) {
    throw conflict('Your new password must be different from the current password.', 'PASSWORD_REUSED');
  }

  const hash = await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS);
  await query('UPDATE users SET password_hash = ? WHERE user_id = ?', [hash, userId]);

  // A password change ends every other device's session. The current session
  // (when the caller presented a session-bound token) stays signed in.
  await revokeOtherSessions(userId, options.keepSessionId || null);
}

export async function getCurrentUser(userId) {
  const rows = await query(`SELECT ${USER_COLUMNS} FROM users WHERE user_id = ?`, [userId]);
  return rows.length ? serializeUser(rows[0]) : null;
}
