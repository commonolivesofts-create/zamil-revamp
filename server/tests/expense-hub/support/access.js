// What the demo people may do. At runtime this comes from Security Administration; the roles and
// their ExpenseHub permissions are those of database-changes/20261216_expensehub_roles.
import { DEMO_USERS } from '../../../src/modules/expense-hub/data/seed/demo-users.js';
import { PERMISSIONS as P } from '../../../src/modules/expense-hub/shared/index.js';

const FINANCE = [
  P.HUB_VIEW,
  P.CLAIMS_VIEW,
  P.FINANCE_DASHBOARD_VIEW,
  P.PREREQUISITES_VIEW,
  P.INTEGRATIONS_VIEW,
];

export const ROLE_GRANTS = Object.freeze({
  EXPENSE_HUB_USER: [P.HUB_VIEW],
  EXPENSE_HUB_FIN_APPROVER: [P.HUB_VIEW],
  EXPENSE_HUB_ACCOUNTANT: [...FINANCE, P.AUDIT_MANAGE],
  EXPENSE_HUB_FINANCE_AP: [...FINANCE, P.PAYABLES_MANAGE, P.QUICK_PAYS_MANAGE],
  EXPENSE_HUB_ADMIN: [
    P.HUB_VIEW,
    P.PREREQUISITES_VIEW,
    P.SETUP_VIEW,
    P.SETUP_MANAGE,
    P.INTEGRATIONS_VIEW,
    P.INTEGRATIONS_RUN,
  ],
});

/** Demo person → role → business units (null = every unit). Everyone else only has the user role. */
const ASSIGNED = {
  1002: { EXPENSE_HUB_FIN_APPROVER: null },
  1005: { EXPENSE_HUB_ACCOUNTANT: ['AAP', 'APP'] },
  1006: { EXPENSE_HUB_ACCOUNTANT: ['PKG'] },
  1007: { EXPENSE_HUB_FINANCE_AP: null },
  1009: { EXPENSE_HUB_ADMIN: null },
};

export const rolesOf = (personNumber) => ({
  EXPENSE_HUB_USER: null,
  ...ASSIGNED[personNumber],
});

/** `keys` as the main authorization service returns them. */
export const grantRows = (keys, businessUnits = null) =>
  keys.map((key) => {
    const [resource, actionCode] = key.split(':');
    const [moduleCode, resourceCode] = resource.split('.');
    return { moduleCode, resourceCode, actionCode, businessUnits };
  });

/** One demo person's permissions; the units of two roles that grant the same one add up. */
export function grantsOf(personNumber) {
  if (!DEMO_USERS.some((d) => d.personNumber === personNumber)) return [];
  const units = new Map();
  for (const [role, limit] of Object.entries(rolesOf(personNumber))) {
    for (const key of ROLE_GRANTS[role]) {
      const held = units.get(key);
      units.set(key, held === null || limit === null ? null : [...(held ?? []), ...limit]);
    }
  }
  return [...units].flatMap(([key, limit]) => grantRows([key], limit));
}

const keyOf = (g) => `${g.moduleCode}.${g.resourceCode}:${g.actionCode}`;

/** The main authorization service for the demo people; their user id is their employee number. */
export function demoAuthorization(grants = grantsOf) {
  return {
    effectivePermissions: async (userId) => grants(userId),
    async permissionHolders(keys) {
      return DEMO_USERS.flatMap(({ personNumber }) =>
        grants(personNumber)
          .filter((g) => keys.includes(keyOf(g)))
          .map((g) => ({
            permission: keyOf(g),
            employeeNumber: personNumber,
            userId: personNumber,
            businessUnits: g.businessUnits,
          })),
      );
    },
  };
}
