export class AppError extends Error {
  constructor(status, message, code = 'REQUEST_FAILED', details = undefined) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, details) => new AppError(400, message, 'VALIDATION_ERROR', details);
export const unauthorized = (message = 'Authentication required.') => new AppError(401, message, 'UNAUTHORIZED');
export const forbidden = (message = 'You do not have permission to perform this action.') =>
  new AppError(403, message, 'FORBIDDEN');
export const notFound = (message = 'Resource not found.') => new AppError(404, message, 'NOT_FOUND');
export const conflict = (message, code = 'CONFLICT') => new AppError(409, message, code);
