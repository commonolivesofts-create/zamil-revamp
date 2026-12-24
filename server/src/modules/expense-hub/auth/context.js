// Who is signed in, inside ExpenseHub: the HCM employee behind the Zamil session, the approval
// roles that route steps to them, the capabilities those give, and their business-unit scope.
// Loaded on every request, so changes in Setup apply at once. EXPENSE_HUB permissions come from
// Security Administration (expenseHub.actor.js adds them).
import { checkPrerequisites } from '../domain/prerequisites.js';
import {
  ASSIGNABLE_ROLES,
  BUSINESS_UNITS,
  businessUnitsMatch,
  deriveCapabilities,
  normalizeBusinessUnit,
} from '../shared/index.js';

/** Context of an active employee, or null. Permissions start empty. */
export async function loadAuthContext(repos, personNumber, today) {
  const stored = await repos.employees.getByPersonNumber(personNumber);
  if (!stored || stored.active !== 'Y') return null;
  const { personId } = stored;
  const employee = { ...stored, businessUnit: normalizeBusinessUnit(stored.businessUnit) };

  const roles = (await repos.roleAssignments.listByPerson(personId))
    .filter((a) => a.startDate <= today && (a.endDate === null || a.endDate >= today))
    // Rows of retired function roles are ignored.
    .filter((a) => ASSIGNABLE_ROLES.includes(a.roleCode))
    .map((a) => ({
      role: a.roleCode,
      businessUnit: a.businessUnit === null ? null : normalizeBusinessUnit(a.businessUnit),
      isBackup: a.isBackup === 'Y',
    }));
  const isLineManager = (await repos.employees.listBySupervisor(personId)).some(
    (e) => e.active === 'Y',
  );
  const scope = await repos.buScopes.listByPerson(personId);
  const businessUnits = scope.some((s) => s.businessUnit === null)
    ? [...BUSINESS_UNITS]
    : BUSINESS_UNITS.filter((bu) => scope.some((s) => businessUnitsMatch(s.businessUnit, bu)));

  return {
    personId,
    employee,
    roles,
    isLineManager,
    capabilities: deriveCapabilities(roles, isLineManager),
    businessUnits,
    permissions: [],
  };
}

/** GET /me: the profile the web app builds its pages and menus from. */
export function toMe(ctx, { devTools = false } = {}) {
  const e = ctx.employee;
  // D-37: the CEO's own claims have no line-manager step.
  const needsLineManager = !ctx.roles.some((g) => g.role === 'APPROVER_CEO');
  return {
    user: {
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
    permissions: [...ctx.permissions],
    businessUnits: ctx.businessUnits,
    devTools,
  };
}
