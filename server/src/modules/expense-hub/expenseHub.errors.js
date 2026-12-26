import { AppError } from '../../shared/errors/AppError.js';
import { ERROR_HTTP_STATUS } from './shared/errors.js';

/** An ExpenseHub failure as the main server's client-safe AppError (same codes as the hub). */
export class EhError extends AppError {
  constructor(code, message, details) {
    const status = ERROR_HTTP_STATUS[code];
    if (!status) throw new Error(`Unknown ExpenseHub error code: ${code}`);
    super(status, code, message, details);
    this.name = 'EhError';
  }

  get httpStatus() {
    return this.statusCode;
  }
}

/** A refused value, shown on its form field. */
export const fieldError = (path, message) =>
  new EhError('VALIDATION', message, { issues: [{ path, message }], fields: { [path]: message } });

/**
 * A stored failure text (job run, invoice send) as users may read it: Fusion's own messages are
 * useful to them; database and file errors only say how the server is built.
 */
export function publicErrorText(text) {
  if (!text) return text;
  if (/\b(?:ORA|NJS|DPI)-\d+/.test(text)) {
    return 'A database error stopped this. Please tell the administrator.';
  }
  if (/\b(?:ENOENT|EACCES|EPERM|EISDIR)\b/.test(text)) {
    return 'The file could not be read on the server.';
  }
  return text;
}
