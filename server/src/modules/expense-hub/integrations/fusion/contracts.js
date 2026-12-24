// Implements: INTEGRATION §4 — the CSV / REST contracts of the inbound interfaces.
// Mock fixtures and live BIP output go through the same schemas, so a broken report fails loudly.
import {
  BUSINESS_UNITS,
  COA_SEGMENTS,
  normalizeBusinessUnit,
  parseSar,
} from '../../shared/index.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const AMOUNT = /^-?\d+(\.\d{1,2})?$/;

/** A rule failure on one column; parseRows adds the line number and the column name. */
class ColumnError extends Error {}
const fail = (message) => {
  throw new ColumnError(message);
};

// Column rules: (raw CSV text) → stored value, or a ColumnError.
const text = (v) => (typeof v === 'string' ? v.trim() : fail('expected text'));
const required = (v) => text(v) || fail('expected a value');
const optional = (v) => text(v) || null;
const matching = (regex, message) => (v) => (regex.test(text(v)) ? text(v) : fail(message));
const among = (values) => (v) =>
  values.includes(v) ? v : fail(`expected one of ${values.join(', ')}`);
const orNull = (rule) => (v) => (text(v) === '' ? null : rule(v));
const flag = among(['Y', 'N']);
const isoDate = matching(ISO_DATE, 'expected YYYY-MM-DD');
const optionalIsoDate = orNull(isoDate);
const isFusionId = (s) => /^\d{1,18}$/.test(s) && Number.isSafeInteger(Number(s));
const fusionId = (v) => (isFusionId(text(v)) ? Number(text(v)) : fail('expected a Fusion id'));
const optionalFusionId = orNull(fusionId);
const sar = (v) => parseSar(matching(AMOUNT, 'expected an amount with ≤ 2 decimals')(v));
const currency = matching(/^.{3}$/, 'expected a currency code');

// Fusion may still return the retired codes during the staged cutover. Normalize them at the
// integration boundary; all downstream code and new writes use the canonical codes.
function fusionBusinessUnit(v) {
  try {
    return among(BUSINESS_UNITS)(normalizeBusinessUnit(v));
  } catch {
    return fail(`expected one of ${BUSINESS_UNITS.join(', ')}`);
  }
}

/** Column rules → the same { success, data | issues } result for every contract. */
function columns(rules) {
  return {
    safeParse(row) {
      const data = {};
      const issues = [];
      for (const [name, rule] of Object.entries(rules)) {
        try {
          data[name] = rule(row?.[name]);
        } catch (error) {
          if (!(error instanceof ColumnError)) throw error;
          issues.push({ path: name, message: error.message });
        }
      }
      return issues.length ? { success: false, issues } : { success: true, data };
    },
  };
}

/** INT-01/02/03 — EH_HCM_EMPLOYEES. */
export const hcmEmployeeCsv = columns({
  PERSON_ID: fusionId,
  PERSON_NUMBER: required,
  FULL_NAME: required,
  EMAIL: optional,
  MOBILE: optional,
  ASSIGNMENT_ID: optionalFusionId,
  BU_CODE: fusionBusinessUnit,
  JOB_NAME: optional,
  LOCATION_CODE: optional,
  SUPERVISOR_PERSON_ID: optionalFusionId,
  DEFAULT_EXPENSE_ACCOUNT: optional,
  ACTIVE_FLAG: flag,
});

/** INT-07 — EH_AP_EMPLOYEE_PAYEES (flags only, never bank details). */
export const apPayeeCsv = columns({
  PERSON_ID: fusionId,
  SUPPLIER_NUMBER: optional,
  SUPPLIER_SITE: optional,
  BU_CODE: fusionBusinessUnit,
  SITE_ACTIVE_FLAG: flag,
  HAS_ACTIVE_BANK_FLAG: flag,
});

