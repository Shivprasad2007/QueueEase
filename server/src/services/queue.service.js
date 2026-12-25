import { pool, withTransaction } from '../config/db.js';
import { conflict, forbidden, notFound } from '../utils/errors.js';
import { createNotification, deliverNotification } from './notification.service.js';
import { getBooleanSetting } from './setting.service.js';
import { emitQueueUpdate, emitPublicQueueUpdate } from '../realtime.js';
import { getPublicQueueDisplay } from './public-display.service.js';

export const TOKEN_SELECT = `
  SELECT t.token_id, t.queue_id, t.token_number, t.token_label, t.customer_id, t.status,
         t.created_at, t.called_at, t.last_called_at, t.completed_at, t.cancelled_at, t.skipped_at,
         t.called_by, t.serving_counter_id,
         DATE_FORMAT(q.queue_date, '%Y-%m-%d') AS queue_date, q.status AS queue_status,
         s.service_id, s.service_name, s.prefix, s.avg_service_minutes,
         u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
         cb.name AS called_by_name, c.counter_name,
         tf.feedback_id, tf.rating AS feedback_rating, tf.comment AS feedback_comment,
         tf.created_at AS feedback_created_at
  FROM tokens t
  JOIN queues q ON q.queue_id = t.queue_id
  JOIN services s ON s.service_id = q.service_id
  JOIN users u ON u.user_id = t.customer_id
  LEFT JOIN users cb ON cb.user_id = t.called_by
  LEFT JOIN counters c ON c.counter_id = t.serving_counter_id
  LEFT JOIN token_feedback tf ON tf.token_id = t.token_id
`;

async function q(executor, sql, params = []) {
  const [rows] = await executor.query(sql, params);
  return rows;
}

async function one(executor, sql, params = []) {
  const rows = await q(executor, sql, params);
  return rows[0] || null;
}

export function serializeToken(row) {
  if (!row) return null;
  return {
    id: Number(row.token_id),
    queueId: Number(row.queue_id),
    tokenNumber: Number(row.token_number),
    label: row.token_label,
    status: row.status,
    createdAt: row.created_at,
    calledAt: row.called_at,
    lastCalledAt: row.last_called_at,
    completedAt: row.completed_at,
    cancelledAt: row.cancelled_at,
    skippedAt: row.skipped_at,
    queue: {
      id: Number(row.queue_id),
      date: row.queue_date,
      status: row.queue_status,
    },
    service: {
      id: Number(row.service_id),
      name: row.service_name,
      prefix: row.prefix,
      avgServiceMinutes: Number(row.avg_service_minutes),
    },
    customer: {
      id: Number(row.customer_id),
      name: row.customer_name,
      email: row.customer_email,
      phone: row.customer_phone,
    },
    counter: row.serving_counter_id
      ? { id: Number(row.serving_counter_id), name: row.counter_name }
      : null,
    calledBy: row.called_by ? { id: Number(row.called_by), name: row.called_by_name } : null,
    feedback: row.feedback_id
      ? {
          id: Number(row.feedback_id),
          rating: Number(row.feedback_rating),
          comment: row.feedback_comment || null,
          createdAt: row.feedback_created_at,
        }
      : null,
  };
}

export async function ensureTodayQueue(executor, serviceId, { create = true, lock = false } = {}) {
  const lockClause = lock ? ' FOR UPDATE' : '';
  let queue = await one(
    executor,
    `SELECT queue_id, service_id, DATE_FORMAT(queue_date, '%Y-%m-%d') AS queue_date, status
     FROM queues WHERE service_id = ? AND queue_date = CURDATE()${lockClause}`,
    [serviceId],
  );

  if (!queue && create) {
    try {
      const result = await q(
        executor,
        `INSERT INTO queues (service_id, queue_date, status) VALUES (?, CURDATE(), 'OPEN')`,
        [serviceId],
      );
      queue = await one(
        executor,
        `SELECT queue_id, service_id, DATE_FORMAT(queue_date, '%Y-%m-%d') AS queue_date, status
         FROM queues WHERE queue_id = ?`,
        [result.insertId],
      );
    } catch (error) {
      if (error.code !== 'ER_DUP_ENTRY') throw error;
      queue = await one(
        executor,
        `SELECT queue_id, service_id, DATE_FORMAT(queue_date, '%Y-%m-%d') AS queue_date, status
         FROM queues WHERE service_id = ? AND queue_date = CURDATE()${lockClause}`,
        [serviceId],
      );
    }
  }

  return queue;
}

async function averageHandlingMinutes(executor, queueId, fallback) {
  const row = await one(
    executor,
    `SELECT AVG(avg_seconds) AS avg_seconds FROM (
       SELECT TIMESTAMPDIFF(SECOND, called_at, completed_at) AS avg_seconds
       FROM tokens
       WHERE queue_id = ? AND status = 'COMPLETED'
         AND called_at IS NOT NULL AND completed_at IS NOT NULL
         AND completed_at >= called_at
       ORDER BY completed_at DESC
       LIMIT 20
     ) recent`,
    [queueId],
  );
  const seconds = Number(row?.avg_seconds);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.max(1, Math.round((seconds / 60) * 10) / 10);
  }
  return Math.max(1, Number(fallback) || 5);
}

