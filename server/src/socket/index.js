import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { authenticateToken, extractSocketToken } from '../middleware/auth.js';
import { registerRealtime } from '../realtime.js';

export function createSocketServer(httpServer) {
  const allowedOrigins = env.CLIENT_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean);
  const io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins,
      methods: ['GET', 'POST'],
    },
    connectionStateRecovery: {
      maxDisconnectionDuration: 2 * 60 * 1000,
      skipMiddlewares: false,
    },
  });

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

  registerRealtime(io);
  return io;
}
