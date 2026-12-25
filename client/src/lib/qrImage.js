const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';
const PNG_BASE64_MAGIC = 'iVBORw0KGgo';

/**
 * Defensive validation for QR image data returned by the API. Only PNG data
 * URLs with a real PNG signature are accepted, so missing or malformed image
 * payloads fail closed instead of rendering an invalid/unsafe image source.
 */
export function isValidQrDataUrl(value) {
  if (typeof value !== 'string') return false;
  if (!value.startsWith(PNG_DATA_URL_PREFIX)) return false;
  const base64 = value.slice(PNG_DATA_URL_PREFIX.length);
  if (!base64.startsWith(PNG_BASE64_MAGIC)) return false;
  if (base64.length % 4 !== 0) return false;
  return /^[A-Za-z0-9+/]+={0,2}$/.test(base64);
}
