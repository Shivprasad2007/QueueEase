import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(404, `No API route matches ${req.method} ${req.originalUrl}.`, 'ROUTE_NOT_FOUND'));
}

export function errorHandler(error, _req, res, _next) {
  let status = error.status || 500;
  let code = error.code || 'INTERNAL_ERROR';
  let message = error.message || 'An unexpected error occurred.';
  let details = error.details;

  if (error.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'The request body contains invalid JSON.';
  }

  if (error.code === 'ER_DUP_ENTRY') {
    status = 409;
    code = 'DUPLICATE_RECORD';
    message = 'A record with these details already exists.';
  }

  if (error.code === 'ER_NO_REFERENCED_ROW_2' || error.code === 'ER_ROW_IS_REFERENCED_2') {
    status = 409;
    code = 'RELATIONSHIP_CONFLICT';
    message = 'This record is referenced by other data and cannot be changed or removed.';
  }

  if (error.code === 'ECONNREFUSED' || error.code === 'PROTOCOL_CONNECTION_LOST') {
    status = 503;
    code = 'DATABASE_UNAVAILABLE';
    message = 'The database is currently unavailable. Please try again shortly.';
  }

  if (status >= 500) {
    if (!env.isTest) {
      console.error(`[${new Date().toISOString()}] ${status} ${code}:`, error);
    }
    message = 'The server could not complete this request. Please try again.';
    details = undefined;
    code = 'INTERNAL_ERROR';
  }

  res.status(status).json({
    success: false,
    error: { code, message, ...(details ? { details } : {}) },
    ...(env.isTest && error.stack ? { stack: error.stack.split('\n').slice(0, 4) } : {}),
  });
}
