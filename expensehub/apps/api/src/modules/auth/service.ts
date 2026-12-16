// Implements: API §2, TRD §5 — Zamil sign-in and the dev quick-login. There are no local
// passwords: sign-in is the Zamil session (2026-12-16, supersedes D-58).
import type { MeResponse } from '@expensehub/shared';
import type { AuthContext } from '../../auth/context';
import { loadAuthContext } from '../../auth/context';
import type { SessionTimes } from '../../auth/session';
import type { AppConfig } from '../../config';
import type { DataLayer } from '../../data/ports';
import { checkPrerequisites } from '../../domain/prerequisites';
import { riyadhDate, type Clock } from '../../lib/dates';
import { AppError } from '../../lib/errors';

export interface VerifiedUser {
  userId: number;
  personId: number;
}

export class AuthService {
  constructor(
    private readonly deps: {
      data: DataLayer;
      config: AppConfig;
      clock: Clock;
    },
  ) {}

  /** Resolve a Zamil-authenticated employee to this app's active user account. */
  async ssoLogin(personNumber: string): Promise<VerifiedUser> {
    const found = await this.deps.data.read(async (r) => {
      const employee = await r.employees.getByPersonNumber(personNumber.trim());
      const user = employee ? await r.users.getByPersonId(employee.personId) : undefined;
      return employee?.active === 'Y' && user?.active === 'Y' ? user : undefined;
    });
    if (!found)
      throw new AppError(
        'FORBIDDEN',
        'No active ExpenseHub profile was found for this Zamil employee. Ask an administrator to sync the employee profile.',
      );
    return { userId: found.userId, personId: found.personId };
  }

  /** Dev only (D-33): sign in as a seeded user without a password. */
  async devLogin(personNumber: string): Promise<VerifiedUser> {
    if (!this.deps.config.auth.devQuickLogin) throw new AppError('NOT_FOUND', 'Not available');
    const user = await this.deps.data.read(async (r) => {
      const employee = await r.employees.getByPersonNumber(personNumber);
      const u = employee ? await r.users.getByPersonId(employee.personId) : undefined;
      return employee?.active === 'Y' && u?.active === 'Y' ? u : undefined;
    });
    if (!user) throw new AppError('NOT_FOUND', `No active demo user ${personNumber}`);
    return { userId: user.userId, personId: user.personId };
  }

  async context(userId: number): Promise<AuthContext> {
    const today = riyadhDate(this.deps.clock());
    const ctx = await this.deps.data.read((r) => loadAuthContext(r, userId, today));
    if (!ctx) throw new AppError('UNAUTHENTICATED', 'Please sign in.');
    return ctx;
  }

  toMe(ctx: AuthContext, session: SessionTimes): MeResponse {
    const e = ctx.employee;
    // D-37: the CEO's own claims have no line-manager step.
    const needsLineManager = !ctx.roles.some((g) => g.role === 'APPROVER_CEO');
    return {
      user: {
        userId: ctx.userId,
        personId: ctx.personId,
        personNumber: e.personNumber,
        fullName: e.fullName,
        email: e.email,
        businessUnit: e.businessUnit,
        jobName: e.jobName,
      },
      roles: ctx.roles,
      capabilities: ctx.capabilities,
      prerequisites: checkPrerequisites(e, { needsLineManager }),
      session: {
        expiresAt: session.expiresAt.toISOString(),
        absoluteExpiresAt: session.absoluteExpiresAt.toISOString(),
      },
      dev: { quickLogin: this.deps.config.auth.devQuickLogin },
      permissions: [...ctx.permissions],
      businessUnits: ctx.businessUnits,
    };
  }
}
