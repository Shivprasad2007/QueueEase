import mysql from 'mysql2/promise';
import { env } from '../src/config/env.js';
import { runMigrations } from '../src/db/migrations.js';

const statusOnly = process.argv.includes('--status');
const dryRun = process.argv.includes('--dry-run');

function printStatus(status) {
  const rows = status.map((entry) => ({
    version: entry.version,
    state: entry.state,
    applied_at: entry.appliedAt ? new Date(entry.appliedAt).toISOString() : '',
    execution_ms: entry.executionMs ?? '',
  }));
  if (rows.length === 0) {
    console.log('No migration files found.');
    return;
  }
  console.table(rows);
}

async function main() {
  const connection = await mysql.createConnection({
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    multipleStatements: true,
    allowPublicKeyRetrieval: true,
  });

  try {
    const result = await runMigrations(connection, { dryRun: statusOnly || dryRun });
    printStatus(result.status);

    if (result.applied.length) {
      console.log(`Applied ${result.applied.length} migration(s).`);
    } else if (!statusOnly && !dryRun) {
      console.log('Database is up to date.');
    }
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error('Migration failed:', error.message);
  process.exitCode = 1;
});
