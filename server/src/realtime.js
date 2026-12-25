let ioInstance = null;
let publicDisplayInstance = null;

export function registerRealtime(io, publicDisplayNamespace = null) {
  ioInstance = io;
  publicDisplayInstance = publicDisplayNamespace;
}

export function emitQueueUpdate(payload) {
  if (!ioInstance) return;
  ioInstance.to('authenticated').emit('queue:update', {
    ...payload,
    emittedAt: new Date().toISOString(),
  });
}

export function emitNotification(userId, notification) {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit('notification:new', notification);
}

export function emitQueueStatus(payload) {
  emitQueueUpdate({ type: 'QUEUE_STATUS', ...payload });
}

/**
 * Broadcast to the unauthenticated /public-display namespace. Payloads must
 * only contain the minimal public snapshot built by public-display.service.
 */
export function emitPublicQueueUpdate(payload) {
  if (!publicDisplayInstance) return;
  publicDisplayInstance.emit('queue:update', {
    ...payload,
    emittedAt: new Date().toISOString(),
  });
}