export async function getWaitingPosition(executor, queueId, tokenNumber) {
  const row = await one(
    executor,
    `SELECT COUNT(*) AS ahead FROM tokens
     WHERE queue_id = ? AND status = 'WAITING' AND token_number < ?`,
    [queueId, tokenNumber],
  );
  return Number(row.ahead) + 1;
}

export async function getQueueSnapshot(queueId, executor = pool) {
  const queue = await one(
    executor,
    `SELECT q.queue_id, DATE_FORMAT(q.queue_date, '%Y-%m-%d') AS queue_date, q.status,
            s.service_id, s.service_name, s.prefix, s.avg_service_minutes
     FROM queues q JOIN services s ON s.service_id = q.service_id
     WHERE q.queue_id = ?`,
    [queueId],
  );
  if (!queue) throw notFound('Queue not found.');

  const counts = await q(
    executor,
    `SELECT status, COUNT(*) AS count FROM tokens WHERE queue_id = ? GROUP BY status`,
    [queueId],
  );
  const stats = { WAITING: 0, CALLED: 0, COMPLETED: 0, CANCELLED: 0, SKIPPED: 0 };
  for (const row of counts) stats[row.status] = Number(row.count);

  const servingTokens = await q(
    executor,
    `SELECT t.token_id, t.token_label, t.last_called_at, c.counter_name
     FROM tokens t LEFT JOIN counters c ON c.counter_id = t.serving_counter_id
     WHERE t.queue_id = ? AND t.status = 'CALLED'
     ORDER BY t.last_called_at DESC, t.token_id ASC`,
    [queueId],
  );

  const averageHandling = await averageHandlingMinutes(
    executor,
    queueId,
    queue.avg_service_minutes,
  );

  return {
    queueId: Number(queue.queue_id),
    queueDate: queue.queue_date,
    status: queue.status,
    service: {
      id: Number(queue.service_id),
      name: queue.service_name,
      prefix: queue.prefix,
      avgServiceMinutes: Number(queue.avg_service_minutes),
    },
    stats,
    waitingCount: stats.WAITING,
    servingTokens: servingTokens.map((row) => ({
      id: Number(row.token_id),
      label: row.token_label,
      counterName: row.counter_name,
      calledAt: row.last_called_at,
    })),
    averageHandlingMinutes: averageHandling,
    estimatedNewTokenMinutes: Math.ceil(stats.WAITING * averageHandling),
  };
}

export async function enrichLiveToken(token, executor = pool) {
  if (!token) return null;
  const snapshot = await getQueueSnapshot(token.queueId, executor);
  let position = null;
  let estimatedWaitMinutes = null;

  if (token.status === 'WAITING') {
    position = await getWaitingPosition(executor, token.queueId, token.tokenNumber);
    estimatedWaitMinutes = Math.ceil(Math.max(0, position - 1) * snapshot.averageHandlingMinutes);
  } else if (token.status === 'CALLED') {
    position = 0;
    estimatedWaitMinutes = 0;
  }

  return {
    ...token,
    position,
    estimatedWaitMinutes,
    queueState: {
      status: snapshot.status,
      waitingCount: snapshot.waitingCount,
      completedToday: snapshot.stats.COMPLETED,
      servingTokens: snapshot.servingTokens,
      averageHandlingMinutes: snapshot.averageHandlingMinutes,
    },
  };
}

export async function getTokenRowById(executor, tokenId) {
  return one(executor, `${TOKEN_SELECT} WHERE t.token_id = ?`, [tokenId]);
}

export async function getTokenById(tokenId, executor = pool) {
  return serializeToken(await getTokenRowById(executor, tokenId));
}

export async function getQueueForRealtime(queueId, reason, executor = pool) {
  const snapshot = await getQueueSnapshot(queueId, executor);
  return {
    type: 'QUEUE_UPDATE',
    reason,
    queueId: snapshot.queueId,
    serviceId: snapshot.service.id,
    serviceName: snapshot.service.name,
    queueStatus: snapshot.status,
    waitingCount: snapshot.waitingCount,
    stats: snapshot.stats,
    servingTokens: snapshot.servingTokens,
  };
}

export async function broadcastQueue(queueId, reason, executor = pool) {
  try {
    const payload = await getQueueForRealtime(queueId, reason, executor);
    emitQueueUpdate(payload);
    try {
      const snapshot = await getPublicQueueDisplay(executor);
      emitPublicQueueUpdate({ type: 'QUEUE_UPDATE', reason, snapshot });
    } catch {
      // Public display delivery must never break queue operations.
    }
    return payload;
  } catch {
    return null;
  }
}

