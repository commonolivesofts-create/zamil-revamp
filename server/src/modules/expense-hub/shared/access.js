// Implements: TRD §5 roles, PRD §2. Capabilities = the approval routing the signed-in user takes
// part in (line manager, approval-step roles). Functions are EXPENSE_HUB permissions
// (permissions.ts). UI-UX §3: no role switcher.
import { ASSIGNABLE_ROLES } from './reference.js';

/** EMPLOYEE is implicit; LINE_MANAGER comes from the HCM hierarchy (has active reports). */
export const CAPABILITIES = ['EMPLOYEE', 'LINE_MANAGER', ...ASSIGNABLE_ROLES];

/** Roles that hold approval steps (OQ-01 / OQ-03 proposal: the Accountant step is one). */
export const APPROVER_ROLES = ['APPROVER_HR', 'APPROVER_FIN_MGR', 'APPROVER_CEO', 'ACCOUNTANT'];

export function deriveCapabilities(roles, isLineManager) {
  const caps = new Set(['EMPLOYEE']);
  if (isLineManager) caps.add('LINE_MANAGER');
  for (const { role } of roles) caps.add(role);
  return CAPABILITIES.filter((c) => caps.has(c));
}

export function isApprover(capabilities) {
  return (
    capabilities.includes('LINE_MANAGER') ||
    APPROVER_ROLES.some((role) => capabilities.includes(role))
  );
}

export function hasAnyCapability(capabilities, required) {
  return required.some((c) => capabilities.includes(c));
}
