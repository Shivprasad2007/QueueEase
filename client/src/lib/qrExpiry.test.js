import { describe, expect, it } from 'vitest';
import { extractQrReference, isQrExpired, parseServerExpiresAt } from './qrExpiry.js';

describe('QR expiry metadata', () => {
  it('parses a valid server ISO expiry timestamp', () => {
    const iso = '2026-12-24T12:00:00.000Z';
    const result = parseServerExpiresAt(iso);
    expect(result).toEqual({ ok: true, expiresAtMs: Date.parse(iso) });
  });

  it('rejects missing, non-string and malformed expiry values', () => {
    expect(parseServerExpiresAt(undefined)).toEqual({ ok: false, reason: 'missing' });
    expect(parseServerExpiresAt('')).toEqual({ ok: false, reason: 'missing' });
    expect(parseServerExpiresAt('   ')).toEqual({ ok: false, reason: 'missing' });
    expect(parseServerExpiresAt(123456)).toEqual({ ok: false, reason: 'missing' });
    expect(parseServerExpiresAt('not-a-date')).toEqual({ ok: false, reason: 'malformed' });
    expect(parseServerExpiresAt('1970-01-01T00:00:00.000Z')).toEqual({
      ok: false,
      reason: 'malformed',
    });
  });

  it('treats past or invalid expiry values as expired', () => {
    const now = Date.parse('2026-12-24T12:00:00.000Z');
    expect(isQrExpired(now - 1000, now)).toBe(true);
    expect(isQrExpired(now, now)).toBe(true);
    expect(isQrExpired(now + 1000, now)).toBe(false);
    expect(isQrExpired(Number.NaN, now)).toBe(true);
  });

  it('prefers the server-provided opaque reference and falls back to payload', () => {
    expect(extractQrReference({ reference: ' {"v":1} ' })).toBe('{"v":1}');
    expect(extractQrReference({ payload: { v: 1, id: 2 } })).toBe('{"v":1,"id":2}');
    expect(extractQrReference({})).toBe('');
  });
});
