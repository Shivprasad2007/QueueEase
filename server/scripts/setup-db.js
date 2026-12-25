import fs from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { env, serverRoot } from '../src/config/env.js';
import { runMigrations } from '../src/db/migrations.js';

const reset = process.argv.includes('--reset');
const skipSeed = process.argv.includes('--no-seed');
const minimalSeed = process.argv.includes('--minimal');
const dbName = env.DB_NAME;
const adminUser = env.DB_ADMIN_USER || env.DB_USER;
const adminPassword = env.DB_ADMIN_PASSWORD ?? env.DB_PASSWORD;
const demoSeed = !skipSeed && !minimalSeed;
const allowDemoSeed = process.env.ALLOW_DEMO_SEED === 'true';

// Production safety: never drop/recreate the database and never apply the
// public demo seed unless an operator explicitly opts in for a disposable
// demo environment. Guard before opening any connection.
if (reset && env.isProduction) {
  console.error('Refusing to reset database: --reset is disabled when NODE_ENV=production.');
  process.exit(1);
}

if (demoSeed && env.isProduction && !allowDemoSeed) {
  console.error(
    'Refusing to seed demo users in production. Use --minimal or --no-seed, or set ALLOW_DEMO_SEED=true only for a disposable demo stack.',
  );
  process.exit(1);
}

// Defence in depth: a destructive reset under NODE_ENV=test must only ever
// target a dedicated test database. env.js falls back to server/.env when
// server/.env.test is missing, which would otherwise point a test run at
// the development database. Refuse before opening any connection.
if (reset && env.isTest && !/test/i.test(dbName)) {
  console.error(
    `Refusing to reset database "${dbName}": NODE_ENV=test requires a dedicated test database (name must contain "test").`,
  );
  process.exit(1);
}

async function main() {
  const connection = await mysql.createConnection({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: adminUser,
    password: adminPassword,
    multipleStatements: true,
    allowPublicKeyRetrieval: true,
  });

  try {
    if (reset) {
      await connection.query(`DROP DATABASE IF EXISTS \`${dbName}\``);
      console.log(`Dropped database ${dbName}.`);
    }

    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbName}\`
       CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );

    if (adminUser !== env.DB_USER) {
      const userLiteral = mysql.escape(env.DB_USER);
      const passLiteral = mysql.escape(env.DB_PASSWORD);
      await connection.query(`CREATE USER IF NOT EXISTS ${userLiteral}@'%' IDENTIFIED BY ${passLiteral}`);
      await connection.query(`ALTER USER ${userLiteral}@'%' IDENTIFIED BY ${passLiteral}`);
      await connection.query(`GRANT ALL PRIVILEGES ON \`${dbName}\`.* TO ${userLiteral}@'%'`);
      await connection.query('FLUSH PRIVILEGES');
      console.log(`Ensured database user ${env.DB_USER} can access ${dbName}.`);
    }

    await connection.changeUser({ database: dbName });

    const migrationResult = await runMigrations(connection);
    console.log(
      migrationResult.applied.length
        ? `Applied ${migrationResult.applied.length} pending migration(s).`
        : 'Database migrations are up to date.',
    );

    if (!skipSeed) {
      const seedFile = minimalSeed ? 'seed.minimal.sql' : 'seed.sql';
      const seed = await fs.readFile(path.join(serverRoot, 'db', seedFile), 'utf8');
      await connection.query(seed);
      console.log(`Applied db/${seedFile}.`);
    }

    const [tables] = await connection.query(
      `SELECT COUNT(*) AS count FROM information_schema.tables
       WHERE table_schema = ? AND table_type = 'BASE TABLE'`,
      [dbName],
    );
    console.log(`QueueEase database "${dbName}" is ready (${tables[0].count} tables).`);
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error('Database setup failed:', error.message);
  process.exitCode = 1;
});
