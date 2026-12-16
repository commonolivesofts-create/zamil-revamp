// GET /auth/me (?sso=1 also signs in from the Zamil session, saving the browser a round trip),
// POST /auth/sso (exchange the Zamil session for an attendance session), POST /auth/logout (also
// revokes the central Zamil session). Signing in needs ATTENDANCE.HUB:VIEW.
import { Router, type Request, type Response } from 'express';
import { PERMISSIONS, type Me } from '@attendance/shared';
import { AppError } from '../lib/errors';
import { toMe, type IdentityRepository } from './identity';
import { authOf } from './middleware';
import type { SessionService } from './session';
import type { ZamilContext, ZamilResolver, ZamilRevoker } from './zamil';

export interface AuthRouteDeps {
  sessions: SessionService;
  identities: IdentityRepository;
  resolveZamil: ZamilResolver;
  revokeZamil: ZamilRevoker;
  assertHubAccess: (context: ZamilContext) => void;
  /** false only while ZAMIL_HUB_ACCESS_ENFORCED=false: the hub-access gate is waived. */
  enforcePermissions: boolean;
}

export function authRoutes(deps: AuthRouteDeps): Router {
  const router = Router();

  /**
   * The permissions the web app shows pages and buttons for. During the rollout window only the
   * hub-access gate is waived, so HUB:VIEW is added and nothing else: least privilege (OWASP A01)
   * keeps every function behind its own grant, exactly as the API checks it.
   */
  const forUi = (held: readonly string[]) =>
    deps.enforcePermissions ? held : [...new Set([PERMISSIONS.HUB_VIEW, ...held])];

  /** Validates the Zamil session and hub access, then issues the attendance session. */
  async function signIn(req: Request, res: Response): Promise<Me> {
    const zamil = await deps.resolveZamil(req);
    deps.assertHubAccess(zamil);
    const identity = await deps.identities.findByEmployeeNumber(zamil.personNumber);
    if (!identity) {
      throw new AppError(
        'FORBIDDEN',
        `Your Zamil account (employee ${zamil.personNumber}) is not linked to an employee record in the attendance system.`,
        { reason: 'NOT_LINKED' },
      );
    }
    await deps.sessions.issue(res, {
      userId: identity.userId,
      employeeNumber: identity.employeeNumber,
      userName: identity.userName,
      abs: zamil.absoluteExpiresAt,
    });
    return toMe(identity, forUi(zamil.permissions));
  }

  router.get('/auth/me', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!req.auth) {
      // Only the exact flag; anything else keeps the plain "who am I" behaviour.
      if (req.query.sso === '1' && Object.keys(req.query).length === 1) {
        res.json(await signIn(req, res));
        return;
      }
      throw new AppError('UNAUTHENTICATED', 'Sign in to continue.');
    }
    const auth = authOf(req);
    const identity = await deps.identities.findByEmployeeNumber(auth.employeeNumber);
    if (!identity) throw new AppError('UNAUTHENTICATED', 'Your attendance profile was not found.');
    res.json(toMe(identity, forUi(req.permissions ?? [])));
  });

  router.post('/auth/sso', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await signIn(req, res));
  });

  router.post('/auth/logout', async (req, res) => {
    await deps.revokeZamil(req, res);
    deps.sessions.clear(res);
    res.status(204).end();
  });

  return router;
}
