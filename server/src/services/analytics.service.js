import { pool } from '../config/db.js';
import { getFeedbackSummary } from './feedback.service.js';

async function q(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

async function one(sql, params = []) {
  const rows = await q(sql, params);
  return rows[0] || null;
}

function localDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function lastDateKeys(days) {
  const keys = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - offset);
    keys.push(localDateKey(date));
  }
  return keys;
}

function decimal(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number * 10) / 10 : 0;
}

function percent(part, total) {
  if (!total) return 0;
  return Math.round((Number(part) / Number(total)) * 1000) / 10;
}

export async function getTodaySummary() {
  const tokenSummary = await one(
    `SELECT
       COUNT(*) AS \`generated\`,
       COALESCE(SUM(t.status = 'WAITING'), 0) AS waiting,
       COALESCE(SUM(t.status = 'CALLED'), 0) AS called,
       COALESCE(SUM(t.status = 'COMPLETED'), 0) AS completed,
       COALESCE(SUM(t.status = 'CANCELLED'), 0) AS cancelled,
       COALESCE(SUM(t.status = 'SKIPPED'), 0) AS skipped,
       AVG(CASE WHEN t.called_at IS NOT NULL THEN TIMESTAMPDIFF(SECOND, t.created_at, t.called_at) END) / 60 AS avg_wait_minutes,
       AVG(CASE WHEN t.completed_at IS NOT NULL AND t.called_at IS NOT NULL
                THEN TIMESTAMPDIFF(SECOND, t.called_at, t.completed_at) END) / 60 AS avg_service_minutes
     FROM tokens t
     JOIN queues q ON q.queue_id = t.queue_id
     WHERE q.queue_date = CURDATE()`,
  );

  const people = await one(
    `SELECT
       (SELECT COUNT(*) FROM users WHERE role = 'CUSTOMER') AS customers,
       (SELECT COUNT(*) FROM users WHERE role = 'STAFF' AND is_active = 1) AS staff,
       (SELECT COUNT(*) FROM services WHERE is_active = 1) AS services,
       (SELECT COUNT(*) FROM counters WHERE is_active = 1) AS counters,
       (SELECT COUNT(*) FROM counters WHERE is_active = 1 AND is_available = 1) AS open_counters,
       (SELECT COUNT(*) FROM queues WHERE queue_date = CURDATE() AND status = 'OPEN') AS open_queues
     `,
  );

  return {
    generated: Number(tokenSummary.generated || 0),
    waiting: Number(tokenSummary.waiting || 0),
    called: Number(tokenSummary.called || 0),
    completed: Number(tokenSummary.completed || 0),
    cancelled: Number(tokenSummary.cancelled || 0),
    skipped: Number(tokenSummary.skipped || 0),
    avgWaitMinutes: decimal(tokenSummary.avg_wait_minutes),
    avgServiceMinutes: decimal(tokenSummary.avg_service_minutes),
    customers: Number(people.customers || 0),
    staff: Number(people.staff || 0),
    services: Number(people.services || 0),
    counters: Number(people.counters || 0),
    openCounters: Number(people.open_counters || 0),
    openQueues: Number(people.open_queues || 0),
  };
}

