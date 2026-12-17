import mysql from 'mysql2/promise';
import { env } from './env.js';

export const pool = mysql.createPool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  database: env.DB_NAME,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  timezone: 'local',
  allowPublicKeyRetrieval: true,
  dateStrings: false,
  decimalNumbers: true,
  namedPlaceholders: false,
});

// Make CURDATE()/NOW() follow the configured business time zone instead of the
// MySQL host's local time. This keeps "today's queue" deterministic across hosts.
pool.on('connection', (connection) => {
  connection.query('SET time_zone = ?', [env.BUSINESS_TIMEZONE_OFFSET], (error) => {
    if (error) {
      console.error(`Could not set MySQL session time zone: ${error.message}`);
    }
  });
});

export async function query(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

export async function withTransaction(work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    // Preserve the original error: if rollback itself fails (e.g. the
    // connection was lost), the rollback error must not mask the business
    // error that caused the transaction to abort — otherwise a mapped
    // 4xx/409 surfaces as an opaque 500. The connection is still released
    // (and discarded by mysql2 if it is dead) in the finally block.
    try {
      await connection.rollback();
    } catch {
      // Intentionally ignored: the original error below is authoritative.
    }
    throw error;
  } finally {
    connection.release();
  }
}

export async function closePool() {
  await pool.end();
}
