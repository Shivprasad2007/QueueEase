import { describe, expect, it, vi } from 'vitest';
import { api } from './helpers.js';
import { buildServerErrorLog, errorHandler } from '../src/middleware/errorHandler.js';
import { pool, withTransaction } from '../src/config/db.js';
import { conflict } from '../src/utils/errors.js';

describe('HTTP observability: correlation ids and safe 5xx logging', () => {
  it('returns an X-Request-Id on responses and honours a well-formed client id', async () => {
    const minted = await api.get('/api/health').expect(200);
    expect(minted.headers['x-request-id']).toBeTruthy();

    const honoured = await api.get('/api/health').set('X-Request-Id', 'soak-check-123').expect(200);
    expect(honoured.headers['x-request-id']).toBe('soak-check-123');

    const replaced = await api
      .get('/api/health')
      .set('X-Request-Id', 'bad id/with slashes and spaces that is far too long to be a correlation id 1234567890')
      .expect(200);
    expect(replaced.headers['x-request-id']).toBeTruthy();
    expect(replaced.headers['x-request-id']).not.toContain('bad id');
  });

  it('builds a safe structured log record without message, body or secrets', () => {
    const error = new Error('Access denied password=hunter2 for user');
    error.code = 'ER_CON_COUNT_ERROR';
    error.errno = 1040;
    error.sqlState = '08004';

    const record = buildServerErrorLog(error, { id: 'req-42', method: 'GET', path: '/api/admin/services' }, 500, 'INTERNAL_ERROR');
    expect(record).toMatchObject({
      level: 'error',
      event: 'http_5xx',
      requestId: 'req-42',
      method: 'GET',
      path: '/api/admin/services',
      status: 500,
      errorCode: 'ER_CON_COUNT_ERROR',
      errno: 1040,
      sqlState: '08004',
    });
    expect(typeof record.timestamp).toBe('string');

    const serialised = JSON.stringify(record);
    expect(serialised).not.toContain('hunter2');
    expect(serialised).not.toContain('Access denied');
    expect(serialised).not.toContain('cookie');
    expect(serialised).not.toContain('Authorization');
  });

  it('logs one structured line for a 500 and keeps the public response generic', () => {
    const error = new Error('boom with sensitive detail');
    error.code = 'ER_CON_COUNT_ERROR';
    error.errno = 1040;
    error.sqlState = '08004';

    const res = {
      statusCode: null,
      payload: null,
      status(code) { this.statusCode = code; return this; },
      json(payload) { this.payload = payload; return this; },
    };
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      errorHandler(error, { id: 'req-500', method: 'GET', path: '/api/admin/counters' }, res, () => {});
    } finally {
      const calls = spy.mock.calls;
      spy.mockRestore();
      expect(calls).toHaveLength(1);
      const record = JSON.parse(calls[0][0]);
      expect(record.requestId).toBe('req-500');
      expect(record.path).toBe('/api/admin/counters');
      expect(record.errorCode).toBe('ER_CON_COUNT_ERROR');
      expect(JSON.stringify(record)).not.toContain('sensitive detail');
    }

    expect(res.statusCode).toBe(500);
    expect(res.payload.error.code).toBe('INTERNAL_ERROR');
    expect(res.payload.error.message).not.toContain('sensitive detail');
  });
});

describe('Release hardening regressions: error mapping and transaction cleanup', () => {
  function fakeResponse() {
    return {
      statusCode: null,
      payload: null,
      status(code) { this.statusCode = code; return this; },
      json(payload) { this.payload = payload; return this; },
    };
  }

  it('preserves DATABASE_UNAVAILABLE code and message for mapped 503 database errors', () => {
    const error = new Error('connect ECONNREFUSED 127.0.0.1:3306');
    error.code = 'ECONNREFUSED';

    const res = fakeResponse();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      errorHandler(error, { id: 'req-503', method: 'GET', path: '/api/admin/services' }, res, () => {});
    } finally {
      const calls = spy.mock.calls;
      spy.mockRestore();
      expect(calls).toHaveLength(1);
      const record = JSON.parse(calls[0][0]);
      expect(record).toMatchObject({ requestId: 'req-503', status: 503, code: 'DATABASE_UNAVAILABLE', errorCode: 'ECONNREFUSED' });
    }

    expect(res.statusCode).toBe(503);
    expect(res.payload.error.code).toBe('DATABASE_UNAVAILABLE');
    expect(res.payload.error.message).toMatch(/unavailable/i);
  });

  it('withTransaction rethrows the original error even when rollback itself fails, and still releases', async () => {
    const original = conflict('You already have an active token for this service.', 'ACTIVE_TOKEN_EXISTS');
    const fakeConnection = {
      beginTransaction: vi.fn(async () => {}),
      commit: vi.fn(async () => {}),
      rollback: vi.fn(async () => { throw new Error('rollback failed: connection lost'); }),
      release: vi.fn(),
    };
    const spy = vi.spyOn(pool, 'getConnection').mockResolvedValue(fakeConnection);
    try {
      await expect(
        withTransaction(async () => {
          throw original;
        }),
      ).rejects.toBe(original);
    } finally {
      spy.mockRestore();
    }
    expect(fakeConnection.rollback).toHaveBeenCalledTimes(1);
    expect(fakeConnection.release).toHaveBeenCalledTimes(1);
  });
});
