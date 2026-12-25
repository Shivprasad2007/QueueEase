/**
 * Validate the absolute expiry timestamp returned by the authenticated QR API.
 * The client must never derive expiry from local receipt time plus TTL, and
 * must fail closed when metadata is missing or malformed.
 */
export function parseServerExpiresAt(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return { ok: false, reason: 'missing' };
  }
  const expiresAtMs = Date.parse(value);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= 0) {
    return { ok: false, reason: 'malformed' };
  }
  return { ok: true, expiresAtMs };
}

export function isQrExpired(expiresAtMs, nowMs = Date.now()) {
  return !Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs;
}

/**
 * Extract the exact opaque signed reference for manual staff verification.
 * Prefer the server-provided reference string; fall back to serializing the
 * payload for older responses.
 */
export function extractQrReference(data) {
  if (typeof data?.reference === 'string' && data.reference.trim()) {
    return data.reference.trim();
  }
  if (data?.payload && typeof data.payload === 'object') {
    return JSON.stringify(data.payload);
  }
  return '';
}