export async function createToken(customerId, serviceId) {
  let notificationRow;
  let tokenId;
  let queueId;

  const result = await withTransaction(async (connection) => {
    const service = await one(
      connection,
      `SELECT service_id, service_name, prefix, is_active FROM services WHERE service_id = ? FOR UPDATE`,
      [serviceId],
    );
    if (!service) throw notFound('Service not found.');
    if (!service.is_active) throw conflict('This service is currently unavailable.', 'SERVICE_INACTIVE');

    const queue = await ensureTodayQueue(connection, serviceId, { create: true, lock: true });
    if (queue.status !== 'OPEN') {
      throw conflict('This queue is not accepting new tokens right now.', 'QUEUE_NOT_OPEN');
    }

    const active = await one(
      connection,
      `SELECT token_id, token_label FROM tokens
       WHERE queue_id = ? AND customer_id = ? AND status IN ('WAITING', 'CALLED') LIMIT 1`,
      [queue.queue_id, customerId],
    );
    if (active) {
      throw conflict(
        `You already have active token ${active.token_label} for this service.`,
        'ACTIVE_TOKEN_EXISTS',
      );
    }

    const next = await one(
      connection,
      `SELECT COALESCE(MAX(token_number), 0) + 1 AS next_number FROM tokens WHERE queue_id = ?`,
      [queue.queue_id],
    );
    const tokenNumber = Number(next.next_number);
    const label = `${service.prefix}-${String(tokenNumber).padStart(3, '0')}`;

    const [insertResult] = await connection.query(
      `INSERT INTO tokens (queue_id, token_number, token_label, customer_id, status)
       VALUES (?, ?, ?, ?, 'WAITING')`,
      [queue.queue_id, tokenNumber, label, customerId],
    );

    tokenId = insertResult.insertId;
    queueId = queue.queue_id;

    await connection.query(
      `INSERT INTO token_history (token_id, from_status, to_status, action, performed_by, notes)
       VALUES (?, NULL, 'WAITING', 'GENERATED', ?, ?)`,
      [tokenId, customerId, `Token ${label} generated for ${service.service_name}.`],
    );

    notificationRow = await createNotification(connection, {
      userId: customerId,
      tokenId,
      title: 'Token generated',
      message: `Your token ${label} for ${service.service_name} is confirmed. Track your live position in the dashboard.`,
      type: 'TOKEN',
    });

    return { tokenId, queueId, service };
  });

  const token = await enrichLiveToken(await getTokenById(result.tokenId));
  await deliverNotification(notificationRow);
  await broadcastQueue(result.queueId, 'TOKEN_GENERATED');
  return { token, service: result.service };
}

export async function cancelCustomerToken(customerId, tokenId) {
  const allowed = await getBooleanSetting('allow_customer_cancel', true);
  if (!allowed) {
    throw forbidden('Customer cancellation is currently disabled by the administrator.');
  }

  let notificationRow;
  let queueId;

  const cancelled = await withTransaction(async (connection) => {
    const row = await getTokenRowById(connection, tokenId);
    if (!row) throw notFound('Token not found.');
    if (Number(row.customer_id) !== Number(customerId)) {
      throw forbidden('This token belongs to another customer.');
    }

    const [locked] = await connection.query(
      'SELECT token_id, status, token_label, queue_id FROM tokens WHERE token_id = ? FOR UPDATE',
      [tokenId],
    );
    const current = locked[0];
    if (!current) throw notFound('Token not found.');
    if (current.status !== 'WAITING') {
      throw conflict(
        `Token ${current.token_label} cannot be cancelled because it is ${current.status.toLowerCase()}.`,
        'INVALID_TRANSITION',
      );
    }

    await connection.query(
      `UPDATE tokens SET status = 'CANCELLED', cancelled_at = NOW() WHERE token_id = ?`,
      [tokenId],
    );
    await connection.query(
      `INSERT INTO token_history (token_id, from_status, to_status, action, performed_by, notes)
       VALUES (?, 'WAITING', 'CANCELLED', 'CANCELLED_BY_CUSTOMER', ?, ?)`,
      [tokenId, customerId, `Token ${current.token_label} cancelled by the customer.`],
    );

    notificationRow = await createNotification(connection, {
      userId: customerId,
      tokenId,
      title: 'Token cancelled',
      message: `Token ${current.token_label} has been cancelled. You can generate a new token whenever you need one.`,
      type: 'TOKEN',
    });

    queueId = current.queue_id;
    return current.token_label;
  });

  const token = await getTokenById(tokenId);
  await deliverNotification(notificationRow);
  await broadcastQueue(queueId, 'TOKEN_CANCELLED');
  return { token, label: cancelled };
}

export async function getCustomerToken(customerId, tokenId) {
  const row = await getTokenRowById(pool, tokenId);
  if (!row) throw notFound('Token not found.');
  if (Number(row.customer_id) !== Number(customerId)) throw forbidden('This token belongs to another customer.');
  return enrichLiveToken(serializeToken(row));
}

