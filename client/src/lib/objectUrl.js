/**
 * Track object URLs created for downloads so they are revoked after the
 * browser has had a chance to start the download, and always revoked on
 * unmount/cancel. Revoking synchronously after anchor.click() can cancel
 * downloads in some browsers, while never revoking leaks memory.
 */
export function createObjectUrlRevoker({ revokeObjectURL, delayMs = 1000 } = {}) {
  if (typeof revokeObjectURL !== 'function') {
    throw new TypeError('revokeObjectURL callback is required.');
  }
  if (!Number.isFinite(delayMs) || delayMs < 0) {
    throw new TypeError('delayMs must be a non-negative number.');
  }

  const pending = new Map();

  function revoke(url) {
    try {
      revokeObjectURL(url);
    } catch {
      // Revocation failures are non-fatal cleanup errors.
    }
  }

  function schedule(url) {
    if (typeof url !== 'string' || !url) return;
    const existing = pending.get(url);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      pending.delete(url);
      revoke(url);
    }, delayMs);
    pending.set(url, timer);
  }

  function revokeAll() {
    for (const [url, timer] of pending) {
      clearTimeout(timer);
      revoke(url);
    }
    pending.clear();
  }

  function pendingCount() {
    return pending.size;
  }

  return { schedule, revokeAll, pendingCount };
}
