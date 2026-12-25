// Implements: FR-SET-01 (types, audit rules, options) and FR-SET-05 (history). Every change:
// validate → write → history row, in one transaction.
import {
  COMPANY_SEGMENT_BY_BUSINESS_UNIT,
  RETIRED_OPTIONS,
  normalizeBusinessUnit,
} from '../shared/index.js';
import { recordSetupChange } from '../domain/setup-history.js';
import { EhError, fieldError } from '../expenseHub.errors.js';
import { sarIn, yn } from './dto.js';

/** A unique-key clash from the store, as a field error. */
async function friendlyUnique(work, constraint, path, message) {
  try {
    return await work();
  } catch (err) {
    const details = err instanceof EhError ? err.details : undefined;
    if (details?.constraint === constraint) throw fieldError(path, message);
    throw err;
  }
}

/** The row as it is changed: the history records exactly what was replaced. */
async function forUpdate(repo, key, label) {
  const row = await repo.getForUpdate(key);
  if (!row) throw new EhError('NOT_FOUND', `${label} not found`, { key });
  return row;
}

export class SetupService {
  deps;
  constructor(deps) {
    this.deps = deps;
  }

  // ─── Expense types ────────────────────────────────────────────────────────

  async assertAccount(r, naturalAccount) {
    const value = await r.coaValues.get({ segment: 'ACCOUNT', value: naturalAccount });
    if (!value || value.enabled !== 'Y') {
      throw fieldError(
        'naturalAccount',
        `Account ${naturalAccount} is not an enabled value in the Fusion chart of accounts`,
      );
    }
  }

  typeFields(input) {
    return {
      name: input.name,
      nameAr: input.nameAr || null,
      category: input.category,
      naturalAccount: input.naturalAccount,
      defaultLimitSar: sarIn(input.defaultLimitSar),
      limitAction: input.limitAction,
      receiptOverSar: sarIn(input.receiptOverSar),
      justificationReq: yn(input.justificationReq),
      attendeesReq: yn(input.attendeesReq),
      vatEligible: yn(input.vatEligible),
      unit: input.unit,
      unitRateSar: input.unitRateSar === null ? null : Number(input.unitRateSar).toFixed(4),
      icon: input.icon,
      sortOrder: input.sortOrder,
      isPlaceholder: yn(input.isPlaceholder),
      active: yn(input.active),
    };
  }

  createExpenseType(input, actorId) {
    return this.deps.data.withTransaction(async (r) => {
      await this.assertAccount(r, input.naturalAccount);
      const row = await friendlyUnique(
        () =>
          r.expenseTypes.insert(
            { typeCode: input.typeCode, ...this.typeFields(input) },
            { actorId },
          ),
        'eh_expense_types_code_uk',
        'typeCode',
        `The code ${input.typeCode} is already used`,
      );
      await recordSetupChange(r, 'EH_EXPENSE_TYPES', row.typeCode, actorId, null, row);
      return row;
    });
  }

  updateExpenseType(typeId, input, actorId) {
    return this.deps.data.withTransaction(async (r) => {
      const before = await forUpdate(r.expenseTypes, typeId, 'Expense type');
      await this.assertAccount(r, input.naturalAccount);
      const row = await r.expenseTypes.update(typeId, this.typeFields(input), {
        actorId,
        expectedVersion: input.version,
      });
      await recordSetupChange(r, 'EH_EXPENSE_TYPES', row.typeCode, actorId, before, row);
      return row;
    });
  }

  // ─── System options ───────────────────────────────────────────────────────

  updateOption(key, optionValue, version, actorId) {
    return this.deps.data.withTransaction(async (r) => {
      if (RETIRED_OPTIONS.includes(key.optionKey)) {
        throw new EhError('NOT_FOUND', 'System option not found', { key });
      }
      const before = await forUpdate(r.systemOptions, key, 'System option');
      const problem = validateOption(before, optionValue);
      if (problem) throw fieldError('optionValue', problem);
      const row = await r.systemOptions.update(
        key,
        { optionValue },
        { actorId, expectedVersion: version },
      );
      await recordSetupChange(
        r,
        'EH_SYSTEM_OPTIONS',
        `${key.optionKey}|${key.businessUnit}`,
        actorId,
        before,
        row,
      );
      return row;
    });
  }

  // ─── Audit rules ──────────────────────────────────────────────────────────