export async function listCustomerTokens(customerId, { status, page: _page, limit, offset }) {
  const filters = ['t.customer_id = ?'];
  const values = [customerId];
  if (status) {
    filters.push('t.status = ?');
    values.push(status);
  }

  const rows = await q(
    pool,
    `${TOKEN_SELECT} WHERE ${filters.join(' AND ')}
     ORDER BY t.created_at DESC, t.token_id DESC LIMIT ? OFFSET ?`,
    [...values, limit, offset],
  );
  const count = await one(
    pool,
    `SELECT COUNT(*) AS total FROM tokens t WHERE ${filters.join(' AND ')}`,
    values,
  );
  return { items: rows.map(serializeToken), total: Number(count.total) };
}

export async function getCustomerOverview(customerId) {
  const rows = await q(
    pool,
    `${TOKEN_SELECT}
     WHERE t.customer_id = ? AND t.status IN ('WAITING', 'CALLED')
     ORDER BY t.created_at ASC`,
    [customerId],
  );
  const activeTokens = [];
  for (const row of rows) {
    activeTokens.push(await enrichLiveToken(serializeToken(row)));
  }

  const recentRows = await q(
    pool,
    `${TOKEN_SELECT} WHERE t.customer_id = ? ORDER BY t.created_at DESC, t.token_id DESC LIMIT 5`,
    [customerId],
  );

  const unread = await one(
    pool,
    'SELECT COUNT(*) AS unread FROM notifications WHERE user_id = ? AND is_read = 0',
    [customerId],
  );
  const latestNotifications = await q(
    pool,
    `SELECT notification_id, token_id, title, message, type, is_read, sent_at, read_at
     FROM notifications WHERE user_id = ? ORDER BY sent_at DESC, notification_id DESC LIMIT 4`,
    [customerId],
  );
  const today = await one(
    pool,
    `SELECT COUNT(*) AS \`generated\`,
            SUM(t.status = 'COMPLETED') AS completed
     FROM tokens t JOIN queues q ON q.queue_id = t.queue_id
     WHERE t.customer_id = ? AND q.queue_date = CURDATE()`,
    [customerId],
  );

  return {
    activeTokens,
    recentTokens: recentRows.map(serializeToken),
    unreadCount: Number(unread.unread),
    notifications: latestNotifications.map((row) => ({
      id: Number(row.notification_id),
      tokenId: row.token_id ? Number(row.token_id) : null,
      title: row.title,
      message: row.message,
      type: row.type,
      isRead: Boolean(row.is_read),
      sentAt: row.sent_at,
      readAt: row.read_at,
    })),
    today: {
      generated: Number(today.generated || 0),
      completed: Number(today.completed || 0),
    },
  };
}

export async function getPublicServices() {
  const rows = await q(
    pool,
    `SELECT s.service_id, s.service_name, s.description, s.prefix, s.avg_service_minutes,
            q.queue_id, q.status AS queue_status,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'WAITING') AS waiting_count,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'CALLED') AS called_count,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'COMPLETED') AS completed_count,
            (SELECT t.token_label FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'CALLED'
               ORDER BY t.last_called_at DESC LIMIT 1) AS now_serving,
            (SELECT COUNT(*) FROM counters c WHERE c.service_id = s.service_id AND c.is_active = 1 AND c.is_available = 1) AS open_counters
     FROM services s
     LEFT JOIN queues q ON q.service_id = s.service_id AND q.queue_date = CURDATE()
     WHERE s.is_active = 1
     ORDER BY s.service_name`,
  );

  return rows.map((row) => {
    const waiting = Number(row.waiting_count || 0);
    const avg = Number(row.avg_service_minutes);
    return {
      id: Number(row.service_id),
      name: row.service_name,
      description: row.description,
      prefix: row.prefix,
      avgServiceMinutes: avg,
      queue: row.queue_id
        ? {
            id: Number(row.queue_id),
            status: row.queue_status,
            waitingCount: waiting,
            calledCount: Number(row.called_count || 0),
            completedToday: Number(row.completed_count || 0),
            nowServing: row.now_serving,
            estimatedWaitMinutes: Math.ceil(waiting * avg),
          }
        : {
            id: null,
            status: 'NOT_OPENED',
            waitingCount: 0,
            calledCount: 0,
            completedToday: 0,
            nowServing: null,
            estimatedWaitMinutes: 0,
          },
      openCounters: Number(row.open_counters || 0),
    };
  });
}

