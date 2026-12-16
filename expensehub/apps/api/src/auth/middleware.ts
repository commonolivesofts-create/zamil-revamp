// Reads the session cookie on every API request; sets req.auth for a valid session.
// Invalid sessions are cleared and the request continues anonymously (guards return 401).
// Sign-in is the Zamil session (hub unification, 2026-12-16): Zamil sessions re-check
// EXPENSE_HUB.HUB:VIEW and carry the EXPENSE_HUB permissions from Security Administration (cached
// 30 s in packages/hub-kit); once access is withdrawn the session ends with a 403 that says why.
// The dev quick login (D-33, never in production) gives a demo persona its roles' permissions.
import { PERMISSIONS, permissionsOfRoles } from '@expensehub/shared';
import type { RequestHandler } from 'express';
import { NO_HUB_ACCESS } from '@zamil/hub-kit/permissions';
import type { ZamilClient } from '@zamil/hub-kit/zamil';
import type { DataLayer } from '../data/ports';
import { DEMO_USERS } from '../data/seed/demo-users';
import { riyadhDate, type Clock } from '../lib/dates';
import { AppError } from '../lib/errors';
import { loadAuthContext } from './context';
import { QUICK_SESSION, SESSION_COOKIE, type SessionService } from './session';

export const isNoHubAccess = (error: unknown): boolean =>
  error instanceof AppError &&
  (error.details as { reason?: unknown } | undefined)?.reason === NO_HUB_ACCESS;

/** Dev quick login: a demo persona's roles stand in for Security Administration grants. */
export function quickPermissions(personNumber: string): string[] {
  return permissionsOfRoles(DEMO_USERS.find((d) => d.personNumber === personNumber)?.roles ?? []);
}

/**
 * While ZAMIL_HUB_ACCESS_ENFORCED=false (rollout window) only the hub-access gate is waived: HUB:VIEW
 * is added and every function still needs its own grant (least privilege, OWASP A01). Granting
 * everything here would open payables, setup and admin jobs to every Zamil user.
 */
export function effectivePermissions(zamil: ZamilClient, granted: readonly string[]): string[] {
  return zamil.enforceHubAccess
    ? [...granted]
    : [...new Set<string>([PERMISSIONS.HUB_VIEW, ...granted])];
}

export function authenticate(deps: {
  data: DataLayer;
  sessions: SessionService;
  clock: Clock;
  zamil: ZamilClient;
  devQuickLogin: boolean;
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
    const quick = claims?.provider !== 'zamil' && claims?.ph === QUICK_SESSION;

    // Unknown, deactivated or mismatched; a former password session; quick login switched off.
    if (
      !claims ||
      !auth ||
      auth.personId !== claims.personId ||
      (claims.provider !== 'zamil' && !(quick && deps.devQuickLogin))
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
        next();
        return;
      }
      if (identity.personNumber !== auth.employee.personNumber) {
        deps.sessions.clear(res);
        next();
        return;
      }
      auth.permissions = effectivePermissions(deps.zamil, identity.permissions);
    } else {
      auth.permissions = quickPermissions(auth.employee.personNumber);
    }

    auth.session = deps.sessions.shouldRefresh(claims)
      ? await deps.sessions.issue(res, { ...claims })
      : { expiresAt: new Date(claims.exp * 1000), absoluteExpiresAt: new Date(claims.abs * 1000) };
    req.auth = auth;
    next();
  };
}
