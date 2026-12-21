// Who is signed in: user + HCM employee + approval-role grants + capabilities + business-unit
// scope, loaded from the repositories on every request (changes apply at once), and the
// EXPENSE_HUB permissions the session middleware adds (Security Administration).
import {
  ASSIGNABLE_ROLES,
  BUSINESS_UNITS,
  deriveCapabilities,
  normalizeBusinessUnit,
  businessUnitsMatch,
  type BusinessUnit,
  type Capability,
  type RoleGrant,
} from '@expensehub/shared';
import type { EmployeeRow, IsoDate } from '../data/entities';
import type { Repos } from '../data/ports';
import type { SessionTimes } from './session';

export interface AuthContext {
  userId: number;
  personId: number;
  employee: EmployeeRow;
  /** Approval-step roles held in ExpenseHub (routing only). */
  roles: RoleGrant[];
  isLineManager: boolean;
  capabilities: Capability[];
  /** Business units the user's Finance and setup permissions cover. */
  businessUnits: BusinessUnit[];
  session?: SessionTimes;
  /** Effective EXPENSE_HUB permission keys (set by the session middleware). */
  permissions: readonly string[];
}

declare module 'express-serve-static-core' {
  interface Request {
    /** Set by the authenticate middleware for a valid session. */
    auth?: AuthContext;
  }
}

/** Active user of an active employee, or null. Permissions start empty. */
export async function loadAuthContext(
  repos: Repos,
  userId: number,
  today: IsoDate,
): Promise<AuthContext | null> {
  const user = await repos.users.get(userId);
  if (!user || user.active !== 'Y') return null;
  const storedEmployee = await repos.employees.get(user.personId);
  if (!storedEmployee || storedEmployee.active !== 'Y') return null;
  const employee = {
    ...storedEmployee,
    businessUnit: normalizeBusinessUnit(storedEmployee.businessUnit),
  };

  const roles: RoleGrant[] = (await repos.roleAssignments.listByPerson(user.personId))
    .filter((a) => a.startDate <= today && (a.endDate === null || a.endDate >= today))
    // Rows of the retired function roles (old dev data) are ignored.
    .filter((a) => (ASSIGNABLE_ROLES as readonly string[]).includes(a.roleCode))
    .map((a) => ({
      role: a.roleCode,
      businessUnit: a.businessUnit === null ? null : normalizeBusinessUnit(a.businessUnit),
      isBackup: a.isBackup === 'Y',
    }));

  const isLineManager = (await repos.employees.listBySupervisor(user.personId)).some(
    (e) => e.active === 'Y',
  );

  const scope = await repos.buScopes.listByPerson(user.personId);
  const businessUnits = scope.some((s) => s.businessUnit === null)
    ? [...BUSINESS_UNITS]
    : BUSINESS_UNITS.filter((bu) => scope.some((s) => businessUnitsMatch(s.businessUnit, bu)));

  return {
    userId: user.userId,
    personId: user.personId,
    employee,
    roles,
    isLineManager,
    capabilities: deriveCapabilities(roles, isLineManager),
    businessUnits,
    permissions: [],
  };
}
