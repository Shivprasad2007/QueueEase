import { pool, withTransaction } from '../config/db.js';
import { conflict, forbidden, notFound } from '../utils/errors.js';
import { parsePagination, paginationMeta } from '../utils/http.js';

function serializeFeedbackRow(row) {
  return {
    id: Number(row.feedback_id),
    tokenId: Number(row.token_id),
    customerId: Number(row.customer_id),
    rating: Number(row.rating),
    comment: row.comment || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(row.token_label !== undefined ? { tokenLabel: row.token_label } : {}),
    ...(row.service_id !== undefined
      ? {
          service: {
            id: Number(row.service_id),
            name: row.service_name,
            prefix: row.prefix,
          },
        }
      : {}),
    ...(row.customer_name !== undefined
      ? {
          customer: {
            id: Number(row.customer_id),
            name: row.customer_name,
            email: row.customer_email,
          },
        }
      : {}),
  };
}

export function serializeTokenFeedback(row) {
  if (!row?.feedback_id) return null;
  return {
    id: Number(row.feedback_id),
    rating: Number(row.rating),
    comment: row.comment || null,
    createdAt: row.created_at,
  };
}

export async function submitFeedback(customerId, tokenId, { rating, comment }) {
  const normalizedComment = comment && String(comment).trim() ? String(comment).trim() : null;

  let feedbackId;
  let tokenLabel;

  await withTransaction(async (connection) => {
    const [tokenRows] = await connection.query(
      `SELECT token_id, customer_id, status, token_label
       FROM tokens WHERE token_id = ? FOR UPDATE`,
      [tokenId],
    );
    const token = tokenRows[0];
    if (!token) throw notFound('Token not found.');
    if (Number(token.customer_id) !== Number(customerId)) {
      throw forbidden('This token belongs to another customer.');
    }
    if (token.status !== 'COMPLETED') {
      throw conflict(
        'Feedback can only be submitted after the service for this token is completed.',
        'TOKEN_NOT_COMPLETED',
      );
    }

    const [existing] = await connection.query(
      'SELECT feedback_id FROM token_feedback WHERE token_id = ? LIMIT 1',
      [tokenId],
    );
    if (existing.length) {
      throw conflict('Feedback has already been submitted for this token.', 'FEEDBACK_EXISTS');
    }

    try {
      const [result] = await connection.query(
        `INSERT INTO token_feedback (token_id, customer_id, rating, comment)
         VALUES (?, ?, ?, ?)`,
        [tokenId, customerId, rating, normalizedComment],
      );
      feedbackId = result.insertId;
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        throw conflict('Feedback has already been submitted for this token.', 'FEEDBACK_EXISTS');
      }
      throw error;
    }
    tokenLabel = token.token_label;
  });

  const [rows] = await pool.query(
    'SELECT feedback_id, token_id, customer_id, rating, comment, created_at, updated_at FROM token_feedback WHERE feedback_id = ?',
    [feedbackId],
  );
  return { feedback: serializeFeedbackRow(rows[0]), tokenLabel };
}

export async function getFeedbackSummary({ from, to, executor = pool } = {}) {
  const conditions = [];
  const values = [];
  if (from) {
    conditions.push('tf.created_at >= ?');
    values.push(from);
  }
  if (to) {
    conditions.push('tf.created_at < DATE_ADD(?, INTERVAL 1 DAY)');
    values.push(to);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const [rows] = await executor.query(
    `SELECT tf.rating, COUNT(*) AS count, AVG(tf.rating) AS average_rating
     FROM token_feedback tf ${where}
     GROUP BY tf.rating`,
    values,
  );
  const counts = new Map(rows.map((row) => [Number(row.rating), Number(row.count)]));
  const distribution = [1, 2, 3, 4, 5].map((rating) => ({
    rating,
    count: counts.get(rating) || 0,
  }));
  const total = distribution.reduce((sum, entry) => sum + entry.count, 0);
  const weighted = distribution.reduce((sum, entry) => sum + entry.rating * entry.count, 0);
  return {
    total,
    averageRating: total ? Math.round((weighted / total) * 10) / 10 : 0,
    distribution,
  };
}

export async function listAdminFeedback(filters = {}) {
  const { page, limit, offset } = parsePagination(filters, {
    page: 1,
    limit: 20,
    maxLimit: 100,
  });
  const conditions = ['1 = 1'];
  const values = [];

  if (filters.rating) {
    conditions.push('f.rating = ?');
    values.push(Number(filters.rating));
  }
  if (filters.serviceId) {
    conditions.push('s.service_id = ?');
    values.push(Number(filters.serviceId));
  }
  if (filters.search) {
    conditions.push(
      '(t.token_label LIKE ? OR u.name LIKE ? OR u.email LIKE ? OR f.comment LIKE ?)',
    );
    const term = `%${filters.search}%`;
    values.push(term, term, term, term);
  }

  const where = conditions.join(' AND ');
  const [rows] = await pool.query(
    `SELECT f.feedback_id, f.token_id, f.customer_id, f.rating, f.comment,
            f.created_at, f.updated_at,
            t.token_label, s.service_id, s.service_name, s.prefix,
            u.name AS customer_name, u.email AS customer_email
     FROM token_feedback f
     JOIN tokens t ON t.token_id = f.token_id
     JOIN queues q ON q.queue_id = t.queue_id
     JOIN services s ON s.service_id = q.service_id
     JOIN users u ON u.user_id = f.customer_id
     WHERE ${where}
     ORDER BY f.created_at DESC, f.feedback_id DESC
     LIMIT ? OFFSET ?`,
    [...values, limit, offset],
  );
  const [countRows] = await pool.query(
    `SELECT COUNT(*) AS total
     FROM token_feedback f
     JOIN tokens t ON t.token_id = f.token_id
     JOIN queues q ON q.queue_id = t.queue_id
     JOIN services s ON s.service_id = q.service_id
     JOIN users u ON u.user_id = f.customer_id
     WHERE ${where}`,
    values,
  );

  return {
    items: rows.map(serializeFeedbackRow),
    summary: await getFeedbackSummary(),
    pagination: paginationMeta({ page, limit }, Number(countRows[0].total)),
  };
}
