import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { createSocketServer } from './socket/index.js';
import { closePool } from './config/db.js';

const app = createApp();
const server = http.createServer(app);
const io = createSocketServer(server);

server.listen(env.PORT, () => {
  console.log(`QueueEase API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

async function shutdown(signal) {
  console.log(`\n${signal} received. Shutting down QueueEase…`);
  io.close();
  server.close(async () => {
    await closePool();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
