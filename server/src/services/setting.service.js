import { query, withTransaction } from '../config/db.js';
import { badRequest } from '../utils/errors.js';

const VALIDATORS = {
  system_name: (v) => v.trim().length >= 2 && v.trim().length <= 80,
  support_email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
  default_service_minutes: (v) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 240,
  allow_customer_cancel: (v) => v === 'true' || v === 'false',
  queue_refresh_seconds: (v) => /^\d+$/.test(v) && Number(v) >= 5 && Number(v) <= 300,
};

const PUBLIC_KEYS = ['system_name', 'support_email', 'queue_refresh_seconds', 'allow_customer_cancel'];

export async function getSettingsMap() {
  const rows = await query(
    'SELECT setting_key, setting_value, label, description, updated_at FROM system_settings ORDER BY setting_key',
  );
  return Object.fromEntries(rows.map((row) => [row.setting_key, row.setting_value]));
}

export async function listSettings() {
  const rows = await query(
    'SELECT setting_key, setting_value, label, description, updated_at FROM system_settings ORDER BY setting_key',
  );
  return rows.map((row) => ({
    key: row.setting_key,
    value: row.setting_value,
    label: row.label,
    description: row.description,
    updatedAt: row.updated_at,
  }));
}

export async function getPublicSettings() {
  const all = await getSettingsMap();
  return Object.fromEntries(PUBLIC_KEYS.map((key) => [key, all[key]]));
}

export async function updateSettings(values, userId) {
  const entries = Object.entries(values);
  if (!entries.length) throw badRequest('No settings were provided.');

  for (const [key, value] of entries) {
    const validator = VALIDATORS[key];
    if (!validator) throw badRequest(`Unknown setting "${key}".`);
    if (!validator(String(value))) throw badRequest(`Invalid value for setting "${key}".`);
  }

  await withTransaction(async (connection) => {
    for (const [key, value] of entries) {
      await connection.query(
        'UPDATE system_settings SET setting_value = ?, updated_by = ? WHERE setting_key = ?',
        [String(value), userId, key],
      );
    }
  });

  return listSettings();
}

export async function getBooleanSetting(key, fallback = false) {
  const map = await getSettingsMap();
  if (!(key in map)) return fallback;
  return map[key] === 'true';
}

export async function getNumberSetting(key, fallback) {
  const map = await getSettingsMap();
  const value = Number(map[key]);
  return Number.isFinite(value) ? value : fallback;
}
