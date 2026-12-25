import { pool } from '../config/db.js';

function csvCell(value) {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function toCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push(headers.map((header) => csvCell(row[header])).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

function dateWhere(alias, from, to) {
  const conditions = [];
  const values = [];
  if (from) {
    conditions.push(`${alias}.queue_date >= ?`);
    values.push(from);
  }
  if (to) {
    conditions.push(`${alias}.queue_date <= ?`);
    values.push(to);
  }
  return { clause: conditions.length ? ` AND ${conditions.join(' AND ')}` : '', values };
}

export async function exportReport(type, { from, to }) {
  if (type === 'feedback') {
    const conditions = [];
    const values = [];
    if (from) {
      conditions.push('DATE(f.created_at) >= ?');
      values.push(from);
    }
    if (to) {
      conditions.push('DATE(f.created_at) <= ?');
      values.push(to);
    }
    const clause = conditions.length ? ` AND ${conditions.join(' AND ')}` : '';
    const [rows] = await pool.query(
      `SELECT t.token_label AS 'Token', s.service_name AS 'Service',
              u.name AS 'Customer', u.email AS 'Email',
              f.rating AS 'Rating', f.comment AS 'Comment',
              DATE_FORMAT(f.created_at, '%Y-%m-%d %H:%i') AS 'Submitted at'
       FROM token_feedback f
       JOIN tokens t ON t.token_id = f.token_id
       JOIN queues q ON q.queue_id = t.queue_id
       JOIN services s ON s.service_id = q.service_id
       JOIN users u ON u.user_id = f.customer_id
       WHERE 1 = 1${clause}
       ORDER BY f.created_at DESC, f.feedback_id DESC`,
      values,
    );
    const headers = ['Token', 'Service', 'Customer', 'Email', 'Rating', 'Comment', 'Submitted at'];
    return { filename: 'queueease-feedback.csv', csv: toCsv(headers, rows) };
  }

  if (type === 'staff-performance') {
    const dateConditions = [];
    const values = [];
    if (from) {
      dateConditions.push('q.queue_date >= ?');
      values.push(from);
    }
    if (to) {
      dateConditions.push('q.queue_date <= ?');
      values.push(to);
    }
    const joinClause = dateConditions.length ? ` AND ${dateConditions.join(' AND ')}` : '';
    const [rows] = await pool.query(
      `SELECT u.name AS 'Staff',
              COUNT(q.queue_id) AS 'Tokens called',
              COALESCE(SUM(q.queue_id IS NOT NULL AND t.status = 'COMPLETED'), 0) AS 'Completed',
              COALESCE(SUM(q.queue_id IS NOT NULL AND t.status = 'SKIPPED'), 0) AS 'Skipped',
              COALESCE(ROUND(AVG(CASE WHEN q.queue_id IS NOT NULL AND t.completed_at IS NOT NULL AND t.called_at IS NOT NULL
                    THEN TIMESTAMPDIFF(SECOND, t.called_at, t.completed_at) END) / 60, 1), 0) AS 'Avg service minutes',
              COALESCE(ROUND(100 * SUM(q.queue_id IS NOT NULL AND t.status = 'COMPLETED') / NULLIF(COUNT(q.queue_id), 0), 1), 0) AS 'Completion %'
       FROM users u
       LEFT JOIN tokens t ON t.called_by = u.user_id
       LEFT JOIN queues q ON q.queue_id = t.queue_id${joinClause}
       WHERE u.role = 'STAFF'
       GROUP BY u.user_id
       ORDER BY u.name`,
      values,
    );
    const headers = [
      'Staff', 'Tokens called', 'Completed', 'Skipped', 'Avg service minutes', 'Completion %',
    ];
    return { filename: 'queueease-staff-performance.csv', csv: toCsv(headers, rows) };
  }

  if (type === 'daily-summary') {
    const filters = dateWhere('q', from, to);
    const [rows] = await pool.query(
      `SELECT DATE_FORMAT(q.queue_date, '%Y-%m-%d') AS 'Date',
              COUNT(*) AS 'Generated',
              COALESCE(SUM(t.status = 'COMPLETED'), 0) AS 'Completed',
              COALESCE(SUM(t.status = 'CANCELLED'), 0) AS 'Cancelled',
              COALESCE(SUM(t.status = 'SKIPPED'), 0) AS 'Skipped',
              COALESCE(ROUND(AVG(CASE WHEN t.called_at IS NOT NULL
                    THEN TIMESTAMPDIFF(SECOND, t.created_at, t.called_at) END) / 60, 1), 0) AS 'Avg wait minutes',
              COALESCE(ROUND(AVG(CASE WHEN t.completed_at IS NOT NULL AND t.called_at IS NOT NULL
                    THEN TIMESTAMPDIFF(SECOND, t.called_at, t.completed_at) END) / 60, 1), 0) AS 'Avg service minutes',
              COUNT(DISTINCT t.customer_id) AS 'Unique visitors'
       FROM tokens t
       JOIN queues q ON q.queue_id = t.queue_id
       WHERE 1 = 1${filters.clause}
       GROUP BY q.queue_date
       ORDER BY q.queue_date DESC`,
      filters.values,
    );
    const headers = [
      'Date', 'Generated', 'Completed', 'Cancelled', 'Skipped',
      'Avg wait minutes', 'Avg service minutes', 'Unique visitors',
    ];
    return { filename: 'queueease-daily-summary.csv', csv: toCsv(headers, rows) };
  }

  if (type === 'tokens') {
    const filters = dateWhere('q', from, to);
    const [rows] = await pool.query(
      `SELECT t.token_label AS 'Token', s.service_name AS 'Service',
              u.name AS 'Customer', u.email AS 'Email', u.phone AS 'Phone',
              t.status AS 'Status',
              DATE_FORMAT(t.created_at, '%Y-%m-%d %H:%i') AS 'Generated at',
              DATE_FORMAT(t.called_at, '%Y-%m-%d %H:%i') AS 'Called at',
              DATE_FORMAT(t.completed_at, '%Y-%m-%d %H:%i') AS 'Completed at',
              c.counter_name AS 'Counter', cb.name AS 'Served by'
       FROM tokens t
       JOIN queues q ON q.queue_id = t.queue_id
       JOIN services s ON s.service_id = q.service_id
       JOIN users u ON u.user_id = t.customer_id
       LEFT JOIN counters c ON c.counter_id = t.serving_counter_id
       LEFT JOIN users cb ON cb.user_id = t.called_by
       WHERE 1 = 1${filters.clause}
       ORDER BY q.queue_date DESC, t.token_number ASC`,
      filters.values,
    );
    const headers = [
      'Token', 'Service', 'Customer', 'Email', 'Phone', 'Status',
      'Generated at', 'Called at', 'Completed at', 'Counter', 'Served by',
    ];
    return { filename: 'queueease-tokens.csv', csv: toCsv(headers, rows) };
  }

  if (type === 'services') {
    const filters = dateWhere('q', from, to);
    const [rows] = await pool.query(
      `SELECT s.service_name AS 'Service', s.prefix AS 'Prefix',
              COUNT(t.token_id) AS 'Total tokens',
              COALESCE(SUM(t.status = 'COMPLETED'), 0) AS 'Completed',
              COALESCE(SUM(t.status = 'CANCELLED'), 0) AS 'Cancelled',
              COALESCE(SUM(t.status = 'SKIPPED'), 0) AS 'Skipped',
              COALESCE(SUM(t.status = 'WAITING'), 0) AS 'Waiting now',
              ROUND(AVG(CASE WHEN t.completed_at IS NOT NULL AND t.called_at IS NOT NULL
                    THEN TIMESTAMPDIFF(SECOND, t.called_at, t.completed_at) END) / 60, 1) AS 'Avg service minutes'
       FROM services s
       LEFT JOIN queues q ON q.service_id = s.service_id${filters.clause.replace('q.', 'q.')}
       LEFT JOIN tokens t ON t.queue_id = q.queue_id
       WHERE 1 = 1
       GROUP BY s.service_id
       ORDER BY s.service_name`,
      filters.values,
    );
    const headers = [
      'Service', 'Prefix', 'Total tokens', 'Completed', 'Cancelled',
      'Skipped', 'Waiting now', 'Avg service minutes',
    ];
    return { filename: 'queueease-services.csv', csv: toCsv(headers, rows) };
  }

  if (type === 'customers') {
    const [rows] = await pool.query(
      `SELECT u.name AS 'Customer', u.email AS 'Email', u.phone AS 'Phone',
              IF(u.is_active = 1, 'Active', 'Inactive') AS 'Account status',
              COUNT(t.token_id) AS 'Total tokens',
              MAX(t.created_at) AS 'Last token',
              DATE_FORMAT(u.created_at, '%Y-%m-%d') AS 'Registered'
       FROM users u
       LEFT JOIN tokens t ON t.customer_id = u.user_id
       WHERE u.role = 'CUSTOMER'
       GROUP BY u.user_id
       ORDER BY u.name`,
    );
    const headers = [
      'Customer', 'Email', 'Phone', 'Account status', 'Total tokens', 'Last token', 'Registered',
    ];
    return { filename: 'queueease-customers.csv', csv: toCsv(headers, rows) };
  }

  if (type === 'staff') {
    const [rows] = await pool.query(
      `SELECT u.name AS 'Staff', u.email AS 'Email', u.phone AS 'Phone',
              IF(u.is_active = 1, 'Active', 'Inactive') AS 'Account status',
              GROUP_CONCAT(DISTINCT c.counter_name ORDER BY c.counter_name SEPARATOR ' | ') AS 'Assigned counters',
              (SELECT COUNT(*) FROM tokens t WHERE t.called_by = u.user_id) AS 'Tokens called',
              (SELECT COUNT(*) FROM tokens t WHERE t.called_by = u.user_id AND t.status = 'COMPLETED') AS 'Completed'
       FROM users u
       LEFT JOIN counter_staff cs ON cs.staff_id = u.user_id
       LEFT JOIN counters c ON c.counter_id = cs.counter_id
       WHERE u.role = 'STAFF'
       GROUP BY u.user_id
       ORDER BY u.name`,
    );
    const headers = [
      'Staff', 'Email', 'Phone', 'Account status', 'Assigned counters', 'Tokens called', 'Completed',
    ];
    return { filename: 'queueease-staff.csv', csv: toCsv(headers, rows) };
  }

  throw new Error('Unsupported report type.');
}
