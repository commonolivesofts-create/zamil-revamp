// EXPENSE_HUB permission keys, granted in Security Administration (Zamil RBAC). The catalogue is
// registered from client/src/config/registry/modules/expenseHub.module.js; keep the two in step
// (permissions.test.ts checks this list against that file).
//
// A permission says WHAT a user may do. WHICH business units it covers comes from the user's
// business-unit scope in ExpenseHub (Setup → Business-unit scope). Own claims, line-manager
// approvals and approval steps (Accountant audit included) need HUB:VIEW only.

const key = <R extends string, A extends string>(resource: R, action: A) =>
  `EXPENSE_HUB.${resource}:${action}` as const;

export const PERMISSIONS = {
  HUB_VIEW: key('HUB', 'VIEW'),
  /** Every claim (reports and receipts) of the business units in the user's scope. */
  CLAIMS_VIEW: key('CLAIMS', 'VIEW'),
  FINANCE_DASHBOARD_VIEW: key('FINANCE_DASHBOARD', 'VIEW'),
  /** Send claims to Fusion Payables, retry, refresh status (business units in scope). */
  PAYABLES_MANAGE: key('PAYABLES', 'MANAGE'),
  /** Quick Pay queue and invoicing. */
  QUICK_PAYS_MANAGE: key('QUICK_PAYS', 'MANAGE'),
  /** Employee readiness (bank, line manager, default account) for business units in scope. */
  PREREQUISITES_VIEW: key('PREREQUISITES', 'VIEW'),
  /** Setup screens, the integration log and setup history, read-only. */
  SETUP_VIEW: key('SETUP', 'VIEW'),
  /** Expense types, options, approval and audit rules, approval roles, business-unit scope. */
  SETUP_MANAGE: key('SETUP', 'MANAGE'),
  INTEGRATIONS_VIEW: key('INTEGRATIONS', 'VIEW'),
  INTEGRATIONS_RUN: key('INTEGRATIONS', 'RUN'),
  /** The audit queue in the Zamil app. This app does not use it: its audit is an approval step. */
  AUDIT_MANAGE: key('AUDIT', 'MANAGE'),
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

const P = PERMISSIONS;
const FINANCE: Permission[] = [
  P.HUB_VIEW,
  P.CLAIMS_VIEW,
  P.FINANCE_DASHBOARD_VIEW,
  P.PREREQUISITES_VIEW,
  P.INTEGRATIONS_VIEW,
];

/** The ExpenseHub roles created in Security Administration (role code EXPENSE_HUB_<name>). */
export const HUB_ROLES = ['USER', 'ACCOUNTANT', 'FINANCE_AP', 'ADMIN'] as const;
export type HubRole = (typeof HUB_ROLES)[number];

/**
 * Grants of each Security Administration role
 * (server/database-changes/20261216_expensehub_roles carries these, and one more role for the
 * Zamil app's approval workflow). The dev quick login gives a demo persona the permissions of its
 * roles.
 */
export const ROLE_PERMISSIONS: Record<HubRole, readonly Permission[]> = {
  USER: [P.HUB_VIEW],
  ACCOUNTANT: [...FINANCE, P.AUDIT_MANAGE],
  FINANCE_AP: [...FINANCE, P.PAYABLES_MANAGE, P.QUICK_PAYS_MANAGE],
  ADMIN: [
    P.HUB_VIEW,
    P.PREREQUISITES_VIEW,
    P.SETUP_VIEW,
    P.SETUP_MANAGE,
    P.INTEGRATIONS_VIEW,
    P.INTEGRATIONS_RUN,
  ],
};

export const zamilRoleCode = (role: HubRole) => `EXPENSE_HUB_${role}` as const;

/** Reason sent with a 403 when the caller lacks a function permission. */
export const MISSING_PERMISSION = 'MISSING_PERMISSION';

/** True when at least one of the keys is held (deny by default). */
export function hasAnyPermission(
  held: readonly string[] | undefined,
  options: readonly string[],
): boolean {
  return !!held && options.some((p) => held.includes(p));
}

/** Permissions of the given roles, plus HUB:VIEW. */
export function permissionsOfRoles(roles: readonly HubRole[]): Permission[] {
  return [...new Set<Permission>([P.HUB_VIEW, ...roles.flatMap((r) => ROLE_PERMISSIONS[r])])];
}
