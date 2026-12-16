// Function permissions (Security Administration, ATTENDANCE module). Each guard also requires a
// signed-in session, so a route uses it in place of requireAuth. Deny by default; every refusal
// is logged. The keys live in @attendance/shared (PERMISSIONS) so the web app hides what the API
// refuses.
import type { Request, RequestHandler } from 'express';
import { hasAll, hasAny, MISSING_PERMISSION, type Permission } from '@attendance/shared';
import { AppError } from '../lib/errors';

declare module 'express-serve-static-core' {
  interface Request {
    /**
     * false only while ZAMIL_HUB_ACCESS_ENFORCED=false (the rollout window): function permissions
     * are then not checked either, as before Security Administration managed the system.
     */
    permissionsEnforced?: boolean;
  }
}

function guard(
  required: readonly Permission[],
  allowed: (held: readonly string[] | undefined) => boolean,
): RequestHandler {
  return (req: Request, _res, next) => {
    if (!req.auth) return next(new AppError('UNAUTHENTICATED', 'Sign in to continue.'));
    if (req.permissionsEnforced === false || allowed(req.permissions)) return next();
    req.log?.warn(
      { employeeNumber: req.auth.employeeNumber, required, method: req.method, path: req.path },
      'attendance permission denied',
    );
    next(
      new AppError('FORBIDDEN', 'You do not have permission for this action.', {
        reason: MISSING_PERMISSION,
        required,
      }),
    );
  };
}

/** Signed in and holding every listed permission. */
export const requirePermission = (...required: Permission[]): RequestHandler =>
  guard(required, (held) => hasAll(held, required));

/** Signed in and holding at least one of the listed permissions (shared lookups). */
export const requireAnyPermission = (...options: Permission[]): RequestHandler =>
  guard(options, (held) => hasAny(held, options));
