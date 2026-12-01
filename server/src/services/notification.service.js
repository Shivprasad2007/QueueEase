import { query } from '../config/db.js';
import { notFound, forbidden } from '../utils/errors.js';
import { emitNotification } from '../realtime.js';
import { parsePagination, paginationMeta } from '../utils/http.js';

export function serializeNotification(row) {
  return {
    id: Number(row.notification_id),
    tokenId: row.token_id ? Number(row.token_id) : null,
    title: row.title,
    message: row.message,
    type: row.type,
    isRead: Boolean(row.is_read),
    sentAt: row.sent_at,
    readAt: row.read_at,
  };
}

export async function createNotification(connection, { userId, tokenId = null, title, message, type = 'TOKEN' }) {
  const [result] = await connection.query(
    `INSERT INTO notifications (user_id, token_id, title, message, type)
     VALUES (?, ?, ?, ?, ?)`,
    [userId, tokenId, title, message, type],
  );
  const [rows] = await connection.query(
    `SELECT notification_id, user_id, token_id, title, message, type, is_read, sent_at, read_at
     FROM notifications WHERE notification_id = ?`,
    [result.insertId],
  );
  return rows[0];
}

export async function deliverNotification(row) {
  emitNotification(row.user_id, serializeNotification(row));
}

export async function listNotifications(userId, queryParams = {}) {
  const { page, limit, offset } = parsePagination(queryParams, { page: 1, limit: 20, maxLimit: 100 });
  const rows = await query(
    `SELECT notification_id, token_id, title, message, type, is_read, sent_at, read_at
     FROM notifications WHERE user_id = ?
     ORDER BY sent_at DESC, notification_id DESC
     LIMIT ? OFFSET ?`,
    [userId, limit, offset],
  );
  const countRows = await query('SELECT COUNT(*) AS total FROM notifications WHERE user_id = ?', [userId]);
  const unreadRows = await query(
    'SELECT COUNT(*) AS unread FROM notifications WHERE user_id = ? AND is_read = 0',
    [userId],
  );

  return {
    items: rows.map(serializeNotification),
    unreadCount: Number(unreadRows[0].unread),
    pagination: paginationMeta({ page, limit }, Number(countRows[0].total)),
  };
}

export async function getUnreadCount(userId) {
  const rows = await query(
    'SELECT COUNT(*) AS unread FROM notifications WHERE user_id = ? AND is_read = 0',
    [userId],
  );
  return Number(rows[0].unread);
}

export async function markAsRead(userId, notificationId) {
  const rows = await query(
    'SELECT notification_id, user_id, is_read FROM notifications WHERE notification_id = ? LIMIT 1',
    [notificationId],
  );
  if (!rows.length) throw notFound('Notification not found.');
  if (Number(rows[0].user_id) !== Number(userId)) throw forbidden('This notification belongs to another user.');

  if (!rows[0].is_read) {
    await query('UPDATE notifications SET is_read = 1, read_at = NOW() WHERE notification_id = ?', [notificationId]);
  }
  return { id: Number(notificationId), isRead: true };
}

export async function markAllAsRead(userId) {
  const result = await query(
    'UPDATE notifications SET is_read = 1, read_at = NOW() WHERE user_id = ? AND is_read = 0',
    [userId],
  );
  return { updated: result.affectedRows };
}
