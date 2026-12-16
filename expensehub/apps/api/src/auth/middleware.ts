// Reads the session cookie on every API request; sets req.auth for a valid session.
// Invalid sessions are cleared and the request continues anonymously (guards return 401).
// Zamil SSO sessions also re-check EXPENSE_HUB.HUB:VIEW (Security Administration, cached 30 s in
// packages/hub-kit); once it is withdrawn the session ends with a 403 that says why.
import type { RequestHandler } from 'express';
import { NO_HUB_ACCESS } from '@zamil/hub-kit/permissions';
import type { ZamilClient } from '@zamil/hub-kit/zamil';
import type { DataLayer } from '../data/ports';
import { riyadhDate, type Clock } from '../lib/dates';
import { AppError } from '../lib/errors';
import { loadAuthContext } from './context';
import { SESSION_COOKIE, type SessionService } from './session';

export const isNoHubAccess = (error: unknown): boolean =>
  error instanceof AppError &&
  (error.details as { reason?: unknown } | undefined)?.reason === NO_HUB_ACCESS;

export function authenticate(deps: {
  data: DataLayer;
  sessions: SessionService;
  clock: Clock;
  zamil: ZamilClient;
}): RequestHandler {
  return async (req, res, next) => {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token !== 'string' || token === '') {
      next();
      return;
    }

    const claims = await deps.sessions.verify(token);
    const auth = claims
      ? await deps.data.read((r) => loadAuthContext(r, claims.userId, riyadhDate(deps.clock())))
      : null;

    // Unknown, deactivated, re-keyed (password changed) or mismatched → signed out.
    if (
      !claims ||
      !auth ||
      auth.personId !== claims.personId ||
      (claims.provider !== 'zamil' && auth.passwordFingerprint !== claims.ph)
    ) {
      deps.sessions.clear(res);
      next();
      return;
    }

    if (claims.provider === 'zamil') {
      let identity;
      try {
        identity = await deps.zamil.resolve(req);
        deps.zamil.assertHubAccess(identity);
      } catch (error) {
        deps.sessions.clear(res);
        if (isNoHubAccess(error)) {
          next(error);
          return;
        }
        if (error instanceof AppError && error.code === 'UNAUTHENTICATED') {
          deps.zamil.clearCookie(res);
        }
        // Fail closed for the SSO session but let the API's normal 401 route expose local sign-in.
        next();
        return;
      }
      if (identity.personNumber !== auth.employee.personNumber) {
        deps.sessions.clear(res);
        next();
        return;
      }
      auth.permissions = identity.permissions;
    }

    auth.session = deps.sessions.shouldRefresh(claims)
      ? await deps.sessions.issue(res, { ...claims })
      : { expiresAt: new Date(claims.exp * 1000), absoluteExpiresAt: new Date(claims.abs * 1000) };
    req.auth = auth;
    next();
  };
}