async function loadCounterForUser(connection, user, counterId, { lock = false, requireAvailable = false } = {}) {
  const [counterRows] = await connection.query(
    `SELECT c.counter_id, c.counter_name, c.service_id, c.is_available, c.is_active,
            s.service_name, s.prefix, s.avg_service_minutes
     FROM counters c JOIN services s ON s.service_id = c.service_id
     WHERE c.counter_id = ?${lock ? ' FOR UPDATE' : ''}`,
    [counterId],
  );
  const counter = counterRows[0];
  if (!counter) throw notFound('Counter not found.');
  if (!counter.is_active) throw conflict('This counter is inactive.', 'COUNTER_INACTIVE');

  if (user.role === 'STAFF') {
    const [assignment] = await connection.query(
      'SELECT 1 FROM counter_staff WHERE counter_id = ? AND staff_id = ? LIMIT 1',
      [counterId, user.user_id],
    );
    if (!assignment.length) throw forbidden('This counter is not assigned to you.');
  }

  if (requireAvailable && !counter.is_available) {
    throw conflict('Open this counter before calling the next token.', 'COUNTER_CLOSED');
  }
  return counter;
}

export async function getStaffQueue(user, counterId) {
  const counter = await loadCounterForUser(pool, user, counterId);
  const queue = await ensureTodayQueue(pool, counter.service_id, { create: false });
  const currentRow = await one(
    pool,
    `${TOKEN_SELECT} WHERE t.serving_counter_id = ? AND t.status = 'CALLED' ORDER BY t.last_called_at DESC LIMIT 1`,
    [counterId],
  );

  let waiting = [];
  let skipped = [];
  let recentCompleted = [];
  let stats = { WAITING: 0, CALLED: 0, COMPLETED: 0, CANCELLED: 0, SKIPPED: 0 };
  let averageHandling = Number(counter.avg_service_minutes);

  if (queue) {
    const rows = await q(
      pool,
      `${TOKEN_SELECT} WHERE t.queue_id = ? AND t.status = 'WAITING'
       ORDER BY t.token_number ASC LIMIT 100`,
      [queue.queue_id],
    );
    const snapshot = await getQueueSnapshot(queue.queue_id);
    averageHandling = snapshot.averageHandlingMinutes;
    stats = snapshot.stats;
    waiting = rows.map((row, index) => ({
      ...serializeToken(row),
      position: index + 1,
      estimatedWaitMinutes: Math.ceil(index * averageHandling),
    }));

    const skippedRows = await q(
      pool,
      `${TOKEN_SELECT} WHERE t.queue_id = ? AND t.status = 'SKIPPED' AND t.serving_counter_id = ?
       ORDER BY t.skipped_at DESC LIMIT 20`,
      [queue.queue_id, counterId],
    );
    skipped = skippedRows.map(serializeToken);

    const completedRows = await q(
      pool,
      `${TOKEN_SELECT} WHERE t.queue_id = ? AND t.status = 'COMPLETED' AND t.serving_counter_id = ?
       ORDER BY t.completed_at DESC LIMIT 10`,
      [queue.queue_id, counterId],
    );
    recentCompleted = completedRows.map(serializeToken);
  }

  return {
    counter: {
      id: Number(counter.counter_id),
      name: counter.counter_name,
      isAvailable: Boolean(counter.is_available),
      isActive: Boolean(counter.is_active),
      service: {
        id: Number(counter.service_id),
        name: counter.service_name,
        prefix: counter.prefix,
        avgServiceMinutes: Number(counter.avg_service_minutes),
      },
    },
    queue: queue
      ? {
          id: Number(queue.queue_id),
          date: queue.queue_date,
          status: queue.status,
        }
      : null,
    queueStatus: queue?.status ?? 'NOT_OPENED',
    currentToken: currentRow ? serializeToken(currentRow) : null,
    waiting,
    skipped,
    recentCompleted,
    stats,
    averageHandlingMinutes: averageHandling,
  };
}

export async function getStaffOverview(user) {
  const params = [];
  let assignmentJoin = '';
  let where = '';
  if (user.role === 'STAFF') {
    assignmentJoin = 'JOIN counter_staff cs ON cs.counter_id = c.counter_id AND cs.staff_id = ?';
    params.push(user.user_id);
  }

  const rows = await q(
    pool,
    `SELECT c.counter_id, c.counter_name, c.is_available, c.is_active,
            s.service_id, s.service_name, s.prefix, s.avg_service_minutes,
            q.queue_id, q.status AS queue_status,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'WAITING') AS waiting_count,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'COMPLETED') AS completed_count,
            (SELECT t.token_id FROM tokens t WHERE t.serving_counter_id = c.counter_id AND t.status = 'CALLED' LIMIT 1) AS current_token_id,
            (SELECT t.token_label FROM tokens t WHERE t.serving_counter_id = c.counter_id AND t.status = 'CALLED' LIMIT 1) AS current_token_label,
            (SELECT u.name FROM tokens t JOIN users u ON u.user_id = t.customer_id
               WHERE t.serving_counter_id = c.counter_id AND t.status = 'CALLED' LIMIT 1) AS current_customer_name
     FROM counters c
     JOIN services s ON s.service_id = c.service_id
     ${assignmentJoin}
     LEFT JOIN queues q ON q.service_id = c.service_id AND q.queue_date = CURDATE()
     ${where}
     ORDER BY c.counter_name`,
    params,
  );

  const counters = rows.map((row) => ({
    id: Number(row.counter_id),
    name: row.counter_name,
    isAvailable: Boolean(row.is_available),
    isActive: Boolean(row.is_active),
    service: {
      id: Number(row.service_id),
      name: row.service_name,
      prefix: row.prefix,
      avgServiceMinutes: Number(row.avg_service_minutes),
    },
    queue: row.queue_id
      ? { id: Number(row.queue_id), status: row.queue_status }
      : null,
    queueStatus: row.queue_status ?? 'NOT_OPENED',
    waitingCount: Number(row.waiting_count || 0),
    completedToday: Number(row.completed_count || 0),
    currentToken: row.current_token_id
      ? {
          id: Number(row.current_token_id),
          label: row.current_token_label,
          customerName: row.current_customer_name,
        }
      : null,
  }));

  return {
    counters,
    totals: {
      counters: counters.length,
      openCounters: counters.filter((counter) => counter.isAvailable && counter.isActive).length,
      waiting: counters.reduce((sum, counter) => sum + counter.waitingCount, 0),
      completedToday: counters.reduce((sum, counter) => sum + counter.completedToday, 0),
      activeCalls: counters.filter((counter) => counter.currentToken).length,
    },
  };
}

