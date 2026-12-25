// Release hardening regressions for the Playwright E2E harness safety fixes.
//
// The previous e2e/global-setup.js forced NODE_ENV=development and ran
// `setup-db --reset`, which dropped the DEVELOPMENT database. These tests
// pin the replacement behaviour:
//   * the E2E target database is resolved explicitly and fail-closed,
//   * unsafe/dev database names are refused before any DB command runs,
//   * the child setup environment always forces NODE_ENV=test + the
//     resolved test DB_NAME (dotenv cannot fall back to server/.env),
//   * setup-db.js itself refuses `--reset` under NODE_ENV=test when the
//     DB_NAME does not contain "test" (verified by spawning it with an
//     unsafe name — it must exit before opening any connection).

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  assertSafeTestDatabase,
  buildE2eSetupEnv,
  parseEnvFile,
  resolveE2eTestDatabase,
} from '../../e2e/global-setup.js';

const here = path.dirname(fileURLToPath(import.meta.url)); // server/test
const serverRoot = path.resolve(here, '..');
const setupDbPath = path.join(serverRoot, 'scripts', 'setup-db.js');

function envFileStub(content) {
  return () => content;
}

function enoentStub() {
  const error = new Error('ENOENT: no such file');
  error.code = 'ENOENT';
  throw error;
}

describe('E2E harness safety: .env parsing', () => {
  it('parses KEY=VALUE lines, comments, export prefix and quotes', () => {
    const values = parseEnvFile(
      ['# comment', '', 'DB_NAME=queueease_test', 'export DB_PORT=3306', 'DB_PASSWORD="quoted value"', "OTHER='single'"].join('\n'),
    );
    expect(values).toEqual({
      DB_NAME: 'queueease_test',
      DB_PORT: '3306',
      DB_PASSWORD: 'quoted value',
      OTHER: 'single',
    });
  });
});

describe('E2E harness safety: test database validation', () => {
  it('accepts a dedicated test database name', () => {
    expect(assertSafeTestDatabase('queueease_test', 'test')).toBe('queueease_test');
  });

  it.each(['queueease', 'production', 'app_db', '', 'queueease_test; DROP DATABASE queueease'])(
    'refuses unsafe database name %j',
    (name) => {
      expect(() => assertSafeTestDatabase(name, 'test')).toThrow(/Refusing E2E database reset/);
    },
  );
});

describe('E2E harness safety: resolution is explicit and fail-closed', () => {
  it('resolves DB_NAME from server/.env.test', () => {
    const resolved = resolveE2eTestDatabase({
      processEnv: {},
      readFile: envFileStub('DB_NAME=queueease_test\n'),
    });
    expect(resolved.dbName).toBe('queueease_test');
    expect(resolved.source).toBe('server/.env.test');
  });

  it('honours an explicit DB_NAME only when NODE_ENV=test', () => {
    const resolved = resolveE2eTestDatabase({
      processEnv: { NODE_ENV: 'test', DB_NAME: 'queueease_test_explicit' },
      readFile: enoentStub,
    });
    expect(resolved.dbName).toBe('queueease_test_explicit');
    expect(resolved.source).toBe('process.env (NODE_ENV=test)');
  });

  it('ignores a development DB_NAME inherited from the shell', () => {
    const resolved = resolveE2eTestDatabase({
      processEnv: { NODE_ENV: 'development', DB_NAME: 'queueease' },
      readFile: envFileStub('DB_NAME=queueease_test\n'),
    });
    expect(resolved.dbName).toBe('queueease_test');
  });

  it('refuses when only a development database is configured', () => {
    expect(() =>
      resolveE2eTestDatabase({
        processEnv: {},
        readFile: envFileStub('DB_NAME=queueease\n'),
      }),
    ).toThrow(/does not look like a dedicated test database/);
  });

  it('fails closed when no test database is configured anywhere', () => {
    expect(() =>
      resolveE2eTestDatabase({ processEnv: {}, readFile: enoentStub }),
    ).toThrow(/no dedicated test database is configured/);
  });
});

describe('E2E harness safety: child setup environment', () => {
  it('forces NODE_ENV=test and the resolved test DB_NAME over inherited dev values', () => {
    const resolved = resolveE2eTestDatabase({
      processEnv: {},
      readFile: envFileStub('DB_NAME=queueease_test\nDB_PORT=3307\n'),
    });
    const childEnv = buildE2eSetupEnv({
      processEnv: { NODE_ENV: 'development', DB_NAME: 'queueease', DB_PORT: '3306' },
      resolved,
    });
    expect(childEnv.NODE_ENV).toBe('test');
    expect(childEnv.DB_NAME).toBe('queueease_test');
    // An explicit shell DB_PORT wins over server/.env.test (local machine quirk).
    expect(childEnv.DB_PORT).toBe('3306');
  });
});

describe('E2E harness safety: setup-db reset guard', () => {
  it('refuses --reset under NODE_ENV=test with a non-test database name, before connecting', () => {
    let failure = null;
    try {
      execFileSync(process.execPath, [setupDbPath, '--reset'], {
        cwd: serverRoot,
        encoding: 'utf8',
        env: { ...process.env, NODE_ENV: 'test', DB_NAME: 'queueease' },
      });
    } catch (error) {
      failure = error;
    }
    expect(failure, 'setup-db must fail for an unsafe test reset target').toBeTruthy();
    expect(failure.status).toBe(1);
    expect(`${failure.stdout ?? ''}${failure.stderr ?? ''}`).toMatch(
      /Refusing to reset database "queueease": NODE_ENV=test requires a dedicated test database/,
    );
  });
});

describe('production setup-db safety', () => {
  function runSetupDb(args, envOverrides = {}) {
    try {
      execFileSync(process.execPath, [setupDbPath, ...args], {
        cwd: serverRoot,
        encoding: 'utf8',
        env: {
          ...process.env,
          NODE_ENV: 'production',
          DB_NAME: 'queueease_test',
          DB_PORT: '1',
          ALLOW_DEMO_SEED: 'false',
          ...envOverrides,
        },
      });
      return null;
    } catch (error) {
      return error;
    }
  }

  it('refuses --reset under NODE_ENV=production before connecting', () => {
    const failure = runSetupDb(['--reset']);
    expect(failure, 'setup-db must refuse --reset in production').toBeTruthy();
    expect(failure.status).toBe(1);
    expect(`${failure.stdout ?? ''}${failure.stderr ?? ''}`).toMatch(
      /Refusing to reset database: --reset is disabled when NODE_ENV=production/,
    );
  });

  it('refuses the default demo seed under NODE_ENV=production before connecting', () => {
    const failure = runSetupDb([]);
    expect(failure, 'setup-db must refuse demo seeding in production by default').toBeTruthy();
    expect(failure.status).toBe(1);
    expect(`${failure.stdout ?? ''}${failure.stderr ?? ''}`).toMatch(
      /Refusing to seed demo users in production/,
    );
  });
});
