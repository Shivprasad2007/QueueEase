import { describe, expect, it } from 'vitest';
import { isValidQrDataUrl } from './qrImage.js';

const VALID_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lK3J3wAAAABJRU5ErkJggg==';

describe('QR image data URL validation', () => {
  it('accepts a PNG data URL with a real PNG signature', () => {
    expect(isValidQrDataUrl(VALID_PNG)).toBe(true);
  });

  it('rejects missing, non-string, non-PNG, non-base64 and mismatched data', () => {
    expect(isValidQrDataUrl(null)).toBe(false);
    expect(isValidQrDataUrl(undefined)).toBe(false);
    expect(isValidQrDataUrl({})).toBe(false);
    expect(isValidQrDataUrl('')).toBe(false);
    expect(isValidQrDataUrl('javascript:alert(1)')).toBe(false);
    expect(isValidQrDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isValidQrDataUrl('data:image/png;base64,AAAA')).toBe(false);
    expect(isValidQrDataUrl('data:image/png;base64,iVBORw0KGgo***')).toBe(false);
    expect(isValidQrDataUrl('data:image/png;base64,iVBORw0KGgo')).toBe(false);
  });
});