export async function callNextToken(user, counterId) {
  let notificationRow;
  let queueId;
  let tokenId;

  const result = await withTransaction(async (connection) => {
    const counter = await loadCounterForUser(connection, user, counterId, {
      lock: true,
      requireAvailable: true,
    });
    const queue = await ensureTodayQueue(connection, counter.service_id, { create: true, lock: true });
    if (queue.status !== 'OPEN') {
      throw conflict('This queue is paused or closed and cannot call new tokens.', 'QUEUE_NOT_OPEN');
    }

    const current = await one(
      connection,
      `SELECT token_id, token_label FROM tokens
       WHERE serving_counter_id = ? AND status = 'CALLED' LIMIT 1 FOR UPDATE`,
      [counterId],
    );
    if (current) {
      throw conflict(
        `Token ${current.token_label} is already active at this counter. Complete, skip or recall it first.`,
        'CURRENT_TOKEN_ACTIVE',
      );
    }

    const next = await one(
      connection,
      `SELECT token_id, token_label, customer_id, status
       FROM tokens WHERE queue_id = ? AND status = 'WAITING'
       ORDER BY token_number ASC LIMIT 1 FOR UPDATE`,
      [queue.queue_id],
    );
    if (!next) throw conflict('There are no waiting tokens in this queue.', 'NO_WAITING_TOKENS');

    await connection.query(
      `UPDATE tokens
       SET status = 'CALLED', called_at = COALESCE(called_at, NOW()), last_called_at = NOW(),
           called_by = ?, serving_counter_id = ?
       WHERE token_id = ?`,
      [user.user_id, counterId, next.token_id],
    );
    await connection.query(
      `INSERT INTO token_history (token_id, from_status, to_status, action, performed_by, notes)
       VALUES (?, 'WAITING', 'CALLED', 'CALLED', ?, ?)`,
      [next.token_id, user.user_id, `Called at ${counter.counter_name}.`],
    );

    notificationRow = await createNotification(connection, {
      userId: next.customer_id,
      tokenId: next.token_id,
      title: 'Your turn now',
      message: `Token ${next.token_label} is being called at ${counter.counter_name}. Please proceed to the counter.`,
      type: 'TOKEN',
    });

    queueId = queue.queue_id;
    tokenId = next.token_id;
    return { label: next.token_label, counterName: counter.counter_name };
  });

  const token = await getTokenById(tokenId);
  await deliverNotification(notificationRow);
  await broadcastQueue(queueId, 'TOKEN_CALLED');
  return { token, ...result };
}

async function lockedTokenForCounter(connection, user, tokenId, counterId, expectedStatus) {
  const counter = await loadCounterForUser(connection, user, counterId, { lock: true });
  const [locked] = await connection.query(
    'SELECT token_id FROM tokens WHERE token_id = ? FOR UPDATE',
    [tokenId],
  );
  if (!locked.length) throw notFound('Token not found.');
  const row = await getTokenRowById(connection, tokenId);
  if (!row) throw notFound('Token not found.');
  if (row.status !== expectedStatus) {
    throw conflict(
      `This action requires a ${expectedStatus.toLowerCase()} token; token ${row.token_label} is ${row.status.toLowerCase()}.`,
      'INVALID_TRANSITION',
    );
  }
  if (Number(row.serving_counter_id) !== Number(counterId)) {
    throw conflict('This token is not assigned to the selected counter.', 'WRONG_COUNTER');
  }
  return { counter, row };
}

