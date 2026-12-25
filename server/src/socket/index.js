import { Server } from 'socket.io';
import { authenticateToken, extractSocketToken } from '../middleware/auth.js';
import { isPermittedOrigin } from '../middleware/origin.js';
import { registerRealtime } from '../realtime.js';
import { getPublicQueueDisplay } from '../services/public-display.service.js';

export function createSocketServer(httpServer) {
  const io = new Server(httpServer, {
    // Same-origin handshakes must keep working even when CLIENT_ORIGIN is stale
    // (for example after a Railway domain change). Like the HTTP CORS layer,
    // omit CORS headers for untrusted origins rather than granting access.
    cors: (req, callback) => {
      callback(null, {
        origin(origin, done) {
          done(null, isPermittedOrigin(req, origin));
        },
        methods: ['GET', 'POST'],
        credentials: true,
      });
    },
    connectionStateRecovery: {
      maxDisconnectionDuration: 2 * 60 * 1000,
      skipMiddlewares: false,
    },
  });

  // Authenticated workspace channel (default namespace). Unchanged contract:
  // no valid access token means no connection.
  io.use(async (socket, next) => {
    try {
      const token = extractSocketToken(socket);
      if (!token) return next(new Error('Authentication required.'));
      const { user, sessionId } = await authenticateToken(token);
      socket.user = user;
      socket.sessionId = sessionId;
      next();
    } catch (error) {
      next(new Error(error.message || 'Authentication failed.'));
    }
  });

  io.on('connection', (socket) => {
    socket.join('authenticated');
    socket.join(`role:${socket.user.role}`);
    socket.join(`user:${socket.user.user_id}`);
    socket.emit('connected', {
      userId: socket.user.user_id,
      role: socket.user.role,
      connectedAt: new Date().toISOString(),
    });
  });

  // Separate anonymous namespace for waiting-area display boards. It carries
  // only the minimal public snapshot (labels, counters, counts) and never
  // exposes authenticated workspace events or customer PII.
  const publicDisplay = io.of('/public-display');
  publicDisplay.on('connection', async (socket) => {
    try {
      const snapshot = await getPublicQueueDisplay();
      socket.emit('queue:snapshot', {
        snapshot,
        emittedAt: new Date().toISOString(),
      });
    } catch {
      socket.emit('queue:unavailable', {
        message: 'Queue updates are temporarily unavailable.',
      });
    }
  });

  registerRealtime(io, publicDisplay);
  return io;
}
