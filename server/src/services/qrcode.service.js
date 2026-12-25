import QRCode from 'qrcode';
import crypto from 'node:crypto';
import { env } from '../config/env.js';

const QR_VERSION = 1;
const QR_TYPE = 'token';
const MAX_REFERENCE_LENGTH = 1024;
const MAX_CLOCK_SKEW_SECONDS = 60;
const MAX_TTL_SECONDS = 86400;
const NONCE_PATTERN = /^[a-f0-9]{32}$/;
const SIGNATURE_PATTERN = /^[a-f0-9]{64}$/;
const PAYLOAD_KEYS = Object.freeze(['exp', 'iat', 'id', 'nonce', 'sig', 'type', 'v']);

function failure(code, error) {
  return { valid: false, code, error };
}

function canonicalValue(data) {
  return JSON.stringify([
    data.v,
    data.type,
    data.id,
    data.iat,
    data.exp,
    data.nonce,
  ]);
}

function signPayload(data) {
  return crypto
    .createHmac('sha256', env.QR_SECRET)
    .update(canonicalValue(data))
    .digest('hex');
}

function signaturesMatch(actual, expected) {
  const actualBuffer = Buffer.from(actual, 'utf8');
  const expectedBuffer = Buffer.from(expected, 'utf8');
  return (
    actualBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(actualBuffer, expectedBuffer)
  );
}

export function generateQrPayload(tokenId, { nowSeconds, ttlSeconds } = {}) {
  const id = Number(tokenId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new TypeError('A positive integer token id is required.');
  }

  const iat = nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = ttlSeconds ?? env.QR_TOKEN_TTL_SECONDS;
  if (
    !Number.isSafeInteger(iat) ||
    iat <= 0 ||
    !Number.isSafeInteger(ttl) ||
    ttl <= 0 ||
    ttl > MAX_TTL_SECONDS ||
    !Number.isSafeInteger(iat + ttl)
  ) {
    throw new TypeError('Invalid QR timestamp configuration.');
  }

  const unsigned = {
    v: QR_VERSION,
    type: QR_TYPE,
    id,
    iat,
    exp: iat + ttl,
    nonce: crypto.randomBytes(16).toString('hex'),
  };

  return { ...unsigned, sig: signPayload(unsigned) };
}

export async function generateQrCode(data) {
  const payload = typeof data === 'string' ? data : JSON.stringify(data);
  return QRCode.toDataURL(payload, {
    width: 256,
    margin: 1,
    errorCorrectionLevel: 'M',
  });
}

export function validateQrCode(reference, { nowSeconds } = {}) {
  if (typeof reference !== 'string') {
    return failure('INVALID_QR', 'QR reference must be a string.');
  }
  if (!reference.trim()) {
    return failure('INVALID_QR', 'QR reference is required.');
  }
  if (reference.length > MAX_REFERENCE_LENGTH) {
    return failure('INVALID_QR', 'QR reference is too long.');
  }

  let data;
  try {
    data = JSON.parse(reference);
  } catch {
    return failure('INVALID_QR', 'Invalid QR code format.');
  }

  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    data.v !== QR_VERSION ||
    data.type !== QR_TYPE ||
    !Number.isSafeInteger(data.id) ||
    data.id <= 0 ||
    !Number.isSafeInteger(data.iat) ||
    data.iat <= 0 ||
    !Number.isSafeInteger(data.exp) ||
    data.exp <= data.iat ||
    data.exp - data.iat > MAX_TTL_SECONDS ||
    typeof data.nonce !== 'string' ||
    !NONCE_PATTERN.test(data.nonce) ||
    typeof data.sig !== 'string' ||
    !SIGNATURE_PATTERN.test(data.sig)
  ) {
    return failure('INVALID_QR', 'Invalid QR code payload.');
  }

  // Signatures cover only the canonical fields. Reject unexpected keys so a
  // payload cannot smuggle unauthenticated data alongside a valid signature.
  const keys = Object.keys(data).sort();
  if (keys.length !== PAYLOAD_KEYS.length || keys.some((key, index) => key !== PAYLOAD_KEYS[index])) {
    return failure('INVALID_QR', 'Invalid QR code payload.');
  }

  const expectedSignature = signPayload(data);
  if (!signaturesMatch(data.sig, expectedSignature)) {
    return failure('INVALID_QR', 'QR code signature is invalid.');
  }

  const now = nowSeconds ?? Math.floor(Date.now() / 1000);
  if (data.iat > now + MAX_CLOCK_SKEW_SECONDS) {
    return failure('INVALID_QR', 'QR code issue time is invalid.');
  }
  if (data.exp <= now) {
    return failure('QR_EXPIRED', 'QR code has expired. Generate a new one.');
  }

  return {
    valid: true,
    tokenId: data.id,
    nonce: data.nonce,
    issuedAt: new Date(data.iat * 1000),
    expiresAt: new Date(data.exp * 1000),
  };
}
