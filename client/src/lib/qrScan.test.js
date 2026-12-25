import { describe, expect, it } from 'vitest';
import {
  formatQueuePosition,
  isCompleteScanResult,
  resolveScanError,
} from './qrScan.js';

describe('QR scan error mapping', () => {
  it('maps known server codes to clear, safe messages', () => {
    expect(resolveScanError({ response: { data: { error: { code: 'INVALID_QR' } } } })).toMatchObject({
      code: 'INVALID_QR',
      title: 'Invalid QR code',
    });
    expect(resolveScanError({ response: { data: { error: { code: 'QR_EXPIRED' } } } })).toMatchObject({
      code: 'QR_EXPIRED',
      title: 'QR code expired',
    });
    expect(resolveScanError({ response: { data: { error: { code: 'DUPLICATE_SCAN' } } } })).toMatchObject({
      code: 'DUPLICATE_SCAN',
      title: 'Already scanned',
    });
    expect(resolveScanError({ response: { data: { error: { code: 'QR_RATE_LIMITED' } } } })).toMatchObject({
      code: 'QR_RATE_LIMITED',
      title: 'Too many attempts',
    });
  });

  it('uses safe server guidance for FORBIDDEN and preserves it only as a message', () => {
    const resolved = resolveScanError({
      response: {
        data: {
          error: {
            code: 'FORBIDDEN',
            message: 'This token is assigned to another counter.',
          },
        },
      },
    });
    expect(resolved).toEqual({
      code: 'FORBIDDEN',
      title: 'Not permitted',
      message: 'This token is assigned to another counter.',
    });
  });

  it('maps network, timeout and unknown server errors safely', () => {
    expect(resolveScanError(new Error('Network Error'))).toMatchObject({
      title: 'Connection problem',
      message: 'Cannot reach the server. Check your connection and try again.',
    });
    expect(resolveScanError({ code: 'ECONNABORTED' })).toMatchObject({
      title: 'Connection problem',
      message: 'The request timed out. Please try again.',
    });
    expect(
      resolveScanError({
        response: { status: 500, data: { error: { code: 'INTERNAL_ERROR', message: 'Server failed.' } } },
      }),
    ).toEqual({
      code: 'INTERNAL_ERROR',
      title: 'Could not verify token',
      message: 'Server failed.',
    });
  });
});

describe('QR scan result validation', () => {
  const valid = {
    token: { id: 1, label: 'GI-101', status: 'WAITING', position: 2 },
    scan: { result: 'SUCCESS', scannedAt: '2026-12-24T12:00:00.000Z' },
  };

  it('accepts a complete successful scan result', () => {
    expect(isCompleteScanResult(valid)).toBe(true);
  });

  it('rejects missing, malformed or non-success results', () => {
    expect(isCompleteScanResult(null)).toBe(false);
    expect(isCompleteScanResult({})).toBe(false);
    expect(isCompleteScanResult({ token: valid.token })).toBe(false);
    expect(isCompleteScanResult({ scan: valid.scan })).toBe(false);
    expect(isCompleteScanResult({ ...valid, token: { ...valid.token, label: '' } })).toBe(false);
    expect(isCompleteScanResult({ ...valid, token: { ...valid.token, status: 5 } })).toBe(false);
    expect(isCompleteScanResult({ ...valid, scan: { ...valid.scan, scannedAt: 'bad-date' } })).toBe(false);
    expect(isCompleteScanResult({ ...valid, scan: { ...valid.scan, result: 'FAILURE' } })).toBe(false);
  });
});

describe('QR queue position formatting', () => {
  it('formats waiting, called and unavailable positions safely', () => {
    expect(formatQueuePosition({ status: 'WAITING', position: 3 })).toBe('Position 3 in queue');
    expect(formatQueuePosition({ status: 'CALLED', position: 0 })).toBe('Now serving at counter');
    expect(formatQueuePosition({ status: 'WAITING', position: 0 })).toBe('Now serving at counter');
    expect(formatQueuePosition({ status: 'CALLED', position: null })).toBe('Now serving at counter');
    expect(formatQueuePosition({ status: 'WAITING', position: null })).toBe('Not available');
    expect(formatQueuePosition({ status: 'WAITING', position: -2 })).toBe('Not available');
    expect(formatQueuePosition(null)).toBe('Not available');
  });
});