/** INT-04 — EH_GL_SEGMENT_VALUES. */
export const glSegmentValueCsv = columns({
  SEGMENT: among(COA_SEGMENTS),
  VALUE: required,
  DESCRIPTION: text,
  ENABLED_FLAG: flag,
  START_DATE: optionalIsoDate,
  END_DATE: optionalIsoDate,
});

/**
 * INT-05a — EH_HCM_BUSINESS_TRIPS. D-46: the report also returns every field of the business
 * leave request (ATTRIBUTE1…, ABSENCE_REASON, COMMENTS); the sync copies the one named by the
 * option TRIP_DESTINATION_FIELD into DESTINATION. Other extra columns are ignored.
 */
export const businessTripCsv = columns({
  ABSENCE_ENTRY_ID: fusionId,
  PERSON_ID: fusionId,
  ABSENCE_TYPE: required,
  START_DATE: isoDate,
  END_DATE: isoDate,
  DURATION_DAYS: (v) => Number(matching(/^\d+(\.\d)?$/, 'expected days')(v)),
  DESTINATION: (v) => (v === undefined ? null : optional(v)),
  APPROVAL_STATUS: required,
});

/** INT-05b — EH_PAY_QUICK_PAYS. */
export const quickPayCsv = columns({
  PAYROLL_ACTION_ID: fusionId,
  RUN_RESULT_ID: fusionId,
  PERSON_ID: fusionId,
  ELEMENT_NAME: required,
  PAY_VALUE: sar,
  EFFECTIVE_DATE: isoDate,
  BU_CODE: fusionBusinessUnit,
});

/** INT-09 — EH_AP_INVOICE_PAYMENTS [VERIFY source: AP_INVOICE_PAYMENTS_ALL / AP_CHECKS_ALL]. */
export const invoicePaymentCsv = columns({
  INVOICE_ID: fusionId,
  PAYMENT_NUMBER: required,
  PAYMENT_DATE: isoDate,
  AMOUNT: sar,
  STATUS: required,
});

/** INT-06 — BIP EH_GL_DAILY_RATES (live: the REST resource cannot be filtered in the pod). */
export const glDailyRateCsv = columns({
  FROM_CURRENCY: currency,
  TO_CURRENCY: currency,
  RATE_TYPE: required,
  RATE_DATE: isoDate,
  RATE: matching(/^\d+(\.\d{1,8})?$/, 'expected a rate with ≤ 8 decimals'),
});

/** INT-06 — REST currencyRates [VERIFY attribute names, INTEGRATION §4]. */
const rateItem = columns({
  FromCurrency: currency,
  ToCurrency: currency,
  UserConversionType: required,
  ConversionDate: isoDate,
  ConversionRate: (v) => (typeof v === 'number' && v > 0 ? v : fail('expected a positive rate')),
});
export const currencyRatesResponse = {
  safeParse(body) {
    if (!Array.isArray(body?.items)) {
      return { success: false, issues: [{ path: 'items', message: 'expected a list' }] };
    }
    const results = body.items.map((item) => rateItem.safeParse(item));
    const issues = results.flatMap((r, i) =>
      r.success ? [] : r.issues.map((x) => ({ ...x, path: `items.${i}.${x.path}` })),
    );
    return issues.length
      ? { success: false, issues }
      : { success: true, data: { items: results.map((r) => r.data), hasMore: body.hasMore } };
  },
};

export class ContractError extends Error {
  source;
  issues;
  constructor(source, issues) {
    super(`${source} does not match its contract:\n  - ${issues.join('\n  - ')}`);
    this.source = source;
    this.issues = issues;
    this.name = 'ContractError';
  }
}

/** Validates every CSV row; reports file line numbers (header = line 1). */
export function parseRows(schema, rows, source) {
  const out = [];
  const issues = [];
  rows.forEach((row, index) => {
    const result = schema.safeParse(row);
    if (result.success) out.push(result.data);
    else {
      for (const issue of result.issues) {
        issues.push(`line ${index + 2} ${issue.path}: ${issue.message}`);
      }
    }
  });
  if (issues.length > 0) throw new ContractError(source, issues);
  return out;
}
