// Who is signed in, inside ExpenseHub: the HCM employee behind the Zamil session, and what Security
// Administration grants them, permission by permission, with the business units each one covers.
// Loaded on every request, so a changed role applies at once.
import { permissionLabel } from '../../access-control/authorization.service.js';
import { checkPrerequisites } from '../domain/prerequisites.js';
import { BUSINESS_UNITS, normalizeBusinessUnit } from '../shared/index.js';

const MODULE_CODE = 'EXPENSE_HUB';

/** The active employee with this number, or null. */
export async function loadEmployee(repos, personNumber) {
  const employee = await repos.employees.getByPersonNumber(personNumber);
  if (employee?.active !== 'Y') return null;
  return { ...employee, businessUnit: normalizeBusinessUnit(employee.businessUnit) };
}

/**
 * The EXPENSE_HUB part of a user's effective permissions:
 * `{ permissions: [key], businessUnits: { [key]: [unit] } }`. A grant without a limit covers every
 * business unit.
 */
export function hubAccess(effective) {
  const businessUnits = {};
  for (const grant of effective.filter((p) => p.moduleCode === MODULE_CODE)) {
    const limit = grant.businessUnits ?? null;
    businessUnits[permissionLabel(grant)] = Object.freeze(
      BUSINESS_UNITS.filter((unit) => limit === null || limit.includes(unit)),
    );
  }
  return {
    permissions: Object.freeze(Object.keys(businessUnits)),
    businessUnits: Object.freeze(businessUnits),
  };
}

/** GET /me: the profile the web app builds its pages and menus from. */
export function toMe(ctx, { devTools = false, managers = null } = {}) {
  const e = ctx.employee;
  return {
    user: {
      personId: ctx.personId,
      personNumber: e.personNumber,
      fullName: e.fullName,
      email: e.email,
      businessUnit: e.businessUnit,
      jobName: e.jobName,
    },
    prerequisites: checkPrerequisites(e, managers),
    permissions: [...ctx.permissions],
    businessUnits: ctx.businessUnits,
    devTools,
  };
}
