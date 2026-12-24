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

/** Router-level mapping of upload failures; everything else is left to the main error handler. */
export function toClientError(error) {
  if (error?.name !== 'MulterError') return error;
  return new EhError(
    'VALIDATION',
    error.code === 'LIMIT_FILE_SIZE' ? 'The file is too large.' : 'Upload one receipt file.',
  );
}
