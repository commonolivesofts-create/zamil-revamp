import { AppError } from '../shared/errors/AppError.js';
import { sendError } from '../shared/responses/apiResponse.js';

// Client errors raised by Express's body parser, identified by their `type`.
const BODY_PARSER_ERRORS = {
  'entity.parse.failed': [400, 'MALFORMED_REQUEST', 'Request body is not valid JSON'],
  'entity.too.large': [413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds the allowed size'],
  'encoding.unsupported': [415, 'UNSUPPORTED_MEDIA_TYPE', 'Request encoding is not supported'],
  'charset.unsupported': [415, 'UNSUPPORTED_MEDIA_TYPE', 'Request charset is not supported'],
};

// Oracle errors a module did not translate itself, by ORA- number. Messages stay generic (never
// the constraint or column name); the original error is logged with the request.
const BUSY = [
  409,
  'RECORD_BUSY',
  'The record is being changed by someone else. Try again in a moment.',
];
const ORACLE_ERRORS = {
  1: [409, 'DUPLICATE_RECORD', 'A record with the same values already exists.'],
  54: BUSY,
  30006: BUSY,
  2291: [409, 'REFERENCE_NOT_FOUND', 'A referenced record does not exist.'],
  2292: [409, 'RECORD_IN_USE', 'The record is used by other records and cannot be removed.'],
  1400: [400, 'VALUE_REQUIRED', 'A required value is missing.'],
  12899: [400, 'VALUE_TOO_LARGE', 'A value is longer than allowed.'],
  1438: [400, 'VALUE_TOO_LARGE', 'A number is larger than allowed.'],
};
// Driver errors meaning the database is too slow or unreachable right now: the request may be
// retried later. NJS-123 is a call cancelled by the pool's call timeout (ORACLE_*_CALL_TIMEOUT_MS).
const UNAVAILABLE_DRIVER_ERRORS = new Set([
  'NJS-123',
  'NJS-040',
  'NJS-076',
  'NJS-500',
  'NJS-501',
  'NJS-503',
  'DPI-1067',
  'DPI-1080',
]);
const RETRY_AFTER_SECONDS = 5;

/** The Oracle / driver error behind `err` (itself or its direct cause), or null. */
function databaseError(err) {
  for (const candidate of [err, err?.cause]) {
    if (typeof candidate?.code === 'string' && /^(ORA|NJS|DPI)-\d+$/.test(candidate.code))
      return candidate;
  }
  return null;
}

function fromDatabaseError(dbError) {
  if (UNAVAILABLE_DRIVER_ERRORS.has(dbError.code)) {
    return new AppError(503, 'SERVICE_UNAVAILABLE', 'The service is temporarily unavailable');
  }
  const mapped = dbError.code.startsWith('ORA-') && ORACLE_ERRORS[dbError.errorNum];
  return mapped ? new AppError(...mapped) : null;
}

function toAppError(err) {
  if (err instanceof AppError) return err;

  const bodyParserError = BODY_PARSER_ERRORS[err.type];
  if (bodyParserError) return new AppError(...bodyParserError);

  const dbError = databaseError(err);
  const fromDatabase = dbError && fromDatabaseError(dbError);
  if (fromDatabase) return fromDatabase;

  // Other client errors raised by Express/http-errors (e.g. an undecodable route
  // parameter). Their messages can echo request input, so a generic message is used.
  const status = err.status ?? err.statusCode;
  if (status >= 400 && status < 500) {
    return new AppError(status, 'BAD_REQUEST', 'The request could not be processed');
  }

  return new AppError(500, 'INTERNAL_ERROR', 'An unexpected error occurred');
}

export function notFoundHandler(_req, _res, next) {
  next(new AppError(404, 'RESOURCE_NOT_FOUND', 'The requested resource was not found'));
}

export function errorHandler(err, _req, res, next) {
  if (res.headersSent) return next(err);
  if (res.writableEnded || res.destroyed) return;

  const appError = toAppError(err);

  // Server-side failures, and database errors answered as a client error, are attached for
  // pino-http to log once with the request context; internal details are never sent to the client.
  if (appError.statusCode >= 500 || (!(err instanceof AppError) && databaseError(err))) {
    res.err = err;
  }
  if (appError.statusCode === 503 && !res.get('Retry-After')) {
    res.set('Retry-After', String(RETRY_AFTER_SECONDS));
  }

  sendError(res, appError.statusCode, appError);
}
