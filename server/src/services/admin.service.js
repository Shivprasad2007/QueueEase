import bcrypt from 'bcryptjs';
import { pool, withTransaction } from '../config/db.js';
import { env } from '../config/env.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { createNotification, deliverNotification } from './notification.service.js';
import { serializeToken, TOKEN_SELECT, getTokenHistory, broadcastQueue, ensureTodayQueue } from './queue.service.js';
import { parsePagination, paginationMeta } from '../utils/http.js';

async function q(executor, sql, params = []) {
  const [rows] = await executor.query(sql, params);
  return rows;
}

async function one(executor, sql, params = []) {
  const rows = await q(executor, sql, params);
  return rows[0] || null;
}

function splitCounters(value) {
  if (!value) return [];
  return String(value)
    .split('||')
    .map((entry) => {
      const [id, ...nameParts] = entry.split(':');
      return { id: Number(id), name: nameParts.join(':') };
    })
    .filter((counter) => Number.isFinite(counter.id));
}

export function serializeAdminUser(row) {
  return {
    id: Number(row.user_id),
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    tokenCount: Number(row.token_count || 0),
    activeTokenCount: Number(row.active_token_count || 0),
    counters: splitCounters(row.counter_list),
  };
}

const ADMIN_USER_SELECT = `
  SELECT u.user_id, u.name, u.email, u.phone, u.role, u.is_active, u.created_at, u.updated_at,
         COUNT(DISTINCT t.token_id) AS token_count,
         COUNT(DISTINCT CASE WHEN t.status IN ('WAITING', 'CALLED') THEN t.token_id END) AS active_token_count,
         GROUP_CONCAT(DISTINCT CONCAT(c.counter_id, ':', c.counter_name) ORDER BY c.counter_name SEPARATOR '||') AS counter_list
  FROM users u
  LEFT JOIN tokens t ON t.customer_id = u.user_id
  LEFT JOIN counter_staff cs ON cs.staff_id = u.user_id
  LEFT JOIN counters c ON c.counter_id = cs.counter_id
`;

export async function listUsers(filters) {
  const { page, limit, offset } = parsePagination(filters, { page: 1, limit: 20, maxLimit: 100 });
  const conditions = ['1 = 1'];
  const values = [];

  if (filters.role) {
    conditions.push('u.role = ?');
    values.push(filters.role);
  } else {
    conditions.push("u.role <> 'ADMIN'");
  }
  if (filters.active !== undefined) {
    conditions.push('u.is_active = ?');
    values.push(filters.active ? 1 : 0);
  }
  if (filters.search) {
    conditions.push('(u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)');
    const term = `%${filters.search}%`;
    values.push(term, term, term);
  }

  const where = conditions.join(' AND ');
  const rows = await q(
    pool,
    `${ADMIN_USER_SELECT} WHERE ${where}
     GROUP BY u.user_id
     ORDER BY u.created_at DESC, u.user_id DESC
     LIMIT ? OFFSET ?`,
    [...values, limit, offset],
  );
  const count = await one(
    pool,
    `SELECT COUNT(*) AS total FROM users u WHERE ${where}`,
    values,
  );
  const summary = await one(
    pool,
    `SELECT
       SUM(role = 'CUSTOMER') AS customers,
       SUM(role = 'STAFF') AS staff,
       SUM(role = 'CUSTOMER' AND is_active = 1) AS active_customers,
       SUM(role = 'STAFF' AND is_active = 1) AS active_staff
     FROM users`,
  );

  return {
    items: rows.map(serializeAdminUser),
    summary: {
      customers: Number(summary.customers || 0),
      staff: Number(summary.staff || 0),
      activeCustomers: Number(summary.active_customers || 0),
      activeStaff: Number(summary.active_staff || 0),
    },
    pagination: paginationMeta({ page, limit }, Number(count.total)),
  };
}

export async function getAdminUser(userId) {
  const row = await one(
    pool,
    `${ADMIN_USER_SELECT} WHERE u.user_id = ? GROUP BY u.user_id`,
    [userId],
  );
  if (!row) throw notFound('User not found.');
  return serializeAdminUser(row);
}

async function assertAssignableCounters(connection, counterIds) {
  if (!counterIds.length) return;
  const rows = await q(
    connection,
    `SELECT counter_id FROM counters WHERE counter_id IN (${counterIds.map(() => '?').join(',')})`,
    counterIds,
  );
  if (rows.length !== new Set(counterIds).size) {
    throw badRequest('One or more selected counters do not exist.');
  }
}