async function periodMetrics(label, dateCondition) {
  const row = await one(
    `SELECT
       COUNT(*) AS \`generated\`,
       COALESCE(SUM(t.status = 'WAITING'), 0) AS waiting,
       COALESCE(SUM(t.status = 'CALLED'), 0) AS called,
       COALESCE(SUM(t.status = 'COMPLETED'), 0) AS completed,
       COALESCE(SUM(t.status = 'CANCELLED'), 0) AS cancelled,
       COALESCE(SUM(t.status = 'SKIPPED'), 0) AS skipped,
       COUNT(DISTINCT t.customer_id) AS unique_visitors,
       AVG(CASE WHEN t.called_at IS NOT NULL THEN TIMESTAMPDIFF(SECOND, t.created_at, t.called_at) END) / 60 AS avg_wait_minutes,
       AVG(CASE WHEN t.completed_at IS NOT NULL AND t.called_at IS NOT NULL
                THEN TIMESTAMPDIFF(SECOND, t.called_at, t.completed_at) END) / 60 AS avg_service_minutes
     FROM tokens t
     JOIN queues q ON q.queue_id = t.queue_id
     WHERE ${dateCondition}`,
  );
  const generated = Number(row.generated || 0);
  const completed = Number(row.completed || 0);
  const cancelled = Number(row.cancelled || 0);
  return {
    label,
    generated,
    waiting: Number(row.waiting || 0),
    called: Number(row.called || 0),
    completed,
    cancelled,
    skipped: Number(row.skipped || 0),
    uniqueVisitors: Number(row.unique_visitors || 0),
    avgWaitMinutes: decimal(row.avg_wait_minutes),
    avgServiceMinutes: decimal(row.avg_service_minutes),
    completionRate: percent(completed, generated),
    cancellationRate: percent(cancelled, generated),
  };
}

