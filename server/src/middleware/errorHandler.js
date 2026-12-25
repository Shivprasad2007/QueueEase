import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

export function notFoundHandler(req, _res, next) {
  // Use the path only: echoing the full original URL would reflect sensitive
  // query parameters (such as legacy QR references) back to the caller.
  next(new AppError(404, `No API route matches ${req.method} ${req.path}.`, 'ROUTE_NOT_FOUND'));
}

const SQL_STATE_PATTERN = /^[0-9A-Z]{5}$/;
const SAFE_TOKEN_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;

/**
 * Structured, single-line log record for 5xx failures.
 * Deliberately excludes bodies, headers, cookies, query strings, credentials
 * and personal data: only correlation id, method, path (no query), mapped
 * status/code and coarse underlying-driver context (MySQL code/errno/
 * sqlState, Node syscall code) that is needed to triage incidents such as
 * the Phase 3 intermittent 500s.
 */
export function buildServerErrorLog(error, req, status, code) {
  return {
    timestamp: new Date().toISOString(),
    level: 'error',
    event: 'http_5xx',
    requestId: req?.id || null,
    method: req?.method || null,
    path: req?.path || null,
    status,
    code,
    errorName: typeof error?.name === 'string' && SAFE_TOKEN_PATTERN.test(error.name) ? error.name : null,
    errorCode:
      typeof error?.code === 'string' && SAFE_TOKEN_PATTERN.test(error.code) ? error.code : null,
    errno: Number.isInteger(error?.errno) ? error.errno : null,
    sqlState:
      typeof error?.sqlState === 'string' && SQL_STATE_PATTERN.test(error.sqlState)
        ? error.sqlState
        : null,
    syscall:
      typeof error?.syscall === 'string' && SAFE_TOKEN_PATTERN.test(error.syscall)
        ? error.syscall
        : null,
  };
}

export function errorHandler(error, req, res, _next) {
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
    console.error(JSON.stringify(buildServerErrorLog(error, req, status, code)));
    details = undefined;
    // Preserve mapped infrastructure errors (e.g. DATABASE_UNAVAILABLE 503):
    // only generic/unmapped 5xx failures are normalised to INTERNAL_ERROR
    // with a generic message. Overwriting the 503 code/message here would
    // (and previously did) misreport database outages as INTERNAL_ERROR.
    if (code !== 'DATABASE_UNAVAILABLE') {
      message = 'The server could not complete this request. Please try again.';
      code = 'INTERNAL_ERROR';
    }
  }

  res.status(status).json({
    success: false,
    error: { code, message, ...(details ? { details } : {}) },
    ...(env.isTest && error.stack ? { stack: error.stack.split('\n').slice(0, 4) } : {}),
  });
}
