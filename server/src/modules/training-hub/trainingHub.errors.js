import { AppError } from '../../shared/errors/AppError.js';
import { ERROR_HTTP_STATUS } from './trainingHub.constants.js';

/** A TrainingHub failure as the main server's client-safe AppError (same codes as the hub). */
export function thError(code, message, details) {
  const status = ERROR_HTTP_STATUS[code];
  if (!status) throw new Error(`Unknown TrainingHub error code: ${code}`);
  return new AppError(status, code, message, details);
}

export const notFound = (what) => thError('NOT_FOUND', `${what} not found`);
export const forbidden = (message = 'You do not have access to this') =>
  thError('FORBIDDEN', message);
export const invalid = (message, details) => thError('INVALID_STATE', message, details);
export const validation = (message, fields) =>
  thError('VALIDATION', message, fields ? { fields } : undefined);

/** Raised by the store on an ORA-00001; answered as a 409 by `toClientError`. */
export class UniqueViolation extends Error {
  constructor(table) {
    super(`Duplicate value in ${table}`);
    this.name = 'UniqueViolation';
  }
}

/** Router-level mapping: store failures become safe 409s; everything else passes through. */
export function toClientError(error) {
  if (error instanceof UniqueViolation) return invalid('That record already exists');
  return error;
}
