import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { env, serverRoot } from './config/env.js';
import publicRoutes from './routes/public.routes.js';
import authRoutes from './routes/auth.routes.js';
import customerRoutes from './routes/customer.routes.js';
import staffRoutes from './routes/staff.routes.js';
import adminRoutes from './routes/admin.routes.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { isPermittedOrigin } from './middleware/origin.js';
import { asyncHandler } from './utils/http.js';
import { health, ready } from './controllers/public.controller.js';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

// Access logs only need the request path. Stripping query strings ensures that
// future query parameters (for example a QR reference) can never leak into
// logs or log aggregation systems.
morgan.token('url', (req) => String(req.originalUrl || req.url || '').split('?')[0]);

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Request correlation: honour a well-formed client X-Request-Id, else mint
  // one. Echoed on every response and used by structured error logging.
  app.use((req, res, next) => {
    const incoming = req.get('x-request-id');
    req.id = incoming && REQUEST_ID_PATTERN.test(incoming) ? incoming : crypto.randomUUID();
    res.setHeader('X-Request-Id', req.id);
    next();
  });

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  // CORS is enforced by browsers through response headers; unknown origins must
  // not fail the request. Vite's built module scripts and stylesheets are
  // fetched with `crossorigin`, so browsers attach an Origin header even for
  // same-origin asset requests. Rejecting those requests before express.static
  // broke the production SPA with 403 JSON whenever CLIENT_ORIGIN was stale or
  // matched only a different hostname. Like Socket.IO, grant CORS headers only
  // to permitted origins and omit them otherwise; cookie-backed mutations stay
  // protected by trustedOrigin.
  app.use(
    cors((req, callback) => {
      callback(null, {
        origin(origin, done) {
          done(null, isPermittedOrigin(req, origin));
        },
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
        exposedHeaders: [
          'Content-Disposition',
          'X-Request-Id',
          'RateLimit',
          'RateLimit-Policy',
          'Retry-After',
        ],
      });
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));

  if (!env.isTest) {
    app.use(morgan(env.isProduction ? 'combined' : 'dev'));
  }

  if (!env.isTest) {
    app.use(
      rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 600,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        message: {
          success: false,
          error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' },
        },
      }),
    );
  }

  // In production the SPA owns "/", so only expose the API descriptor in
  // development and test environments.
  if (!env.isProduction) {
    app.get('/', (_req, res) => {
      res.json({
        success: true,
        data: {
          name: 'QueueEase API',
          version: '1.0.0',
          documentation: '/api/health',
        },
      });
    });
  }

  app.get('/api/health', asyncHandler(health));
  app.get('/api/ready', asyncHandler(ready));
  app.use('/api/public', publicRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/customer', customerRoutes);
  app.use('/api/staff', staffRoutes);
  app.use('/api/admin', adminRoutes);

  const clientDist = path.resolve(serverRoot, '..', 'client', 'dist');
  if (env.isProduction && fs.existsSync(path.join(clientDist, 'index.html'))) {
    app.use(express.static(clientDist, { maxAge: '1h', index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
