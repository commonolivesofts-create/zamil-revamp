import { AppError } from '../../../shared/errors/AppError.js';

/**
 * Resolves the legacy actor identifier from `req.auth` across HR services.
 * Preserves per-module stringification, username fallback, and required-auth behavior.
 */
export function resolveHrActorId(
  auth,
  {
    includeUsername = true,
    stringify = true,
    required = false,
    missingMessage = 'Authentication required',
  } = {},
) {
  const rawId =
    auth?.employeeNumber ??
    auth?.user?.employeeNumber ??
    auth?.userId ??
    auth?.id ??
    auth?.user?.id ??
    (includeUsername ? auth?.username : undefined);

  if (required && (rawId === null || rawId === undefined || (stringify && !String(rawId)))) {
    throw new AppError(401, 'UNAUTHENTICATED', missingMessage);
  }

  return stringify ? String(rawId ?? '') : rawId;
}
