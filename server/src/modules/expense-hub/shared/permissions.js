// EXPENSE_HUB permission keys, granted in Security Administration (Zamil RBAC). The catalogue is
// registered from client/src/config/registry/modules/expenseHub.module.js; keep the two in step
// (tests/expense-hub/shared-permissions.test.js checks this list against that file).
//
// A permission says WHAT a user may do; the role assignment says for WHICH business units. Own
// claims need HUB:VIEW only, and so does deciding a claim as an approver (Workflow Manager V2).

const key = (resource, action) => `EXPENSE_HUB.${resource}:${action}`;

export const PERMISSIONS = {
  HUB_VIEW: key('HUB', 'VIEW'),
  /** Every claim (reports and receipts) of the business units covered. */
  CLAIMS_VIEW: key('CLAIMS', 'VIEW'),
  /** The expense audit: queue, receipt check, line adjustments. */
  AUDIT_MANAGE: key('AUDIT', 'MANAGE'),
  FINANCE_DASHBOARD_VIEW: key('FINANCE_DASHBOARD', 'VIEW'),
  /** Send claims to Fusion Payables, retry, refresh status. */
  PAYABLES_MANAGE: key('PAYABLES', 'MANAGE'),
  /** Quick Pay queue and invoicing. */
  QUICK_PAYS_MANAGE: key('QUICK_PAYS', 'MANAGE'),
  /** Employee readiness (assignment, bank, default account). */
  PREREQUISITES_VIEW: key('PREREQUISITES', 'VIEW'),
  /** Setup screens, the integration log and setup history, read-only. */
  SETUP_VIEW: key('SETUP', 'VIEW'),
  /** Expense types, options and audit rules. */
  SETUP_MANAGE: key('SETUP', 'MANAGE'),
  INTEGRATIONS_VIEW: key('INTEGRATIONS', 'VIEW'),
  INTEGRATIONS_RUN: key('INTEGRATIONS', 'RUN'),
};

/** Reason sent with a 403 when the caller lacks a function permission. */
export const MISSING_PERMISSION = 'MISSING_PERMISSION';

/** True when at least one of the keys is held (deny by default). */
export function hasAnyPermission(held, options) {
  return !!held && options.some((p) => held.includes(p));
}
