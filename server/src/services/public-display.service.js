import { pool } from '../config/db.js';

const NEXT_TOKEN_LIMIT = 8;

/**
 * Public queue snapshot for waiting-area displays.
 *
 * Deliberately minimal and anonymous: service names, token labels, counter
 * names, queue states and counts only. Never include customer identity,
 * contact details, token IDs or internal audit data.
 */
export async function getPublicQueueDisplay(executor = pool) {
  const [services] = await executor.query(
    `SELECT s.service_id, s.service_name, s.prefix, s.avg_service_minutes,
            q.queue_id, q.status AS queue_status,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'WAITING') AS waiting_count,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'CALLED') AS called_count,
            (SELECT COUNT(*) FROM tokens t WHERE t.queue_id = q.queue_id AND t.status = 'COMPLETED') AS completed_count
     FROM services s
     LEFT JOIN queues q ON q.service_id = s.service_id AND q.queue_date = CURDATE()
     WHERE s.is_active = 1
     ORDER BY s.service_name`,
  );

  const [servingRows] = await executor.query(
    `SELECT q.service_id, t.token_label, t.last_called_at, c.counter_name
     FROM tokens t
     JOIN queues q ON q.queue_id = t.queue_id
     JOIN services s ON s.service_id = q.service_id AND s.is_active = 1
     LEFT JOIN counters c ON c.counter_id = t.serving_counter_id
     WHERE q.queue_date = CURDATE() AND t.status = 'CALLED'
     ORDER BY t.last_called_at DESC, t.token_id ASC`,
  );

  const [waitingRows] = await executor.query(
    `SELECT q.service_id, t.token_label
     FROM tokens t
     JOIN queues q ON q.queue_id = t.queue_id
     JOIN services s ON s.service_id = q.service_id AND s.is_active = 1
     WHERE q.queue_date = CURDATE() AND t.status = 'WAITING'
     ORDER BY q.service_id ASC, t.token_number ASC
     LIMIT 500`,
  );

  const [counterRows] = await executor.query(
    `SELECT c.service_id, c.counter_name, c.is_available,
            (SELECT t.token_label FROM tokens t
              WHERE t.serving_counter_id = c.counter_id AND t.status = 'CALLED'
              ORDER BY t.last_called_at DESC LIMIT 1) AS current_token_label
     FROM counters c
     JOIN services s ON s.service_id = c.service_id AND s.is_active = 1
     WHERE c.is_active = 1
     ORDER BY c.counter_name`,
  );

  const servingByService = new Map();
  for (const row of servingRows) {
    const key = Number(row.service_id);
    if (!servingByService.has(key)) servingByService.set(key, []);
    servingByService.get(key).push({
      label: row.token_label,
      counterName: row.counter_name || 'Counter',
      calledAt: row.last_called_at,
    });
  }

  const waitingByService = new Map();
  for (const row of waitingRows) {
    const key = Number(row.service_id);
    if (!waitingByService.has(key)) waitingByService.set(key, []);
    const list = waitingByService.get(key);
    if (list.length < NEXT_TOKEN_LIMIT) {
      list.push({ label: row.token_label, position: list.length + 1 });
    }
  }

  const countersByService = new Map();
  for (const row of counterRows) {
    const key = Number(row.service_id);
    if (!countersByService.has(key)) countersByService.set(key, []);
    countersByService.get(key).push({
      name: row.counter_name,
      isAvailable: Boolean(row.is_available),
      currentToken: row.current_token_label || null,
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    services: services.map((row) => {
      const id = Number(row.service_id);
      return {
        id,
        name: row.service_name,
        prefix: row.prefix,
        avgServiceMinutes: Number(row.avg_service_minutes),
        queueStatus: row.queue_status || 'NOT_OPENED',
        waitingCount: Number(row.waiting_count || 0),
        calledCount: Number(row.called_count || 0),
        completedToday: Number(row.completed_count || 0),
        nowServing: servingByService.get(id) || [],
        nextTokens: waitingByService.get(id) || [],
        counters: countersByService.get(id) || [],
      };
    }),
  };
}
