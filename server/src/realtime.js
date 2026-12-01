let ioInstance = null;

export function registerRealtime(io) {
  ioInstance = io;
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
