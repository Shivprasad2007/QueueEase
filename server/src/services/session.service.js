import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { query, withTransaction } from '../config/db.js';
import { unauthorized, forbidden } from '../utils/errors.js';
import { USER_COLUMNS, serializeUser } from '../utils/serializers.js';

const REFRESH_TTL_MS = env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;

function randomToken() {
  return crypto.randomBytes(48).toString('base64url');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function describeRequest(req) {
  return {
    userAgent: String(req.get('user-agent') || '').slice(0, 255),
    ipAddress: String(req.ip || req.socket?.remoteAddress || '').slice(0, 64),
  };
}

/**
 * Starts a new session family for a user.
 *
 * The raw refresh token is returned exactly once. Only its SHA-256 hash is
 * stored, so a database leak cannot be replayed as a valid session.
 */
export async function createSession(user, metadata = {}) {
  const refreshToken = randomToken();
  const tokenHash = hashToken(refreshToken);
  const familyId = crypto.randomUUID();

  const result = await query(
    `INSERT INTO refresh_tokens
       (user_id, family_id, token_hash, user_agent, ip_address, expires_at, last_used_at)
     VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? DAY), NOW())`,
    [
      user.user_id,
      familyId,
      tokenHash,
      metadata.userAgent || '',
      metadata.ipAddress || '',
      env.REFRESH_TOKEN_TTL_DAYS,
    ],
  );

  const rows = await query('SELECT expires_at FROM refresh_tokens WHERE token_id = ?', [result.insertId]);
  return {
    refreshToken,
    familyId,
    expiresAt: rows[0].expires_at,
    maxAgeMs: REFRESH_TTL_MS,
  };
}

/**
 * Rotates a refresh token.
 *
 * Rotation is serialized with SELECT ... FOR UPDATE. Presenting an already
 * revoked token is treated as reuse and revokes every token in the family.
 */
export async function rotateRefreshToken(rawToken, metadata = {}) {
  const tokenHash = hashToken(rawToken);

  const outcome = await withTransaction(async (connection) => {
    const [rows] = await connection.query(
      `SELECT token_id, user_id, family_id, revoked_at, expires_at <= NOW() AS expired
       FROM refresh_tokens
       WHERE token_hash = ?
       LIMIT 1
       FOR UPDATE`,
      [tokenHash],
    );

    if (!rows.length) return { status: 'unknown' };
    const current = rows[0];

    if (current.revoked_at) {
      await connection.query(
        'UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = ? AND revoked_at IS NULL',
        [current.family_id],
      );
      return { status: 'reuse' };
    }

    if (current.expired) {
      await connection.query(
        'UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = ? AND revoked_at IS NULL',
        [current.family_id],
      );
      return { status: 'expired' };
    }

    const [userRows] = await connection.query(
      `SELECT ${USER_COLUMNS} FROM users WHERE user_id = ? LIMIT 1`,
      [current.user_id],
    );
    if (!userRows.length) return { status: 'unknown' };
    const user = userRows[0];
    if (!user.is_active) {
      await connection.query(
        'UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = ? AND revoked_at IS NULL',
        [current.family_id],
      );
      return { status: 'inactive' };
    }

    const refreshToken = randomToken();
    const nextHash = hashToken(refreshToken);

    await connection.query(
      `UPDATE refresh_tokens
       SET revoked_at = NOW(), replaced_by_hash = ?, last_used_at = NOW()
       WHERE token_id = ?`,
      [nextHash, current.token_id],
    );

    const [insertResult] = await connection.query(
      `INSERT INTO refresh_tokens
         (user_id, family_id, token_hash, user_agent, ip_address, expires_at, last_used_at)
       VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? DAY), NOW())`,
      [
        current.user_id,
        current.family_id,
        nextHash,
        metadata.userAgent || '',
        metadata.ipAddress || '',
        env.REFRESH_TOKEN_TTL_DAYS,
      ],
    );

    const [expiryRows] = await connection.query(
      'SELECT expires_at FROM refresh_tokens WHERE token_id = ?',
      [insertResult.insertId],
    );

    return {
      status: 'rotated',
      account: user,
      user: serializeUser(user),
      familyId: current.family_id,
      refreshToken,
      expiresAt: expiryRows[0].expires_at,
      maxAgeMs: REFRESH_TTL_MS,
    };
  });

  if (outcome.status === 'rotated') {
    return outcome;
  }
  if (outcome.status === 'reuse') {
    throw unauthorized('This session was already used. All sessions in the family have been revoked. Please sign in again.');
  }
  if (outcome.status === 'inactive') {
    throw forbidden('This account has been deactivated. Contact an administrator.');
  }
  throw unauthorized('Your session is invalid or has expired. Please sign in again.');
}

export async function revokeSessionByToken(rawToken) {
  const tokenHash = hashToken(rawToken);
  const rows = await query('SELECT family_id FROM refresh_tokens WHERE token_hash = ? LIMIT 1', [tokenHash]);
  if (!rows.length) return null;

  await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = ? AND revoked_at IS NULL', [
    rows[0].family_id,
  ]);
  return rows[0].family_id;
}

export async function revokeFamily(userId, familyId) {
  const result = await query(
    `UPDATE refresh_tokens SET revoked_at = NOW()
     WHERE user_id = ? AND family_id = ? AND revoked_at IS NULL`,
    [userId, familyId],
  );
  return result.affectedRows;
}

export async function revokeFamilyById(familyId) {
  const result = await query(
    'UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = ? AND revoked_at IS NULL',
    [familyId],
  );
  return result.affectedRows;
}

export async function revokeOtherSessions(userId, keepFamilyId) {
  if (keepFamilyId) {
    await query(
      `UPDATE refresh_tokens SET revoked_at = NOW()
       WHERE user_id = ? AND family_id <> ? AND revoked_at IS NULL`,
      [userId, keepFamilyId],
    );
    return;
  }
  await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [userId]);
}

export async function revokeAllSessions(userId) {
  await revokeOtherSessions(userId, null);
}

export async function listUserSessions(userId, currentFamilyId) {
  const rows = await query(
    `SELECT family_id, user_agent, ip_address, expires_at, created_at, last_used_at
     FROM refresh_tokens
     WHERE user_id = ? AND revoked_at IS NULL AND expires_at > NOW()
     ORDER BY token_id DESC`,
    [userId],
  );

  const sessions = new Map();
  for (const row of rows) {
    const existing = sessions.get(row.family_id);
    if (!existing) {
      sessions.set(row.family_id, {
        id: row.family_id,
        createdAt: row.created_at,
        lastUsedAt: row.last_used_at,
        expiresAt: row.expires_at,
        userAgent: row.user_agent,
        ipAddress: row.ip_address,
        current: row.family_id === currentFamilyId,
      });
      continue;
    }
    // Rows are newest-first, so the last write is the family's original start.
    existing.createdAt = row.created_at;
    if (!existing.lastUsedAt && row.last_used_at) existing.lastUsedAt = row.last_used_at;
  }

  return [...sessions.values()];
}

export async function isSessionActive(familyId) {
  if (!familyId) return true;
  const rows = await query(
    `SELECT 1 FROM refresh_tokens
     WHERE family_id = ? AND revoked_at IS NULL AND expires_at > NOW()
     LIMIT 1`,
    [familyId],
  );
  return rows.length > 0;
}
