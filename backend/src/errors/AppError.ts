export class AppError extends Error {
  status: number;
  errorCode: string;
  details?: unknown;

  constructor(status: number, errorCode: string, message: string, details?: unknown) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    this.errorCode = errorCode;
    this.details = details;
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Invalid request.', errorCode = 'BAD_REQUEST', details?: unknown) {
    super(400, errorCode, message, details);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed.', details?: unknown) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required. Please sign in again.', errorCode = 'UNAUTHORIZED') {
    super(401, errorCode, message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden: Insufficient permissions.', errorCode = 'FORBIDDEN') {
    super(403, errorCode, message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found.', errorCode = 'NOT_FOUND') {
    super(404, errorCode, message);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict.', errorCode = 'CONFLICT', details?: unknown) {
    super(409, errorCode, message, details);
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = 'Service temporarily unavailable.', errorCode = 'SERVICE_UNAVAILABLE') {
    super(503, errorCode, message);
  }
}