export async function createUser({ role, name, email, phone, password, counterIds = [] }) {
  if (role === 'ADMIN') throw forbidden('Administrator accounts cannot be created through this endpoint.');
  if (role === 'CUSTOMER' && counterIds.length) {
    throw badRequest('Counter assignments are only valid for staff accounts.');
  }

  const existing = await one(pool, 'SELECT user_id FROM users WHERE email = ?', [email]);
  if (existing) throw conflict('An account with this email address already exists.', 'EMAIL_IN_USE');

  const hash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
  let notification;
  let userId;

  await withTransaction(async (connection) => {
    const result = await q(
      connection,
      `INSERT INTO users (name, email, password_hash, phone, role, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`,
      [name, email, hash, phone, role],
    );
    userId = result.insertId;

    if (role === 'STAFF' && counterIds.length) {
      await assertAssignableCounters(connection, counterIds);
      for (const counterId of new Set(counterIds)) {
        await connection.query(
          'INSERT INTO counter_staff (counter_id, staff_id) VALUES (?, ?)',
          [counterId, userId],
        );
      }
    }

    notification = await createNotification(connection, {
      userId,
      title: role === 'STAFF' ? 'Staff account created' : 'Welcome to QueueEase',
      message:
        role === 'STAFF'
          ? 'Your staff account is ready. Assigned counters will appear in your workspace.'
          : 'Your account is ready. Browse services and generate a digital token whenever you need one.',
      type: 'SYSTEM',
    });
  });

  await deliverNotification(notification);
  return getAdminUser(userId);
}

export async function updateUser(adminId, userId, updates) {
  const target = await one(pool, 'SELECT user_id, role, is_active FROM users WHERE user_id = ?', [userId]);
  if (!target) throw notFound('User not found.');
  if (target.role === 'ADMIN') throw forbidden('Administrator accounts are managed through profile settings.');
  if (Number(userId) === Number(adminId) && updates.isActive === false) {
    throw badRequest('You cannot deactivate your own account.');
  }

  if (updates.email) {
    const existing = await one(
      pool,
      'SELECT user_id FROM users WHERE email = ? AND user_id <> ?',
      [updates.email, userId],
    );
    if (existing) throw conflict('Another account already uses this email address.', 'EMAIL_IN_USE');
  }
  if (updates.counterIds !== undefined && target.role !== 'STAFF') {
    throw badRequest('Only staff accounts can be assigned to counters.');
  }

  await withTransaction(async (connection) => {
    const fields = [];
    const values = [];
    for (const field of ['name', 'email', 'phone']) {
      if (updates[field] !== undefined) {
        fields.push(`${field} = ?`);
        values.push(updates[field]);
      }
    }
    if (updates.isActive !== undefined) {
      fields.push('is_active = ?');
      values.push(updates.isActive ? 1 : 0);
    }
    if (fields.length) {
      values.push(userId);
      await connection.query(`UPDATE users SET ${fields.join(', ')} WHERE user_id = ?`, values);
    }

    if (updates.counterIds !== undefined && target.role === 'STAFF') {
      await assertAssignableCounters(connection, updates.counterIds);
      await connection.query('DELETE FROM counter_staff WHERE staff_id = ?', [userId]);
      for (const counterId of new Set(updates.counterIds)) {
        await connection.query(
          'INSERT INTO counter_staff (counter_id, staff_id) VALUES (?, ?)',
          [counterId, userId],
        );
      }
    }
  });

  return getAdminUser(userId);
}

export async function deleteUser(adminId, userId) {
  const target = await one(pool, 'SELECT user_id, role FROM users WHERE user_id = ?', [userId]);
  if (!target) throw notFound('User not found.');
  if (target.role === 'ADMIN') throw forbidden('Administrator accounts cannot be deleted.');
  if (Number(target.user_id) === Number(adminId)) throw badRequest('You cannot delete your own account.');

  const tokens = await one(pool, 'SELECT COUNT(*) AS total FROM tokens WHERE customer_id = ?', [userId]);
  if (Number(tokens.total) > 0) {
    throw conflict(
      'This user has token history and cannot be deleted. Deactivate the account instead.',
      'USER_HAS_HISTORY',
    );
  }

  const served = await one(pool, 'SELECT COUNT(*) AS total FROM tokens WHERE called_by = ?', [userId]);
  if (Number(served.total) > 0) {
    throw conflict(
      'This staff member has served tokens and cannot be deleted. Deactivate the account instead.',
      'USER_HAS_HISTORY',
    );
  }

  await pool.query('DELETE FROM users WHERE user_id = ?', [userId]);
  return { id: Number(userId) };
}