export async function getAnalytics(range = 7) {
  const days = Number(range);
  const summary = await getTodaySummary();
  const dayKeys = lastDateKeys(days);
  const fromDate = dayKeys[0];
  const toDate = dayKeys[days - 1];

  const seriesRows = await q(
    `SELECT DATE_FORMAT(q.queue_date, '%Y-%m-%d') AS day,
            COUNT(*) AS \`generated\`,
            COALESCE(SUM(t.status = 'COMPLETED'), 0) AS completed,
            COALESCE(SUM(t.status = 'CANCELLED'), 0) AS cancelled,
            COALESCE(SUM(t.status = 'SKIPPED'), 0) AS skipped,
            COALESCE(SUM(t.status = 'WAITING'), 0) AS waiting,
            COALESCE(SUM(t.status = 'CALLED'), 0) AS called,
            COUNT(DISTINCT t.customer_id) AS visitors,
            AVG(CASE WHEN t.called_at IS NOT NULL THEN TIMESTAMPDIFF(SECOND, t.created_at, t.called_at) END) / 60 AS avg_wait_minutes
     FROM tokens t
     JOIN queues q ON q.queue_id = t.queue_id
     WHERE q.queue_date BETWEEN DATE_SUB(CURDATE(), INTERVAL ? DAY) AND CURDATE()
     GROUP BY q.queue_date
     ORDER BY q.queue_date`,
    [days - 1],
  );
  const seriesMap = new Map(seriesRows.map((row) => [row.day, row]));
  const series = dayKeys.map((day) => {
    const row = seriesMap.get(day);
    return {
      date: day,
      label: new Date(`${day}T12:00:00`).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
      }),
      generated: Number(row?.generated || 0),
      completed: Number(row?.completed || 0),
      cancelled: Number(row?.cancelled || 0),
      skipped: Number(row?.skipped || 0),
      waiting: Number(row?.waiting || 0),
      called: Number(row?.called || 0),
      visitors: Number(row?.visitors || 0),
      avgWaitMinutes: decimal(row?.avg_wait_minutes),
    };
  });

  const rangeRow = await one(
    `SELECT
       COUNT(*) AS \`generated\`,
       COALESCE(SUM(t.status = 'COMPLETED'), 0) AS completed,
       COALESCE(SUM(t.status = 'CANCELLED'), 0) AS cancelled,
       COALESCE(SUM(t.status = 'SKIPPED'), 0) AS skipped,
       COALESCE(SUM(t.status = 'WAITING'), 0) AS waiting,
       COALESCE(SUM(t.status = 'CALLED'), 0) AS called,
       COUNT(DISTINCT t.customer_id) AS unique_customers,
       AVG(CASE WHEN t.called_at IS NOT NULL THEN TIMESTAMPDIFF(SECOND, t.created_at, t.called_at) END) / 60 AS avg_wait_minutes,
       AVG(CASE WHEN t.completed_at IS NOT NULL AND t.called_at IS NOT NULL
                THEN TIMESTAMPDIFF(SECOND, t.called_at, t.completed_at) END) / 60 AS avg_service_minutes
     FROM tokens t
     JOIN queues q ON q.queue_id = t.queue_id
     WHERE q.queue_date BETWEEN DATE_SUB(CURDATE(), INTERVAL ? DAY) AND CURDATE()`,
    [days - 1],
  );
  const generatedRange = Number(rangeRow.generated || 0);
  const completedRange = Number(rangeRow.completed || 0);
  const cancelledRange = Number(rangeRow.cancelled || 0);
  const skippedRange = Number(rangeRow.skipped || 0);
  const totalDailyVisitors = series.reduce((sum, entry) => sum + entry.visitors, 0);
  const rangeSummary = {
    generated: generatedRange,
    completed: completedRange,
    cancelled: cancelledRange,
    skipped: skippedRange,
    waiting: Number(rangeRow.waiting || 0),
    called: Number(rangeRow.called || 0),
    uniqueCustomers: Number(rangeRow.unique_customers || 0),
    dailyAverageVisitors: decimal(totalDailyVisitors / days),
    avgWaitMinutes: decimal(rangeRow.avg_wait_minutes),
    avgServiceMinutes: decimal(rangeRow.avg_service_minutes),
    completionRate: percent(completedRange, generatedRange),
    cancellationRate: percent(cancelledRange, generatedRange),
    noShowRate: percent(skippedRange, generatedRange),
  };

  const serviceRows = await q(
    `SELECT s.service_id, s.service_name, s.prefix,
            COUNT(t.token_id) AS total,
            COALESCE(SUM(t.status = 'WAITING'), 0) AS waiting,
            COALESCE(SUM(t.status = 'CALLED'), 0) AS called,
            COALESCE(SUM(t.status = 'COMPLETED'), 0) AS completed,
            COALESCE(SUM(t.status = 'CANCELLED'), 0) AS cancelled,
            COALESCE(SUM(t.status = 'SKIPPED'), 0) AS skipped,
            COUNT(DISTINCT t.customer_id) AS unique_customers,
            AVG(CASE WHEN t.called_at IS NOT NULL THEN TIMESTAMPDIFF(SECOND, t.created_at, t.called_at) END) / 60 AS avg_wait_minutes,
            AVG(CASE WHEN t.completed_at IS NOT NULL AND t.called_at IS NOT NULL
                     THEN TIMESTAMPDIFF(SECOND, t.called_at, t.completed_at) END) / 60 AS avg_service_minutes
     FROM tokens t
     JOIN queues q ON q.queue_id = t.queue_id
     JOIN services s ON s.service_id = q.service_id
     WHERE q.queue_date BETWEEN DATE_SUB(CURDATE(), INTERVAL ? DAY) AND CURDATE()
     GROUP BY s.service_id
     ORDER BY total DESC`,
    [days - 1],
  );

  const serviceBreakdown = serviceRows.map((row) => {
    const total = Number(row.total);
    const completed = Number(row.completed);
    return {
      serviceId: Number(row.service_id),
      service: row.service_name,
      prefix: row.prefix,
      total,
      waiting: Number(row.waiting),
      called: Number(row.called),
      completed,
      cancelled: Number(row.cancelled),
      skipped: Number(row.skipped),
      uniqueCustomers: Number(row.unique_customers || 0),
      avgWaitMinutes: decimal(row.avg_wait_minutes),
      avgServiceMinutes: decimal(row.avg_service_minutes),
      completionRate: percent(completed, total),
    };
  });

  const statusRows = await q(
    `SELECT t.status, COUNT(*) AS count
     FROM tokens t JOIN queues q ON q.queue_id = t.queue_id
     WHERE q.queue_date BETWEEN DATE_SUB(CURDATE(), INTERVAL ? DAY) AND CURDATE()
     GROUP BY t.status`,
    [days - 1],
  );
  const statusMap = Object.fromEntries(statusRows.map((row) => [row.status, Number(row.count)]));
  const statusDistribution = ['WAITING', 'CALLED', 'COMPLETED', 'CANCELLED', 'SKIPPED'].map(
    (status) => ({ status, count: statusMap[status] || 0 }),
  );

  const hourRows = await q(
    `SELECT HOUR(t.created_at) AS hour, COUNT(*) AS count
     FROM tokens t JOIN queues q ON q.queue_id = t.queue_id
     WHERE q.queue_date BETWEEN DATE_SUB(CURDATE(), INTERVAL ? DAY) AND CURDATE()
     GROUP BY HOUR(t.created_at)`,
    [days - 1],
  );
  const hourMap = new Map(hourRows.map((row) => [Number(row.hour), Number(row.count)]));
  const peakHours = Array.from({ length: 24 }, (_, hour) => ({
    hour: `${String(hour).padStart(2, '0')}:00`,
    count: hourMap.get(hour) || 0,
  }));
  const busiest = peakHours.reduce(
    (best, entry) => (entry.count > best.count ? entry : best),
    { hour: null, count: 0 },
  );

  const staffRows = await q(
    `SELECT u.user_id, u.name, u.email, u.is_active,
            COUNT(q.queue_id) AS called_tokens,
            COALESCE(SUM(q.queue_id IS NOT NULL AND t.status = 'COMPLETED'), 0) AS completed,
            COALESCE(SUM(q.queue_id IS NOT NULL AND t.status = 'CANCELLED'), 0) AS cancelled,
            COALESCE(SUM(q.queue_id IS NOT NULL AND t.status = 'SKIPPED'), 0) AS skipped,
            AVG(CASE WHEN q.queue_id IS NOT NULL AND t.completed_at IS NOT NULL AND t.called_at IS NOT NULL
                     THEN TIMESTAMPDIFF(SECOND, t.called_at, t.completed_at) END) / 60 AS avg_service_minutes
     FROM users u
     LEFT JOIN tokens t ON t.called_by = u.user_id
     LEFT JOIN queues q ON q.queue_id = t.queue_id
       AND q.queue_date BETWEEN DATE_SUB(CURDATE(), INTERVAL ? DAY) AND CURDATE()
     WHERE u.role = 'STAFF'
     GROUP BY u.user_id
     ORDER BY completed DESC, u.name`,
    [days - 1],
  );
  const staffPerformance = staffRows.map((row) => {
    const calledTokens = Number(row.called_tokens || 0);
    const completed = Number(row.completed || 0);
    return {
      staffId: Number(row.user_id),
      name: row.name,
      email: row.email,
      isActive: Boolean(row.is_active),
      tokensCalled: calledTokens,
      completed,
      cancelled: Number(row.cancelled || 0),
      skipped: Number(row.skipped || 0),
      avgServiceMinutes: decimal(row.avg_service_minutes),
      completionRate: percent(completed, calledTokens),
    };
  });

  const periodStats = {
    daily: await periodMetrics('Today', 'q.queue_date = CURDATE()'),
    weekly: await periodMetrics(
      'This week',
      'q.queue_date BETWEEN DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY) AND CURDATE()',
    ),
    monthly: await periodMetrics(
      'This month',
      "q.queue_date BETWEEN DATE_FORMAT(CURDATE(), '%Y-%m-01') AND CURDATE()",
    ),
  };

  const feedback =
    typeof getFeedbackSummary === 'function'
      ? await getFeedbackSummary({ from: fromDate, to: toDate })
      : { total: 0, averageRating: 0, distribution: [] };

  return {
    range: days,
    generatedAt: new Date().toISOString(),
    summary,
    rangeSummary,
    periodStats,
    series,
    serviceBreakdown,
    statusDistribution,
    peakHours,
    busiestHour: busiest.count > 0 ? busiest.hour : null,
    staffPerformance,
    feedback,
  };
}
