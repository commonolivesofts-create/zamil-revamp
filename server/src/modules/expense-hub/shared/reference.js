// Reference value lists shared by API, web and the DDL CHECK constraints (DRD, TRD §5).

/** Canonical BU codes used for new records and requests. */
export const BUSINESS_UNITS = ['AAP', 'PKG', 'APP'];

/** Old Fusion codes remain readable while existing rows and issued numbers are retained. */
export const LEGACY_BUSINESS_UNIT_MAP = { IPP: 'AAP', FPP: 'PKG' };

/** Normalize old stored/integration values without changing record IDs or document numbers. */
export function normalizeBusinessUnit(value) {
  const canonical = LEGACY_BUSINESS_UNIT_MAP[value] ?? value;
  if (!BUSINESS_UNITS.includes(canonical)) {
    throw new RangeError(`Unknown business unit: ${value}`);
  }
  return canonical;
}

export function legacyBusinessUnitFor(value) {
  return Object.keys(LEGACY_BUSINESS_UNIT_MAP).find(
    (legacy) => LEGACY_BUSINESS_UNIT_MAP[legacy] === value,
  );
}

export function businessUnitsMatch(left, right) {
  return left === null || right === null
    ? left === right
    : normalizeBusinessUnit(left) === normalizeBusinessUnit(right);
}

/** Existing Fusion COA company segments are independent from the renamed Fusion BU names. */
export const COMPANY_SEGMENT_BY_BUSINESS_UNIT = {
  AAP: 'IPP',
  PKG: 'FPP',
  APP: 'APP',
};

export const FUSION_BUSINESS_UNIT_NAME = {
  AAP: 'AAP BU',
  PKG: 'PKG BU',
  APP: 'APP BU',
};

/**
 * TRD §5, as changed on 2026-12-16 (hub unification, Phase 2): the roles assigned in ExpenseHub
 * are only the approval-step roles, per business unit, until Workflow Manager V2 routes the
 * approvals. What a user may do (Finance AP, administration, ...) comes from EXPENSE_HUB
 * permissions in Security Administration (permissions.ts). EMPLOYEE is implicit and never stored.
 */
export const ASSIGNABLE_ROLES = ['APPROVER_HR', 'APPROVER_FIN_MGR', 'APPROVER_CEO', 'ACCOUNTANT'];

/** D-45: no per diem category — allowances are paid by Quick Pay. */
export const EXPENSE_CATEGORIES = ['STANDARD', 'MILEAGE'];

export const EXPENSE_UNITS = ['KM'];

export const LIMIT_ACTIONS = ['WARN', 'BLOCK'];

/** D-12: Company.Location.CostCenter.Account.000.000000 (segment 5/6 names → OQ-14). */
export const COA_SEGMENTS = [
  'COMPANY',
  'LOCATION',
  'COST_CENTER',
  'ACCOUNT',
  'SEGMENT5',
  'SEGMENT6',
];

/** D-37: the CEO's own claims use their own chain. */
export const APPROVAL_CHAINS = ['STANDARD', 'CEO_CLAIMANT'];

/** D-49: SUPERVISOR_HIERARCHY = the line manager, their manager, … up to the top of HCM. */
export const APPROVER_SOURCES = ['SUPERVISOR', 'SUPERVISOR_HIERARCHY', 'ROLE'];

export const CONDITION_TYPES = ['ALWAYS', 'TOTAL_GT'];

export const AUDIT_RULE_CODES = [
  'ANY_WARNING',
  'MISSING_RECEIPT',
  'TOTAL_GT',
  'RANDOM_PCT',
  'DUPLICATE',
];

export const HISTORY_ENTITY_TYPES = ['REPORT', 'EXPENSE', 'ADVANCE', 'QUICK_PAY'];

export const RECEIPT_SOURCES = ['UPLOAD', 'EMAIL', 'MIGRATION'];

export const EXPENSE_SOURCES = ['CASH', 'CARD'];

export const REPORT_SOURCES = ['APP', 'MIGRATION'];

export const NOTIFICATION_CHANNELS = ['EMAIL', 'TEAMS', 'WHATSAPP'];

export const OPTION_VALUE_TYPES = ['NUMBER', 'STRING', 'BOOL', 'JSON'];

export const INTERFACE_CODES = [
  'INT-01',
  'INT-02',
  'INT-03',
  'INT-04',
  'INT-05a',
  'INT-05b',
  'INT-06',
  'INT-07',
  'INT-08',
  'INT-09',
];