function serializeService(row) {
  return {
    id: Number(row.service_id),
    name: row.service_name,
    description: row.description,
    prefix: row.prefix,
    avgServiceMinutes: Number(row.avg_service_minutes),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    queue: row.queue_id
      ? {
          id: Number(row.queue_id),
          status: row.queue_status,
          waitingCount: Number(row.waiting_count || 0),
          calledCount: Number(row.called_count || 0),
          completedToday: Number(row.completed_count || 0),
        }
      : null,
  };
}

export async function listServices() {
  const rows = await q(
    pool,
    `SELECT s.service_id, s.service_name, s.description, s.prefix, s.avg_service_minutes,
            s.is_active, s.created_at, q.queue_id, q.status AS queue_status,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'WAITING') AS waiting_count,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'CALLED') AS called_count,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'COMPLETED') AS completed_count
     FROM services s
     LEFT JOIN queues q ON q.service_id = s.service_id AND q.queue_date = CURDATE()
     ORDER BY s.service_name`,
  );
  return rows.map(serializeService);
}

export async function getService(serviceId) {
  const rows = await listServices();
  const service = rows.find((entry) => entry.id === Number(serviceId));
  if (!service) throw notFound('Service not found.');
  return service;
}

export async function createService(input) {
  try {
    const result = await q(
      pool,
      `INSERT INTO services (service_name, description, prefix, avg_service_minutes, is_active)
       VALUES (?, ?, ?, ?, ?)`,
      [input.serviceName, input.description, input.prefix, input.avgServiceMinutes, input.isActive ? 1 : 0],
    );
    return getService(result.insertId);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      throw conflict('A service with this name or prefix already exists.', 'SERVICE_EXISTS');
    }
    throw error;
  }
}

export async function updateService(serviceId, updates) {
  const existing = await one(pool, 'SELECT service_id FROM services WHERE service_id = ?', [serviceId]);
  if (!existing) throw notFound('Service not found.');

  const mapping = {
    serviceName: 'service_name',
    description: 'description',
    prefix: 'prefix',
    avgServiceMinutes: 'avg_service_minutes',
    isActive: 'is_active',
  };
  const fields = [];
  const values = [];
  for (const [key, column] of Object.entries(mapping)) {
    if (updates[key] !== undefined) {
      fields.push(`${column} = ?`);
      values.push(key === 'isActive' ? (updates[key] ? 1 : 0) : updates[key]);
    }
  }

  try {
    values.push(serviceId);
    await pool.query(`UPDATE services SET ${fields.join(', ')} WHERE service_id = ?`, values);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      throw conflict('Another service already uses this name or prefix.', 'SERVICE_EXISTS');
    }
    throw error;
  }
  return getService(serviceId);
}

export async function deleteService(serviceId) {
  const service = await one(pool, 'SELECT service_id FROM services WHERE service_id = ?', [serviceId]);
  if (!service) throw notFound('Service not found.');

  const counters = await one(pool, 'SELECT COUNT(*) AS total FROM counters WHERE service_id = ?', [serviceId]);
  const queues = await one(pool, 'SELECT COUNT(*) AS total FROM queues WHERE service_id = ?', [serviceId]);
  if (Number(counters.total) > 0 || Number(queues.total) > 0) {
    throw conflict(
      'This service has counters or queue history and cannot be deleted. Deactivate it instead.',
      'SERVICE_IN_USE',
    );
  }

  await pool.query('DELETE FROM services WHERE service_id = ?', [serviceId]);
  return { id: Number(serviceId) };
}

function serializeCounter(row, staff = []) {
  return {
    id: Number(row.counter_id),
    name: row.counter_name,
    isAvailable: Boolean(row.is_available),
    isActive: Boolean(row.is_active),
    service: {
      id: Number(row.service_id),
      name: row.service_name,
      prefix: row.prefix,
    },
    staff,
    queue: row.queue_id
      ? {
          id: Number(row.queue_id),
          status: row.queue_status,
          waitingCount: Number(row.waiting_count || 0),
          calledCount: Number(row.called_count || 0),
          completedToday: Number(row.completed_count || 0),
        }
      : null,
    currentToken: row.current_token_id
      ? { id: Number(row.current_token_id), label: row.current_token_label }
      : null,
  };
}

async function staffForCounters(counterIds) {
  if (!counterIds.length) return new Map();
  const rows = await q(
    pool,
    `SELECT cs.counter_id, u.user_id, u.name, u.email, u.is_active
     FROM counter_staff cs JOIN users u ON u.user_id = cs.staff_id
     WHERE cs.counter_id IN (${counterIds.map(() => '?').join(',')})
     ORDER BY u.name`,
    counterIds,
  );
  const map = new Map();
  for (const row of rows) {
    if (!map.has(Number(row.counter_id))) map.set(Number(row.counter_id), []);
    map.get(Number(row.counter_id)).push({
      id: Number(row.user_id),
      name: row.name,
      email: row.email,
      isActive: Boolean(row.is_active),
    });
  }
  return map;
}