export async function recallToken(user, tokenId, counterId) {
  let notificationRow;
  let queueId;

  const result = await withTransaction(async (connection) => {
    const { counter, row } = await lockedTokenForCounter(connection, user, tokenId, counterId, 'CALLED');
    await connection.query('UPDATE tokens SET last_called_at = NOW() WHERE token_id = ?', [tokenId]);
    await connection.query(
      `INSERT INTO token_history (token_id, from_status, to_status, action, performed_by, notes)
       VALUES (?, 'CALLED', 'CALLED', 'RECALLED', ?, ?)`,
      [tokenId, user.user_id, `Recalled at ${counter.counter_name}.`],
    );
    notificationRow = await createNotification(connection, {
      userId: row.customer_id,
      tokenId,
      title: 'Token recalled',
      message: `Reminder: token ${row.token_label} is still being called at ${counter.counter_name}.`,
      type: 'TOKEN',
    });
    queueId = row.queue_id;
    return row.token_label;
  });

  await deliverNotification(notificationRow);
  await broadcastQueue(queueId, 'TOKEN_RECALLED');
  return { token: await getTokenById(tokenId), label: result };
}

export async function skipToken(user, tokenId, counterId) {
  let notificationRow;
  let queueId;

  const result = await withTransaction(async (connection) => {
    const { counter, row } = await lockedTokenForCounter(connection, user, tokenId, counterId, 'CALLED');
    await connection.query(
      `UPDATE tokens SET status = 'SKIPPED', skipped_at = NOW() WHERE token_id = ?`,
      [tokenId],
    );
    await connection.query(
      `INSERT INTO token_history (token_id, from_status, to_status, action, performed_by, notes)
       VALUES (?, 'CALLED', 'SKIPPED', 'SKIPPED_NO_SHOW', ?, ?)`,
      [tokenId, user.user_id, `Customer not present at ${counter.counter_name}.`],
    );
    notificationRow = await createNotification(connection, {
      userId: row.customer_id,
      tokenId,
      title: 'Token marked as no-show',
      message: `Token ${row.token_label} was skipped because it was not presented at ${counter.counter_name}. Contact the counter if you are still present.`,
      type: 'TOKEN',
    });
    queueId = row.queue_id;
    return row.token_label;
  });

  await deliverNotification(notificationRow);
  await broadcastQueue(queueId, 'TOKEN_SKIPPED');
  return { token: await getTokenById(tokenId), label: result };
}

export async function completeToken(user, tokenId, counterId) {
  let notificationRow;
  let queueId;

  const result = await withTransaction(async (connection) => {
    const { counter, row } = await lockedTokenForCounter(connection, user, tokenId, counterId, 'CALLED');
    await connection.query(
      `UPDATE tokens SET status = 'COMPLETED', completed_at = NOW() WHERE token_id = ?`,
      [tokenId],
    );
    await connection.query(
      `INSERT INTO token_history (token_id, from_status, to_status, action, performed_by, notes)
       VALUES (?, 'CALLED', 'COMPLETED', 'COMPLETED', ?, ?)`,
      [tokenId, user.user_id, `Service completed at ${counter.counter_name}.`],
    );
    notificationRow = await createNotification(connection, {
      userId: row.customer_id,
      tokenId,
      title: 'Service completed',
      message: `Token ${row.token_label} has been completed at ${counter.counter_name}. Thank you for using QueueEase.`,
      type: 'TOKEN',
    });
    queueId = row.queue_id;
    return row.token_label;
  });

  await deliverNotification(notificationRow);
  await broadcastQueue(queueId, 'TOKEN_COMPLETED');
  return { token: await getTokenById(tokenId), label: result };
}

export async function callAgainToken(user, tokenId, counterId) {
  let notificationRow;
  let queueId;

  const result = await withTransaction(async (connection) => {
    const { counter, row } = await lockedTokenForCounter(connection, user, tokenId, counterId, 'SKIPPED');
    const active = await one(
      connection,
      `SELECT token_id, token_label FROM tokens
       WHERE serving_counter_id = ? AND status = 'CALLED' LIMIT 1 FOR UPDATE`,
      [counterId],
    );
    if (active) {
      throw conflict(
        `Token ${active.token_label} is already active at this counter. Complete or skip it first.`,
        'CURRENT_TOKEN_ACTIVE',
      );
    }

    await connection.query(
      `UPDATE tokens
       SET status = 'CALLED', called_at = NOW(), last_called_at = NOW(), skipped_at = NULL,
           called_by = ?, serving_counter_id = ?
       WHERE token_id = ?`,
      [user.user_id, counterId, tokenId],
    );
    await connection.query(
      `INSERT INTO token_history (token_id, from_status, to_status, action, performed_by, notes)
       VALUES (?, 'SKIPPED', 'CALLED', 'CALLED_AGAIN', ?, ?)`,
      [tokenId, user.user_id, `Skipped token recalled to ${counter.counter_name}.`],
    );
    notificationRow = await createNotification(connection, {
      userId: row.customer_id,
      tokenId,
      title: 'Token called again',
      message: `Token ${row.token_label} is being called again at ${counter.counter_name}. Please proceed to the counter.`,
      type: 'TOKEN',
    });
    queueId = row.queue_id;
    return row.token_label;
  });

  await deliverNotification(notificationRow);
  await broadcastQueue(queueId, 'TOKEN_CALLED_AGAIN');
  return { token: await getTokenById(tokenId), label: result };
}

