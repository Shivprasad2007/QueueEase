import { withTransaction } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import { enrichLiveToken, getTokenRowById, serializeToken } from './queue.service.js';
import { evaluateQrEligibility } from './qr.eligibility.service.js';

function rejection(status, message, code, failureReason) {
  return {
    error: new AppError(status, message, code),
    failureReason,
  };
}

async function recordScanAttempt(
  executor,
  { tokenId, scannedBy, nonce, result, failureReason = null },
) {
  await executor.query(
    `INSERT INTO token_scans (token_id, scanned_by, nonce, result, failure_reason)
     VALUES (?, ?, ?, ?, ?)`,
    [tokenId, scannedBy, nonce || null, result, failureReason],
  );
}

async function hasSuccessfulScan(executor, tokenId) {
  const [rows] = await executor.query(
    `SELECT scan_id FROM token_scans
     WHERE token_id = ? AND result = 'SUCCESS'
     LIMIT 1 FOR UPDATE`,
    [tokenId],
  );
  return rows.length > 0;
}

async function assignedActiveCounters(executor, staffId, serviceId) {
  const [rows] = await executor.query(
    `SELECT c.counter_id, c.counter_name
     FROM counter_staff cs
     JOIN counters c ON c.counter_id = cs.counter_id
     WHERE cs.staff_id = ? AND c.service_id = ? AND c.is_active = 1`,
    [staffId, serviceId],
  );
  return rows;
}

/**
 * Minimal staff-facing scan result DTO. Customer email/phone and other fields
 * the scanner does not need are deliberately omitted; only the display name,
 * token state, queue position, generation time and routing labels are exposed.
 */
export function serializeStaffScanToken(token) {
  if (!token) return null;
  const position =
    Number.isInteger(token.position) && token.position >= 0 ? token.position : null;
  return {
    id: token.id,
    label: token.label,
    status: token.status,
    position,
    createdAt: token.createdAt,
    service: token.service ? { id: token.service.id, name: token.service.name } : null,
    counter: token.counter ? { id: token.counter.id, name: token.counter.name } : null,
    customer: token.customer ? { name: token.customer.name } : null,
  };
}

/**
 * Validate a signed QR token for a staff scan and atomically record the attempt.
 *
 * Policy:
 * - Only STAFF accounts may scan. Admins remain on admin-only endpoints.
 * - Staff must be assigned to an active counter supporting the token's service.
 * - A token already called to a counter may only be scanned by staff assigned to
 *   that serving counter.
 * - Token must be WAITING or CALLED, belong to today's queue, and WAITING tokens
 *   require an OPEN queue and active service.
 * - One successful scan per token is allowed. Failures are recorded too, and the
 *   token row is locked so concurrent scans are serialized.
 */
export async function validateTokenForScan(user, { tokenId, nonce }) {
  const outcome = await withTransaction(async (connection) => {
    const [lockedRows] = await connection.query(
      'SELECT token_id FROM tokens WHERE token_id = ? FOR UPDATE',
      [tokenId],
    );
    if (!lockedRows.length) {
      return { error: new AppError(404, 'Token not found.', 'TOKEN_NOT_FOUND') };
    }

    if (!user || user.role !== 'STAFF') {
      return { error: new AppError(403, 'Staff access is required.', 'FORBIDDEN') };
    }

    const [[token]] = await connection.query(
      `SELECT t.token_id, t.status, t.serving_counter_id,
              q.queue_id, q.service_id, q.status AS queue_status,
              (q.queue_date = CURDATE()) AS queue_is_today,
              s.is_active AS service_is_active
       FROM tokens t
       JOIN queues q ON q.queue_id = t.queue_id
       JOIN services s ON s.service_id = q.service_id
       WHERE t.token_id = ?`,
      [tokenId],
    );

    const reject = async (status, message, code, reason) => {
      await recordScanAttempt(connection, {
        tokenId: token.token_id,
        scannedBy: user.user_id,
        nonce,
        result: 'FAILURE',
        failureReason: reason,
      });
      return rejection(status, message, code, reason);
    };

    const assignedCounters = await assignedActiveCounters(
      connection,
      user.user_id,
      token.service_id,
    );
    if (!assignedCounters.length) {
      return reject(
        403,
        'This token belongs to a service not supported by your assigned counters.',
        'FORBIDDEN',
        'WRONG_SERVICE',
      );
    }

    if (token.serving_counter_id) {
      const servingCounterId = Number(token.serving_counter_id);
      if (
        !assignedCounters.some((counter) => Number(counter.counter_id) === servingCounterId)
      ) {
        return reject(
          403,
          'This token is assigned to another counter.',
          'FORBIDDEN',
          'WRONG_COUNTER',
        );
      }
    }

    const eligibility = evaluateQrEligibility({
      status: token.status,
      queueIsToday: token.queue_is_today,
      queueStatus: token.queue_status,
      serviceIsActive: token.service_is_active,
      servingCounterId: token.serving_counter_id,
    });
    if (!eligibility.eligible) {
      switch (eligibility.reason) {
        case 'INELIGIBLE_STATUS':
          return reject(
            409,
            `Token cannot be scanned because it is ${token.status.toLowerCase()}.`,
            'TOKEN_NOT_ELIGIBLE',
            `STATUS_${token.status}`,
          );
        case 'STALE_QUEUE':
          return reject(
            409,
            'This token is not valid for today’s queue.',
            'TOKEN_EXPIRED',
            'STALE_QUEUE',
          );
        case 'QUEUE_NOT_OPEN':
          return reject(
            409,
            'This queue is not open for service.',
            'QUEUE_NOT_OPEN',
            'QUEUE_NOT_OPEN',
          );
        case 'SERVICE_INACTIVE':
          return reject(
            409,
            'This service is currently unavailable.',
            'SERVICE_INACTIVE',
            'SERVICE_INACTIVE',
          );
        case 'UNASSIGNED_TOKEN':
          return reject(
            409,
            'This called token is not assigned to an active counter.',
            'TOKEN_NOT_ELIGIBLE',
            'UNASSIGNED_TOKEN',
          );
        default:
          return reject(
            409,
            'This token cannot be scanned in its current state.',
            'TOKEN_NOT_ELIGIBLE',
            'INELIGIBLE_TOKEN',
          );
      }
    }

    if (await hasSuccessfulScan(connection, token.token_id)) {
      return reject(
        409,
        'This token has already been scanned. Duplicate processing is prevented.',
        'DUPLICATE_SCAN',
        'DUPLICATE_SCAN',
      );
    }

    try {
      const [insertResult] = await connection.query(
        `INSERT INTO token_scans (token_id, scanned_by, nonce, result)
         VALUES (?, ?, ?, 'SUCCESS')`,
        [token.token_id, user.user_id, nonce],
      );
      const [[scanRow]] = await connection.query(
        'SELECT scanned_at FROM token_scans WHERE scan_id = ?',
        [insertResult.insertId],
      );
      const row = await getTokenRowById(connection, token.token_id);
      return {
        ok: true,
        row,
        scan: {
          id: Number(insertResult.insertId),
          result: 'SUCCESS',
          scannedAt: scanRow.scanned_at,
        },
      };
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        return reject(
          409,
          'This token has already been scanned. Duplicate processing is prevented.',
          'DUPLICATE_SCAN',
          'DUPLICATE_SCAN',
        );
      }
      throw error;
    }
  });

  if (outcome.error) throw outcome.error;

  const token = await enrichLiveToken(serializeToken(outcome.row));
  return { token: serializeStaffScanToken(token), scan: outcome.scan };
}