export async function listCounters() {
  const rows = await q(
    pool,
    `SELECT c.counter_id, c.counter_name, c.is_available, c.is_active,
            s.service_id, s.service_name, s.prefix,
            q.queue_id, q.status AS queue_status,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'WAITING') AS waiting_count,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'CALLED') AS called_count,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'COMPLETED') AS completed_count,
            (SELECT t.token_id FROM tokens t WHERE t.serving_counter_id = c.counter_id AND t.status = 'CALLED' LIMIT 1) AS current_token_id,
            (SELECT t.token_label FROM tokens t WHERE t.serving_counter_id = c.counter_id AND t.status = 'CALLED' LIMIT 1) AS current_token_label
     FROM counters c
     JOIN services s ON s.service_id = c.service_id
     LEFT JOIN queues q ON q.service_id = c.service_id AND q.queue_date = CURDATE()
     ORDER BY c.counter_name`,
  );
  const staffMap = await staffForCounters(rows.map((row) => Number(row.counter_id)));
  return rows.map((row) => serializeCounter(row, staffMap.get(Number(row.counter_id)) || []));
}

export async function getCounter(counterId) {
  const counters = await listCounters();
  const counter = counters.find((entry) => entry.id === Number(counterId));
  if (!counter) throw notFound('Counter not found.');
  return counter;
}

export async function createCounter(input) {
  const service = await one(pool, 'SELECT service_id FROM services WHERE service_id = ?', [input.serviceId]);
  if (!service) throw notFound('Service not found.');

  try {
    const result = await q(
      pool,
      `INSERT INTO counters (counter_name, service_id, is_available, is_active)
       VALUES (?, ?, ?, ?)`,
      [input.counterName, input.serviceId, input.isAvailable ? 1 : 0, input.isActive ? 1 : 0],
    );
    return getCounter(result.insertId);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      throw conflict('A counter with this name already exists.', 'COUNTER_EXISTS');
    }
    throw error;
  }
}

export async function updateCounter(counterId, updates) {
  const current = await one(pool, 'SELECT counter_id, service_id FROM counters WHERE counter_id = ?', [counterId]);
  if (!current) throw notFound('Counter not found.');

  if (updates.serviceId && Number(updates.serviceId) !== Number(current.service_id)) {
    const active = await one(
      pool,
      `SELECT COUNT(*) AS total FROM tokens WHERE serving_counter_id = ? AND status = 'CALLED'`,
      [counterId],
    );
    if (Number(active.total) > 0) {
      throw conflict('Complete or skip the active token before changing this counter’s service.', 'COUNTER_BUSY');
    }
    const service = await one(pool, 'SELECT service_id FROM services WHERE service_id = ?', [updates.serviceId]);
    if (!service) throw notFound('Service not found.');
  }

  const mapping = {
    counterName: 'counter_name',
    serviceId: 'service_id',
    isAvailable: 'is_available',
    isActive: 'is_active',
  };
  const fields = [];
  const values = [];
  for (const [key, column] of Object.entries(mapping)) {
    if (updates[key] !== undefined) {
      fields.push(`${column} = ?`);
      values.push(
        key === 'isAvailable' || key === 'isActive' ? (updates[key] ? 1 : 0) : updates[key],
      );
    }
  }

  try {
    values.push(counterId);
    await pool.query(`UPDATE counters SET ${fields.join(', ')} WHERE counter_id = ?`, values);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      throw conflict('Another counter already uses this name.', 'COUNTER_EXISTS');
    }
    throw error;
  }
  const updated = await getCounter(counterId);
  if (updates.isAvailable !== undefined) {
    const queue = await ensureTodayQueue(pool, updated.service.id, { create: false });
    if (queue) await broadcastQueue(queue.queue_id, 'COUNTER_AVAILABILITY');
  }
  return updated;
}

export async function deleteCounter(counterId) {
  const counter = await one(pool, 'SELECT counter_id FROM counters WHERE counter_id = ?', [counterId]);
  if (!counter) throw notFound('Counter not found.');

  const referenced = await one(
    pool,
    'SELECT COUNT(*) AS total FROM tokens WHERE serving_counter_id = ?',
    [counterId],
  );
  if (Number(referenced.total) > 0) {
    throw conflict(
      'This counter is referenced by token history and cannot be deleted. Deactivate it instead.',
      'COUNTER_IN_USE',
    );
  }
  await pool.query('DELETE FROM counters WHERE counter_id = ?', [counterId]);
  return { id: Number(counterId) };
}

