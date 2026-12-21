// Implements: API §2 auth endpoints, TRD §13 sign-in rate limit (10/min/IP). Sign-in is the
// Zamil session; the dev quick login exists only when enabled (D-33, never in production).
import {
  ASSIGNABLE_ROLES,
  devLoginRequestSchema,
  normalizeBusinessUnit,
  type DevUsersResponse,
} from '@expensehub/shared';
import { Router, type Request, type RequestHandler } from 'express';
import type { ZamilClient } from '@zamil/hub-kit/zamil';
import { rateLimit } from 'express-rate-limit';
import { effectivePermissions, quickPermissions } from '../../auth/middleware';
import { authOf, requireAuth } from '../../auth/rbac';
import { QUICK_SESSION, SSO_SESSION, type SessionService } from '../../auth/session';
import type { AppConfig } from '../../config';
import type { DataLayer } from '../../data/ports';
import { DEMO_USERS } from '../../data/seed/demo-users';
import { AppError } from '../../lib/errors';
import type { AuthService } from './service';

export interface AuthRouteDeps {
  config: AppConfig;
  data: DataLayer;
  auth: AuthService;
  sessions: SessionService;
  zamil: ZamilClient;
}

function limiter(): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(new AppError('RATE_LIMITED', 'Too many attempts. Wait a minute and try again.')),
  });
}

export function authRoutes({ config, data, auth, sessions, zamil }: AuthRouteDeps): Router {
  const router = Router();
  const signInLimit = limiter();

  /** Issues the session cookie and answers with /auth/me. */
  async function signIn(
    res: Parameters<RequestHandler>[1],
    userId: number,
    sessionOptions: { ph: string; abs?: number; provider?: 'zamil' },
    permissions: (personNumber: string) => readonly string[],
  ) {
    const base = await auth.context(userId);
    const ctx = { ...base, permissions: permissions(base.employee.personNumber) };
    const session = await sessions.issue(res, {
      userId,
      personId: ctx.personId,
      ...sessionOptions,
    });
    res.json(auth.toMe(ctx, session));
  }

  /** Zamil SSO: validates the Zamil session and EXPENSE_HUB.HUB:VIEW, then issues the session. */
  async function zamilSignIn(req: Request, res: Parameters<RequestHandler>[1]) {
    res.set('Cache-Control', 'no-store');
    const identity = await zamil.resolve(req);
    zamil.assertHubAccess(identity);
    const verified = await auth.ssoLogin(identity.personNumber);
    req.log.info({ provider: 'zamil' }, 'signed in through host SSO');
    await signIn(
      res,
      verified.userId,
      { ph: SSO_SESSION, abs: identity.absoluteExpiresAt, provider: 'zamil' },
      () => effectivePermissions(zamil, identity.permissions),
    );
  }

  router.post('/auth/sso', signInLimit, async (req, res) => {
    await zamilSignIn(req, res);
  });

  router.post('/auth/logout', async (req, res) => {
    await zamil.revoke(req, res);
    sessions.clear(res);
    res.json({ ok: true });
  });

  // ?sso=1 (exactly) on a fresh visit also signs in from the Zamil session: one round trip.
  router.get('/auth/me', async (req, res, next) => {
    if (!req.auth && req.query.sso === '1' && Object.keys(req.query).length === 1) {
      // Same sign-in limit as POST /auth/sso (rate-limit authentication endpoints): this path
      // also calls Zamil and issues a session.
      signInLimit(req, res, (error?: unknown) => {
        if (error) return next(error);
        zamilSignIn(req, res).catch(next);
      });
      return;
    }
    requireAuth(req, res, (error?: unknown) => {
      if (error) return next(error);
      const ctx = authOf(req);
      res.set('Cache-Control', 'no-store').json(auth.toMe(ctx, ctx.session!));
    });
  });

  // D-33 dev quick-login: the routes do not exist unless enabled (never in production).
  if (config.auth.devQuickLogin) {
    router.get('/auth/dev-users', async (_req, res) => {
      const users = await data.read(async (r) => {
        const out: DevUsersResponse['users'] = [];
        for (const demo of DEMO_USERS) {
          const e = await r.employees.getByPersonNumber(demo.personNumber);
          if (!e || e.active !== 'Y') continue;
          out.push({
            personNumber: demo.personNumber,
            fullName: e.fullName,
            persona: demo.persona,
            scenario: demo.scenario,
            businessUnit: normalizeBusinessUnit(e.businessUnit),
            jobName: e.jobName,
          });
        }
        if (out.length > 0) return out;
        // D-50 live data: no demo people — list everyone who holds an approval role. Functions
        // come from Security Administration, so these sign in with self-service and approvals.
        const roles = new Map<number, string[]>();
        for (const role of ASSIGNABLE_ROLES) {
          for (const a of await r.roleAssignments.listByRole(role)) {
            roles.set(a.personId, [...(roles.get(a.personId) ?? []), role]);
          }
        }
        for (const [personId, held] of roles) {
          const e = await r.employees.get(personId);
          if (!e || e.active !== 'Y') continue;
          out.push({
            personNumber: e.personNumber,
            fullName: e.fullName,
            persona: held.map((x) => x.replace(/_/g, ' ').toLowerCase()).join(', '),
            scenario: 'Approval roles only; functions are granted in Security Administration',
            businessUnit: normalizeBusinessUnit(e.businessUnit),
            jobName: e.jobName,
          });
        }
        return out.sort((a, b) => a.fullName.localeCompare(b.fullName));
      });
      const body: DevUsersResponse = { users };
      res.json(body);
    });

    router.post('/auth/dev-login', async (req, res) => {
      const { personNumber } = devLoginRequestSchema.parse(req.body);
      const verified = await auth.devLogin(personNumber);
      req.log.info({ personId: verified.personId }, 'dev quick-login');
      await signIn(res, verified.userId, { ph: QUICK_SESSION }, quickPermissions);
    });
  }

  return router;
}
