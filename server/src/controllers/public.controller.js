import { getPublicServices } from '../services/queue.service.js';
import { getPublicSettings } from '../services/setting.service.js';
import { pool } from '../config/db.js';

export async function health(_req, res) {
  try {
    await pool.query('SELECT 1');
    res.json({
      success: true,
      data: {
        status: 'ok',
        database: 'connected',
        timestamp: new Date().toISOString(),
      },
    });
  } catch {
    res.status(503).json({
      success: false,
      error: { code: 'DATABASE_UNAVAILABLE', message: 'Database connection is unavailable.' },
    });
  }
}

export async function services(_req, res) {
  const items = await getPublicServices();
  res.json({ success: true, data: { services: items } });
}

export async function config(_req, res) {
  const settings = await getPublicSettings();
  res.json({ success: true, data: { config: settings } });
}
