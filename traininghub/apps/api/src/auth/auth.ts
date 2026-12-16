// Session middleware. TrainingHub is SSO-only: the Zamil session (packages/hub-kit) supplies the
// employee and their TRAINING_HUB permissions from Security Administration. Development builds may
// also allow the quick login, whose permissions come from the persona's roles (ROLE_PERMISSIONS).
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { NO_HUB_ACCESS } from '@zamil/hub-kit/permissions';
import { PERMISSIONS, ROLE_PERMISSIONS, type RoleCode } from '@traininghub/shared';
import { AppError } from '../lib/errors';
import { directory, type Ctx } from '../domain/ctx';
import type { Services } from '../services';
import { SESSION_COOKIE } from './session';

/** Fingerprint stored in SSO session tokens (there is no local password any more). */
const SSO_PH = 'sso';
const QUICK_PH = 'quick';

declare module 'express-serve-static-core' {
  interface Request {
    ctx: Ctx;
    personId?: number;
    quick?: boolean;
    /** Effective TRAINING_HUB permission keys (also on req.ctx.permissions). */
    permissions?: readonly string[];
  }
}

const isNoHubAccess = (error: unknown): boolean =>
  error instanceof AppError && (error.details as { reason?: unknown } | undefined)?.reason === NO_HUB_ACCESS;

/** Development quick login: the persona's roles stand in for Security Administration grants. */
export function quickPermissions(roles: readonly RoleCode[]): string[] {
  return [...new Set([PERMISSIONS.HUB_VIEW, ...roles.flatMap((r) => ROLE_PERMISSIONS[r])])];
}

/**
 * While ZAMIL_HUB_ACCESS_ENFORCED=false (rollout window) only the hub-access gate is waived: HUB:VIEW
 * is added and every function still needs its own grant (least privilege, OWASP A01). Granting
 * everything here would hand setup, audit and directory access to every Zamil user.
 */
function effective(svc: Services, permissions: readonly string[]): readonly string[] {
  return svc.zamil.enforceHubAccess ? permissions : [...new Set([PERMISSIONS.HUB_VIEW, ...permissions])];
}

function setActor(req: Request, personId: number, permissions: readonly string[], quick: boolean) {
  req.personId = personId;
  req.quick = quick;
  req.permissions = permissions;
  req.ctx.actor = personId;
  req.ctx.permissions = permissions;
}

/**
 * Zamil single sign-on: validates the Zamil session and TRAINING_HUB.HUB:VIEW, maps the employee
 * to the local person and issues the TrainingHub session. Used by POST /auth/sso and GET /me?sso=1.
 */
export async function zamilSignIn(svc: Services, req: Request, res: Response) {
  const zamil = await svc.zamil.resolve(req);
  svc.zamil.assertHubAccess(zamil);
  const local = await resolveZamilPerson(req.ctx, zamil.personNumber);
  await svc.sessions.issue(res, {
    personId: local.personId,
    ph: SSO_PH,
    abs: zamil.absoluteExpiresAt,
    provider: 'zamil',
  });
  setActor(req, local.personId, effective(svc, zamil.permissions), false);
  req.log.info({ provider: 'zamil' }, 'signed in through host SSO');
}

/** GET /me?sso=1 (exactly): sign in from the Zamil session in the same round trip. */
const wantsInlineSso = (req: Request) =>
  req.method === 'GET' && req.path === '/me' && req.query.sso === '1' && Object.keys(req.query).length === 1;

export function sessionMiddleware(svc: Services): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
    const claims = token ? await svc.sessions.verify(token) : null;
    if (!claims) {
      if (!wantsInlineSso(req)) return next(new AppError('UNAUTHENTICATED', 'Please sign in'));
      try {
        await zamilSignIn(svc, req, res);
        return next();
      } catch (error) {
        return next(error);
      }
    }
    const dir = await directory(req.ctx);
    const person = dir.people.get(claims.personId);
    if (!person?.active) return next(new AppError('UNAUTHENTICATED', 'Your account is not active'));

    if (claims.provider === 'zamil') {
      let identity;
      try {
        identity = await svc.zamil.resolve(req);
        svc.zamil.assertHubAccess(identity);
      } catch (error) {
        svc.sessions.clear(res);
        // Access withdrawn in Security Administration: say why (403) instead of a sign-in loop.
        if (isNoHubAccess(error)) return next(error);
        if (error instanceof AppError && error.code === 'UNAUTHENTICATED') svc.zamil.clearCookie(res);
        return next(new AppError('UNAUTHENTICATED', 'Please sign in'));
      }
      if (identity.personNumber !== person.personNumber) {
        svc.sessions.clear(res);
        return next(new AppError('UNAUTHENTICATED', 'Please sign in'));
      }
      setActor(req, claims.personId, effective(svc, identity.permissions), false);
    } else if (claims.ph === QUICK_PH && svc.config.auth.quickLogin && !svc.config.isProduction) {
      setActor(req, claims.personId, quickPermissions(person.roles), true);
    } else {
      // Local password sessions no longer exist; anything else is refused.
      svc.sessions.clear(res);
      return next(new AppError('UNAUTHENTICATED', 'Your session has ended — please sign in again'));
    }

    if (svc.sessions.needsRefresh(claims))
      await svc.sessions.issue(res, {
        personId: claims.personId,
        ph: claims.ph,
        abs: claims.abs,
        provider: claims.provider,
      });
    next();
  };
}

/** Resolve a host-authenticated employee to the local session identity by Fusion person number. */
export async function resolveZamilPerson(ctx: Ctx, personNumber: string) {
  const person = (await directory(ctx)).byNumber.get(personNumber.trim());
  if (!person?.active)
    throw new AppError(
      'FORBIDDEN',
      'No active TrainingHub profile was found for this Zamil employee. Ask HR to sync the employee profile.',
    );
  return { personId: person.personId };
}

/** Issues the development quick-login session (routes check that it is allowed). */
export const QUICK_SESSION_PH = QUICK_PH;