  updateAuditRule(code, input, actorId) {
    return this.deps.data.withTransaction(async (r) => {
      const before = await forUpdate(r.auditRules, code, 'Audit rule');
      if (code === 'TOTAL_GT' && (input.paramNumber === null || input.paramNumber < 0)) {
        throw fieldError('paramNumber', 'Enter the report total above which a report is audited');
      }
      if (code === 'RANDOM_PCT' && (input.paramNumber === null || input.paramNumber > 100)) {
        throw fieldError('paramNumber', 'Enter a percentage between 0 and 100');
      }
      if (code !== 'TOTAL_GT' && code !== 'RANDOM_PCT' && input.paramNumber !== null) {
        throw fieldError('paramNumber', 'This rule has no parameter');
      }
      // Amounts and percentages keep at most 2 decimals (NUMBER(14,2)).
      const paramNumber =
        input.paramNumber === null ? null : Math.round(input.paramNumber * 100) / 100;
      const row = await r.auditRules.update(
        code,
        { paramNumber, active: yn(input.active) },
        { actorId, expectedVersion: input.version },
      );
      await recordSetupChange(r, 'EH_AUDIT_RULES', code, actorId, before, row);
      return row;
    });
  }
}

// ─── Option validation (FR-SET-01) ──────────────────────────────────────────

const ACCOUNT_COMBINATION = /^[A-Z]{3}\.\d{3}\.\d{3}\.\d{5}\.\d{3}\.\d{6}$/;

function wholeNumber(value, min, max) {
  const n = Number(value);
  return /^\d+$/.test(value) && n >= min && n <= max
    ? null
    : `Enter a whole number from ${min} to ${max}`;
}

/** Per-key rules first, then the generic check for the value type. */
export function validateOption(row, value) {
  switch (row.optionKey) {
    case 'VAT_RATE':
      return /^\d{1,2}(\.\d{1,2})?$/.test(value) ? null : 'Enter a percentage such as 15';
    case 'RATE_STALE_DAYS':
      return wholeNumber(value, 0, 60);
    case 'TRIP_DATE_TOLERANCE_DAYS':
      return wholeNumber(value, 0, 14);
    case 'FUSION_INVOICE_DFF': {
      try {
        const parsed = JSON.parse(value);
        return parsed &&
          typeof parsed === 'object' &&
          !Array.isArray(parsed) &&
          Object.values(parsed).every((v) => typeof v === 'string')
          ? null
          : 'Enter field names and texts, e.g. {"rirNumber":"{invoiceNumber}"}';
      } catch {
        return 'Enter field names and texts, e.g. {"rirNumber":"{invoiceNumber}"}';
      }
    }
    case 'TRIP_DESTINATION_FIELD':
      // D-46: one or more columns of EH_HCM_BUSINESS_TRIPS, e.g. ATTRIBUTE3,ATTRIBUTE2.
      return /^[A-Za-z][A-Za-z0-9_]{0,29}(\s*,\s*[A-Za-z][A-Za-z0-9_]{0,29})*$/.test(value)
        ? null
        : 'Enter report column names such as ATTRIBUTE3,ATTRIBUTE2';
    case 'INVOICE_SEND_MODE':
      return value === 'MANUAL' || value === 'AUTO' ? null : 'Choose MANUAL or AUTO';
    case 'TRIP_ABSENCE_TYPES':
    case 'QUICKPAY_ELEMENTS': {
      try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) && parsed.every((v) => typeof v === 'string' && v.trim())
          ? null
          : 'Enter a list of names, e.g. ["Business Trip"]';
      } catch {
        return 'Enter a list of names, e.g. ["Business Trip"]';
      }
    }
  }
  if (row.optionKey.startsWith('ACCT_')) {
    if (!ACCOUNT_COMBINATION.test(value))
      return 'Enter a 6-segment account, e.g. IPP.001.110.21510.000.000000';
    const company = value.slice(0, 3);
    const knownCompanySegments = [...new Set(Object.values(COMPANY_SEGMENT_BY_BUSINESS_UNIT))];
    if (!knownCompanySegments.includes(company)) return 'Unknown company segment';
    if (row.businessUnit !== '*') {
      const businessUnit = normalizeBusinessUnit(row.businessUnit);
      const expectedCompanySegment = COMPANY_SEGMENT_BY_BUSINESS_UNIT[businessUnit];
      if (company !== expectedCompanySegment) {
        return `The company segment must be ${expectedCompanySegment} for this business unit`;
      }
    }
    return null;
  }
  switch (row.valueType) {
    case 'NUMBER':
      return value !== '' && Number.isFinite(Number(value)) ? null : 'Enter a number';
    case 'BOOL':
      return value === 'Y' || value === 'N' ? null : 'Choose Y or N';
    case 'JSON':
      try {
        JSON.parse(value);
        return null;
      } catch {
        return 'Enter valid JSON';
      }
    default:
      return value.trim() === '' ? 'Enter a value' : null;
  }
}
