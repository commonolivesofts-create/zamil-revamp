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
