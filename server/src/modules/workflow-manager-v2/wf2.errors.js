import { AppError } from '../../shared/errors/AppError.js';

/* Error factories and Oracle error predicates shared by Workflow Manager V2 services. */

export const notFound = (what) => new AppError(404, 'RESOURCE_NOT_FOUND', `${what} not found`);

export const stale = (what) =>
  new AppError(
    409,
    'STALE_RECORD',
    `The ${what} was changed by someone else. Reload it and apply your change again.`,
  );

export const invalid = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', [{ field, message }]);

export const conflict = (code, message, details) => new AppError(409, code, message, details);

export const forbidden = (message = 'You are not allowed to perform this action.') =>
  new AppError(403, 'FORBIDDEN', message);

// ORA-00001 unique constraint violated.
export const isUniqueViolation = (error) => error?.errorNum === 1;
// ORA-30006 (FOR UPDATE WAIT expired) / ORA-00054 (resource busy).
export const isLockTimeout = (error) => error?.errorNum === 30006 || error?.errorNum === 54;

export const busy = () =>
  new AppError(
    409,
    'RECORD_BUSY',
    'Another change to this record is in progress. Wait a moment and try again.',
  );

/** Runs `work`; a lock wait timeout becomes 409 RECORD_BUSY (nothing was changed). */
export async function withBusyMapping(work) {
  try {
    return await work();
  } catch (error) {
    if (isLockTimeout(error)) throw busy();
    throw error;
  }
}

/** LIKE pattern for a free-text search (upper-cased, wildcards escaped with '\'). */
export function searchPattern(search) {
  if (!search) return undefined;
  return `%${search.toUpperCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
