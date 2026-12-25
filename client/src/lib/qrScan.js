export const SCAN_ERROR_COPY = {
  INVALID_QR: {
    title: 'Invalid QR code',
    message:
      'This is not a valid QueueEase QR reference. Ask the customer to show their latest QR code.',
  },
  QR_EXPIRED: {
    title: 'QR code expired',
    message:
      'This QR code has expired. Ask the customer to regenerate it from their token details, then scan the new code.',
  },
  DUPLICATE_SCAN: {
    title: 'Already scanned',
    message: 'This token has already been verified. Duplicate scans are blocked.',
  },
  TOKEN_NOT_ELIGIBLE: {
    title: 'Token not eligible',
    message:
      'This token cannot be scanned in its current state. It may be completed, cancelled or skipped.',
  },
  TOKEN_EXPIRED: {
    title: 'Token expired',
    message: 'This token is no longer valid for today’s queue.',
  },
  QUEUE_NOT_OPEN: {
    title: 'Queue not open',
    message: 'The queue for this token is not open for service right now.',
  },
  SERVICE_INACTIVE: {
    title: 'Service inactive',
    message: 'The service for this token is currently inactive.',
  },
  QR_RATE_LIMITED: {
    title: 'Too many attempts',
    message: 'Too many QR requests were made. Wait a moment and try again.',
  },
  TOKEN_NOT_FOUND: {
    title: 'Token not found',
    message: 'This token could not be found. Ask the customer to refresh their token details.',
  },
  VALIDATION_ERROR: {
    title: 'Invalid QR reference',
    message: 'The QR reference is missing or too long. Check it and try again.',
  },
  UNAUTHORIZED: {
    title: 'Session expired',
    message: 'Your session has expired. Sign in again to continue scanning.',
  },
  FORBIDDEN: {
    title: 'Not permitted',
    message: 'You do not have permission to verify this token.',
  },
};

function fallbackErrorMessage(error, fallback) {
  const payload = error?.response?.data?.error;
  if (!payload) {
    if (error?.code === 'ECONNABORTED') {
      return 'The request timed out. Please try again.';
    }
    if (!error?.response) {
      return 'Cannot reach the server. Check your connection and try again.';
    }
    return fallback;
  }
  const issue = payload.details?.issues?.[0]?.message;
  return issue || payload.message || fallback;
}

export function resolveScanError(error) {
  const code = error?.response?.data?.error?.code;
  const serverMessage = error?.response?.data?.error?.message;
  if (code && SCAN_ERROR_COPY[code]) {
    const copy = SCAN_ERROR_COPY[code];
    return {
      code,
      title: copy.title,
      message: code === 'FORBIDDEN' && serverMessage ? serverMessage : copy.message,
    };
  }
  if (!error?.response) {
    return {
      code: code || '',
      title: 'Connection problem',
      message: fallbackErrorMessage(
        error,
        'Cannot reach the server. Check your connection and try again.',
      ),
    };
  }
  return {
    code: code || 'SCAN_FAILED',
    title: 'Could not verify token',
    message:
      serverMessage ||
      fallbackErrorMessage(error, 'The token could not be verified. Please try again.'),
  };
}

export function isCompleteScanResult(data) {
  if (!data || typeof data !== 'object') return false;
  const token = data.token;
  const scan = data.scan;
  if (!token || typeof token !== 'object') return false;
  if (!scan || typeof scan !== 'object') return false;
  if (typeof token.label !== 'string' || !token.label.trim()) return false;
  if (typeof token.status !== 'string' || !token.status.trim()) return false;
  if (scan.result !== undefined && scan.result !== 'SUCCESS') return false;
  if (typeof scan.scannedAt !== 'string' || !scan.scannedAt.trim()) return false;
  if (!Number.isFinite(Date.parse(scan.scannedAt))) return false;
  return true;
}

export function formatQueuePosition(token) {
  const raw = token?.position;
  if (raw === null || raw === undefined) {
    return token?.status === 'CALLED' ? 'Now serving at counter' : 'Not available';
  }
  if (token?.status === 'CALLED' || raw === 0) {
    return 'Now serving at counter';
  }
  if (Number.isInteger(raw) && raw > 0) {
    return `Position ${raw} in queue`;
  }
  return 'Not available';
}
