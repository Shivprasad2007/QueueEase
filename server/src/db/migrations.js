import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { serverRoot } from '../config/env.js';

const LOCK_NAME = 'queueease_schema_migrations';
const MIGRATION_FILE = /^(\d{4})_[a-z0-9_]+\.sql$/;
export const defaultMigrationsDir = path.join(serverRoot, 'db', 'migrations');

export async function ensureMigrationTable(connection) {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(191) NOT NULL,
      checksum CHAR(64) NOT NULL,
      applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      execution_ms INT UNSIGNED NOT NULL DEFAULT 0,
      PRIMARY KEY (version)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function readMigrationFiles(directory) {
  let entries;
  try {
    entries = await fs.readdir(directory);
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(`Migration directory not found: ${directory}`, { cause: error });
    }
    throw error;
  }

  return entries
    .filter((file) => MIGRATION_FILE.test(file))
    .sort((left, right) => left.localeCompare(right));
}

function checksumOf(sql) {
  return crypto.createHash('sha256').update(sql).digest('hex');
}

export async function getMigrationStatus(connection, options = {}) {
  const directory = options.directory || defaultMigrationsDir;
  await ensureMigrationTable(connection);

  const files = await readMigrationFiles(directory);
  const [rows] = await connection.query(
    'SELECT version, checksum, applied_at, execution_ms FROM schema_migrations ORDER BY version',
  );
  const applied = new Map(rows.map((row) => [row.version, row]));
  const status = [];

  for (const file of files) {
    const version = file.replace(/\.sql$/, '');
    const sql = await fs.readFile(path.join(directory, file), 'utf8');
    const checksum = checksumOf(sql);
    const record = applied.get(version);

    let state = 'pending';
    if (record) state = record.checksum === checksum ? 'applied' : 'drift';

    status.push({
      version,
      file,
      checksum,
      state,
      appliedAt: record?.applied_at || null,
      executionMs: record?.execution_ms ?? null,
    });
  }

  for (const [version, record] of applied) {
    if (!files.includes(`${version}.sql`)) {
      status.push({
        version,
        file: null,
        checksum: record.checksum,
        state: 'missing-file',
        appliedAt: record.applied_at,
        executionMs: record.execution_ms,
      });
    }
  }

  return status;
}

/**
 * Applies pending SQL migrations in filename order.
 *
 * MySQL DDL performs implicit commits, so migrations cannot be rolled back as
 * one transaction. Keep each migration idempotent where possible, back up before
 * destructive changes, and never edit a migration that has already been applied.
 */
export async function runMigrations(connection, options = {}) {
  const logger = options.logger || console;
  const directory = options.directory || defaultMigrationsDir;
  const dryRun = Boolean(options.dryRun);

  const initialStatus = await getMigrationStatus(connection, { directory });
  const drifted = initialStatus.filter((entry) => entry.state === 'drift');
  if (drifted.length) {
    const versions = drifted.map((entry) => entry.version).join(', ');
    throw new Error(`Migration checksum mismatch for: ${versions}. Restore the original file or add a new migration.`);
  }

  if (dryRun) {
    return { status: initialStatus, applied: [] };
  }

  if (!initialStatus.some((entry) => entry.state === 'pending')) {
    return { status: initialStatus, applied: [] };
  }

  const [lockRows] = await connection.query('SELECT GET_LOCK(?, 30) AS acquired', [LOCK_NAME]);
  if (lockRows[0]?.acquired !== 1) {
    throw new Error('Could not acquire the database migration lock. Another migration may be running.');
  }

  try {
    // Re-read after taking the lock so two processes cannot apply the same file.
    const lockedStatus = await getMigrationStatus(connection, { directory });
    const pending = lockedStatus.filter((entry) => entry.state === 'pending');
    const applied = [];

    for (const entry of pending) {
      const sql = await fs.readFile(path.join(directory, entry.file), 'utf8');
      const startedAt = Date.now();
      await connection.query(sql);
      const executionMs = Date.now() - startedAt;
      await connection.query(
        'INSERT INTO schema_migrations (version, checksum, execution_ms) VALUES (?, ?, ?)',
        [entry.version, entry.checksum, executionMs],
      );
      applied.push({ ...entry, executionMs });
      logger.log(`Applied migration ${entry.version} in ${executionMs} ms.`);
    }

    return { status: await getMigrationStatus(connection, { directory }), applied };
  } finally {
    await connection.query('SELECT RELEASE_LOCK(?)', [LOCK_NAME]);
  }
}
