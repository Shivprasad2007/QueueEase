import { describe, expect, it } from 'vitest';
import { generateQrPayload, validateQrCode } from '../src/services/qrcode.service.js';

const NOW = 1_800_000_000;

function buildValid(overrides = {}, options = {}) {
  const payload = generateQrPayload(42, {
    nowSeconds: NOW,
    ttlSeconds: 300,
    ...options,
  });
  return { ...payload, ...overrides };
}

describe('QR payload generation defensive validation', () => {
  it('rejects zero, negative, fractional, non-finite and oversized TTL values', () => {
    for (const ttlSeconds of [0, -1, -300, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 86401]) {
      expect(() => generateQrPayload(42, { nowSeconds: NOW, ttlSeconds })).toThrow(TypeError);
    }
  });

  it('rejects invalid token ids and issue timestamps', () => {
    expect(() => generateQrPayload(0)).toThrow(TypeError);
    expect(() => generateQrPayload(-5)).toThrow(TypeError);
    expect(() => generateQrPayload(1.5)).toThrow(TypeError);
    expect(() => generateQrPayload(Number.MAX_SAFE_INTEGER + 1)).toThrow(TypeError);
    expect(() => generateQrPayload(42, { nowSeconds: 0, ttlSeconds: 60 })).toThrow(TypeError);
    expect(() => generateQrPayload(42, { nowSeconds: -1, ttlSeconds: 60 })).toThrow(TypeError);
    expect(() => generateQrPayload(42, { nowSeconds: 1.5, ttlSeconds: 60 })).toThrow(TypeError);
    expect(() =>
      generateQrPayload(42, { nowSeconds: Number.MAX_SAFE_INTEGER - 10, ttlSeconds: 30 }),
    ).toThrow(TypeError);
  });

  it('generates distinct bounded payloads with the expected canonical fields', () => {
    const first = generateQrPayload(42, { nowSeconds: NOW, ttlSeconds: 60 });
    const second = generateQrPayload(42, { nowSeconds: NOW, ttlSeconds: 60 });
    expect(first).toMatchObject({ v: 1, type: 'token', id: 42, iat: NOW, exp: NOW + 60 });
    expect(first.nonce).toMatch(/^[a-f0-9]{32}$/);
    expect(first.sig).toMatch(/^[a-f0-9]{64}$/);
    expect(second.nonce).not.toBe(first.nonce);
    expect(Object.keys(first).sort()).toEqual([
      'exp',
      'iat',
      'id',
      'nonce',
      'sig',
      'type',
      'v',
    ]);
  });
});

describe('QR payload validation edge cases', () => {
  it('accepts a valid payload and returns token, nonce and timestamps', () => {
    const payload = generateQrPayload(42, { nowSeconds: NOW, ttlSeconds: 60 });
    const result = validateQrCode(JSON.stringify(payload), { nowSeconds: NOW + 10 });
    expect(result).toMatchObject({ valid: true, tokenId: 42, nonce: payload.nonce });
    expect(result.issuedAt.toISOString()).toBe(new Date(NOW * 1000).toISOString());
    expect(result.expiresAt.toISOString()).toBe(new Date((NOW + 60) * 1000).toISOString());
  });

  it('rejects malformed, non-string, empty and oversized references', () => {
    expect(validateQrCode(null).code).toBe('INVALID_QR');
    expect(validateQrCode('').code).toBe('INVALID_QR');
    expect(validateQrCode('   ').code).toBe('INVALID_QR');
    expect(validateQrCode('not-json').code).toBe('INVALID_QR');
    expect(validateQrCode('x'.repeat(1025)).code).toBe('INVALID_QR');
    expect(validateQrCode('[]').code).toBe('INVALID_QR');
  });

  it('rejects unknown payload keys even when the signature is valid', () => {
    const payload = buildValid();
    const withExtra = JSON.stringify({ ...payload, extra: 'unauthenticated' });
    expect(validateQrCode(withExtra, { nowSeconds: NOW + 10 })).toMatchObject({
      valid: false,
      code: 'INVALID_QR',
    });
  });

  it('rejects invalid nonce, signature and TTL shapes', () => {
    const base = buildValid();
    const cases = [
      { nonce: 'short' },
      { nonce: 'G'.repeat(32) },
      { sig: 'short' },
      { sig: 'G'.repeat(64) },
      { exp: base.iat },
      { exp: base.iat - 1 },
      { exp: base.iat + 86401 },
      { id: 0 },
      { id: 1.5 },
      { v: 2 },
      { type: 'other' },
    ];
    for (const overrides of cases) {
      const result = validateQrCode(JSON.stringify({ ...base, ...overrides }), {
        nowSeconds: NOW + 10,
      });
      expect(result).toMatchObject({ valid: false, code: 'INVALID_QR' });
    }
  });

  it('rejects tampered payload fields and signatures', () => {
    const base = buildValid();
    const tamperedId = JSON.stringify({ ...base, id: 43 });
    expect(validateQrCode(tamperedId, { nowSeconds: NOW + 10 }).code).toBe('INVALID_QR');
    const tamperedSig = JSON.stringify({
      ...base,
      sig: `${base.sig.slice(0, -1)}${base.sig.endsWith('a') ? 'b' : 'a'}`,
    });
    expect(validateQrCode(tamperedSig, { nowSeconds: NOW + 10 }).code).toBe('INVALID_QR');
  });

  it('rejects future issue times beyond skew and treats exact expiry as expired', () => {
    const payload = generateQrPayload(42, { nowSeconds: NOW, ttlSeconds: 60 });
    const reference = JSON.stringify(payload);

    const tooFarFuture = validateQrCode(reference, { nowSeconds: NOW - 61 });
    expect(tooFarFuture).toMatchObject({ valid: false, code: 'INVALID_QR' });

    const withinSkew = validateQrCode(reference, { nowSeconds: NOW - 30 });
    expect(withinSkew.valid).toBe(true);

    const exactExpiry = validateQrCode(reference, { nowSeconds: NOW + 60 });
    expect(exactExpiry).toMatchObject({ valid: false, code: 'QR_EXPIRED' });

    const afterExpiry = validateQrCode(reference, { nowSeconds: NOW + 61 });
    expect(afterExpiry).toMatchObject({ valid: false, code: 'QR_EXPIRED' });
  });
});