export async function cancelTokenByAdmin(adminId, tokenId) {
  let notificationRow;
  let queueId;

  await withTransaction(async (connection) => {
    const [locked] = await connection.query(
      'SELECT token_id, status, token_label, queue_id, customer_id FROM tokens WHERE token_id = ? FOR UPDATE',
      [tokenId],
    );
    const token = locked[0];
    if (!token) throw notFound('Token not found.');
    if (token.status !== 'WAITING') {
      throw conflict(
        `Only waiting tokens can be cancelled. Token ${token.token_label} is ${token.status.toLowerCase()}.`,
        'INVALID_TRANSITION',
      );
    }
    await connection.query(
      `UPDATE tokens SET status = 'CANCELLED', cancelled_at = NOW() WHERE token_id = ?`,
      [tokenId],
    );
    await connection.query(
      `INSERT INTO token_history (token_id, from_status, to_status, action, performed_by, notes)
       VALUES (?, 'WAITING', 'CANCELLED', 'CANCELLED_BY_ADMIN', ?, ?)`,
      [tokenId, adminId, `Token ${token.token_label} cancelled by an administrator.`],
    );
    notificationRow = await createNotification(connection, {
      userId: token.customer_id,
      tokenId,
      title: 'Token cancelled',
      message: `Token ${token.token_label} was cancelled by an administrator.`,
      type: 'TOKEN',
    });
    queueId = token.queue_id;
  });

  await deliverNotification(notificationRow);
  await broadcastQueue(queueId, 'TOKEN_CANCELLED_BY_ADMIN');
  return getTokenById(tokenId);
}

export async function setCounterAvailability(user, counterId, isAvailable) {
  const counter = await withTransaction(async (connection) => {
    const row = await loadCounterForUser(connection, user, counterId, { lock: true });
    await connection.query('UPDATE counters SET is_available = ? WHERE counter_id = ?', [
      isAvailable ? 1 : 0,
      counterId,
    ]);
    return { ...row, is_available: isAvailable };
  });

  const queue = await ensureTodayQueue(pool, counter.service_id, { create: false });
  if (queue) await broadcastQueue(queue.queue_id, 'COUNTER_AVAILABILITY');

  return {
    id: Number(counter.counter_id),
    name: counter.counter_name,
    isAvailable: Boolean(counter.is_available),
  };
}

export async function setQueueStatus(serviceId, status, _adminId) {
  let notificationRows = [];

  const queue = await withTransaction(async (connection) => {
    const [serviceRows] = await connection.query(
      'SELECT service_id, service_name FROM services WHERE service_id = ? FOR UPDATE',
      [serviceId],
    );
    const service = serviceRows[0];
    if (!service) throw notFound('Service not found.');

    const queueRow = await ensureTodayQueue(connection, serviceId, { create: true, lock: true });
    await connection.query('UPDATE queues SET status = ? WHERE queue_id = ?', [
      status,
      queueRow.queue_id,
    ]);

    if (status !== 'OPEN') {
      const [activeRows] = await connection.query(
        `SELECT t.token_id, t.customer_id, t.token_label
         FROM tokens t WHERE t.queue_id = ? AND t.status IN ('WAITING', 'CALLED')`,
        [queueRow.queue_id],
      );
      for (const active of activeRows) {
        const row = await createNotification(connection, {
          userId: active.customer_id,
          tokenId: active.token_id,
          title: status === 'PAUSED' ? 'Queue paused' : 'Queue closed',
          message: `${service.service_name} is temporarily ${status === 'PAUSED' ? 'paused' : 'closed'}. Token ${active.token_label} remains valid; watch for updates.`,
          type: 'QUEUE',
        });
        notificationRows.push(row);
      }
    }

    return { ...queueRow, status, service_name: service.service_name, service_id: serviceId };
  });

  for (const row of notificationRows) await deliverNotification(row);
  await broadcastQueue(queue.queue_id, 'QUEUE_STATUS');
  return {
    queueId: Number(queue.queue_id),
    serviceId: Number(queue.service_id),
    serviceName: queue.service_name,
    date: queue.queue_date,
    status,
  };
}

export async function getTokenHistory(tokenId) {
  const rows = await q(
    pool,
    `SELECT h.history_id, h.from_status, h.to_status, h.action, h.notes, h.created_at,
            u.name AS performed_by_name
     FROM token_history h LEFT JOIN users u ON u.user_id = h.performed_by
     WHERE h.token_id = ? ORDER BY h.created_at ASC, h.history_id ASC`,
    [tokenId],
  );
  return rows.map((row) => ({
    id: Number(row.history_id),
    fromStatus: row.from_status,
    toStatus: row.to_status,
    action: row.action,
    notes: row.notes,
    performedBy: row.performed_by_name,
    createdAt: row.created_at,
  }));
}