export async function setCounterStaff(counterId, staffIds) {
  const counter = await one(pool, 'SELECT counter_id FROM counters WHERE counter_id = ?', [counterId]);
  if (!counter) throw notFound('Counter not found.');

  const uniqueIds = [...new Set(staffIds)];
  if (uniqueIds.length) {
    const staff = await q(
      pool,
      `SELECT user_id FROM users
       WHERE user_id IN (${uniqueIds.map(() => '?').join(',')}) AND role = 'STAFF' AND is_active = 1`,
      uniqueIds,
    );
    if (staff.length !== uniqueIds.length) {
      throw badRequest('All selected users must be active staff accounts.');
    }
  }

  await withTransaction(async (connection) => {
    await connection.query('DELETE FROM counter_staff WHERE counter_id = ?', [counterId]);
    for (const staffId of uniqueIds) {
      await connection.query('INSERT INTO counter_staff (counter_id, staff_id) VALUES (?, ?)', [
        counterId,
        staffId,
      ]);
    }
  });
  return getCounter(counterId);
}

export async function listQueues() {
  const rows = await q(
    pool,
    `SELECT s.service_id, s.service_name, s.prefix, s.is_active, s.avg_service_minutes,
            q.queue_id, q.status AS queue_status,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'WAITING') AS waiting_count,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'CALLED') AS called_count,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'COMPLETED') AS completed_count,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'CANCELLED') AS cancelled_count,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'SKIPPED') AS skipped_count,
            (SELECT GROUP_CONCAT(t.token_label ORDER BY t.last_called_at SEPARATOR ', ')
               FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'CALLED') AS now_serving,
            (SELECT COUNT(*) FROM counters c WHERE c.service_id = s.service_id AND c.is_active = 1) AS total_counters
     FROM services s
     LEFT JOIN queues q ON q.service_id = s.service_id AND q.queue_date = CURDATE()
     ORDER BY s.service_name`,
  );

  return rows.map((row) => ({
    serviceId: Number(row.service_id),
    serviceName: row.service_name,
    prefix: row.prefix,
    serviceActive: Boolean(row.is_active),
    avgServiceMinutes: Number(row.avg_service_minutes),
    queueId: row.queue_id ? Number(row.queue_id) : null,
    status: row.queue_status ?? 'NOT_OPENED',
    waitingCount: Number(row.waiting_count || 0),
    calledCount: Number(row.called_count || 0),
    completedToday: Number(row.completed_count || 0),
    cancelledToday: Number(row.cancelled_count || 0),
    skippedToday: Number(row.skipped_count || 0),
    nowServing: row.now_serving || null,
    totalCounters: Number(row.total_counters || 0),
  }));
}

export async function listTokens(filters) {
  const { page, limit, offset } = parsePagination(filters, { page: 1, limit: 20, maxLimit: 100 });
  const conditions = ['1 = 1'];
  const values = [];

  if (filters.status) {
    conditions.push('t.status = ?');
    values.push(filters.status);
  }
  if (filters.serviceId) {
    conditions.push('s.service_id = ?');
    values.push(filters.serviceId);
  }
  if (filters.date) {
    conditions.push('q.queue_date = ?');
    values.push(filters.date);
  }
  if (filters.search) {
    conditions.push('(t.token_label LIKE ? OR u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)');
    const term = `%${filters.search}%`;
    values.push(term, term, term, term);
  }

  const where = conditions.join(' AND ');
  const rows = await q(
    pool,
    `${TOKEN_SELECT} WHERE ${where}
     ORDER BY t.created_at DESC, t.token_id DESC LIMIT ? OFFSET ?`,
    [...values, limit, offset],
  );
  const count = await one(
    pool,
    `SELECT COUNT(*) AS total FROM tokens t
     JOIN queues q ON q.queue_id = t.queue_id
     JOIN services s ON s.service_id = q.service_id
     JOIN users u ON u.user_id = t.customer_id
     WHERE ${where}`,
    values,
  );

  return {
    items: rows.map(serializeToken),
    pagination: paginationMeta({ page, limit }, Number(count.total)),
  };
}

export async function getTokenDetails(tokenId) {
  const rows = await q(pool, `${TOKEN_SELECT} WHERE t.token_id = ?`, [tokenId]);
  if (!rows.length) throw notFound('Token not found.');
  return { token: serializeToken(rows[0]), history: await getTokenHistory(tokenId) };
}
