// QueueEase — E2E global setup
//
// Resets and seeds a DEDICATED TEST database only, before the Playwright
// suite runs. This file previously forced NODE_ENV=development, which made
// server/scripts/setup-db.js load server/.env and DROP the development
// database (`queueease`). That must never happen again:
//
//   * The target database name is resolved explicitly (see
//     resolveE2eTestDatabase) from either:
//       a) DB_NAME in the environment, but ONLY when NODE_ENV=test, or
//       b) DB_NAME in server/.env.test.
//     If neither is available the setup refuses to run (fail closed) — it
//     never falls back to the development database name.
//   * The resolved name must look like a test database (contains "test"
//     and is a plain identifier). Anything else aborts before any
//     database command is executed.
//   * The child setup process is forced to NODE_ENV=test with the resolved
//     DB_NAME, so dotenv fallback to server/.env cannot retarget the reset.
//   * server/scripts/setup-db.js independently refuses `--reset` under
//     NODE_ENV=test when DB_NAME does not contain "test" (defence in depth).
//
// The development database (server/.env) is never read for DB_NAME here and
// is never dropped, truncated or migrated by this setup.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)); // <repo>/e2e
export const repoRoot = path.resolve(here, '..');
export const envTestPath = path.join(repoRoot, 'server', '.env.test');

/** Minimal KEY=VALUE parser for .env-style files (no secret logging). */
export function parseEnvFile(content) {
  const values = {};
  for (const rawLine of String(content).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const withoutExport = line.startsWith('export ') ? line.slice('export '.length).trim() : line;
    const eq = withoutExport.indexOf('=');
    if (eq <= 0) continue;
    const key = withoutExport.slice(0, eq).trim();
    let value = withoutExport.slice(eq + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

/**
 * Validate that a database name is a safe, dedicated test database.
 * Throws (before any database command runs) otherwise.
 */
export function assertSafeTestDatabase(dbName, source = 'unknown source') {
  if (typeof dbName !== 'string' || !/^[A-Za-z0-9_]+$/.test(dbName)) {
    throw new Error(
      `Refusing E2E database reset: unsafe database name from ${source}. ` +
        'Expected a plain identifier for a dedicated test database.',
    );
  }
  if (!/test/i.test(dbName)) {
    throw new Error(
      `Refusing E2E database reset: database "${dbName}" (from ${source}) does not look like a dedicated test database. ` +
        'The name must contain "test". E2E setup never touches the development database.',
    );
  }
  return dbName;
}

/**
 * Resolve the dedicated test database for E2E. Fail closed: throws when no
 * explicitly configured test database is available.
 *
 * Precedence:
 *   1. process.env.DB_NAME — only honoured when process.env.NODE_ENV === 'test'
 *      (so a stray development DB_NAME in a shell is ignored, not obeyed).
 *   2. DB_NAME from server/.env.test.
 */
export function resolveE2eTestDatabase({
  processEnv = process.env,
  envTestFile = envTestPath,
  readFile = fs.readFileSync,
} = {}) {
  let fileValues;
  try {
    fileValues = parseEnvFile(readFile(envTestFile, 'utf8'));
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
    fileValues = {};
  }

  const explicitName = processEnv.NODE_ENV === 'test' ? processEnv.DB_NAME : undefined;
  if (explicitName) {
    assertSafeTestDatabase(explicitName, 'process.env DB_NAME with NODE_ENV=test');
    return { dbName: explicitName, source: 'process.env (NODE_ENV=test)', fileValues };
  }

  if (fileValues.DB_NAME) {
    assertSafeTestDatabase(fileValues.DB_NAME, 'server/.env.test DB_NAME');
    return { dbName: fileValues.DB_NAME, source: 'server/.env.test', fileValues };
  }

  throw new Error(
    'Refusing E2E database reset: no dedicated test database is configured. ' +
      'Set DB_NAME (containing "test") together with NODE_ENV=test, or define DB_NAME in server/.env.test. ' +
      'Refusing to guess — the development database is never a valid E2E target.',
  );
}

/**
 * Build the environment for the `setup-db --reset` child process.
 * NODE_ENV=test and the resolved DB_NAME always win over anything inherited,
 * so the child's dotenv loading cannot fall back to the development .env.
 * An explicit DB_PORT in the invoking shell is respected (some machines map
 * the test MariaDB port differently from server/.env.test).
 */
export function buildE2eSetupEnv({ processEnv = process.env, resolved }) {
  return {
    ...processEnv,
    ...resolved.fileValues,
    ...(processEnv.DB_PORT ? { DB_PORT: processEnv.DB_PORT } : {}),
    NODE_ENV: 'test',
    DB_NAME: resolved.dbName,
  };
}

export default async function globalSetup() {
  const resolved = resolveE2eTestDatabase();
  const childEnv = buildE2eSetupEnv({ resolved });

  console.log(
    `E2E global setup: resetting TEST database "${resolved.dbName}" (from ${resolved.source}) and seeding it.`,
  );
  try {
    execFileSync(process.execPath, [path.join(repoRoot, 'server', 'scripts', 'setup-db.js'), '--reset'], {
      cwd: repoRoot,
      env: childEnv,
      stdio: 'inherit',
      timeout: 120000,
    });
  } catch (error) {
    console.error('E2E global setup failed:', error.message);
    throw error;
  }
  console.log('E2E global setup: test database reset and seeded.');
}
