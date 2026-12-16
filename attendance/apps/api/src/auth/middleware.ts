// Session middleware: verifies the at_session cookie, re-validates the host Zamil session and the
// caller's Security Administration permissions (cached 30 s in packages/hub-kit), so signing out of
// Zamil or losing ATTENDANCE.HUB:VIEW ends access here too, and slides the idle expiry.
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { NO_HUB_ACCESS } from '@zamil/hub-kit/permissions';
import { SESSION_COOKIE } from '@attendance/shared';
import { AppError } from '../lib/errors';
import type { SessionClaims, SessionService } from './session';
import type { ZamilResolver } from './zamil';

declare module 'express-serve-static-core' {
  interface Request {
    auth?: SessionClaims;
    /** The caller's effective ATTENDANCE permission keys (Security Administration). */
    permissions?: readonly string[];
  }
}

export const isNoHubAccess = (error: unknown): boolean =>
  error instanceof AppError &&
  (error.details as { reason?: unknown } | undefined)?.reason === NO_HUB_ACCESS;

export function sessionMiddleware(deps: {
  sessions: SessionService;
  resolveZamil: ZamilResolver;
  assertHubAccess: (context: Awaited<ReturnType<ZamilResolver>>) => void;
  /** Check function permissions (false only during the ZAMIL_HUB_ACCESS_ENFORCED=false window). */
  enforcePermissions: boolean;
}): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token !== 'string' || token === '') return next();

    const claims = await deps.sessions.verify(token);
    if (!claims) {
      deps.sessions.clear(res);
      return next();
    }

    try {
      const zamil = await deps.resolveZamil(req);
      if (zamil.personNumber !== claims.employeeNumber) {
        deps.sessions.clear(res);
        return next();
      }
      deps.assertHubAccess(zamil);
      req.permissions = zamil.permissions;
    } catch (error) {
      // Access withdrawn in Security Administration: end the session and say why (403).
      if (isNoHubAccess(error)) {
        deps.sessions.clear(res);
        return next(error);
      }
      // Zamil session gone or revoked: the attendance session ends with it.
      if (error instanceof AppError && error.httpStatus < 500) {
        deps.sessions.clear(res);
        return next();
      }
      return next(error);
    }

    req.auth = claims;
    req.permissionsEnforced = deps.enforcePermissions;
    if (deps.sessions.needsRefresh(claims)) {
      await deps.sessions.issue(res, {
        userId: claims.userId,
        employeeNumber: claims.employeeNumber,
        userName: claims.userName,
        abs: claims.abs,
      });
    }
    next();
  };
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  next(req.auth ? undefined : new AppError('UNAUTHENTICATED', 'Sign in to continue.'));
};

export function authOf(req: Request): SessionClaims {
  if (!req.auth) throw new AppError('UNAUTHENTICATED', 'Sign in to continue.');
  return req.auth;
}
