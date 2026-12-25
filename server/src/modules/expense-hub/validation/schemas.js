// Every request body and query of the ExpenseHub API. Category- and policy-specific rules live in
// shared/policy/engine.js; these only guard the shape, sizes and value lists.
import Joi from 'joi';
import { EXPENSE_TYPE_ICONS, SETUP_TABLES } from '../shared/constants.js';
import {
  BUSINESS_UNITS,
  COA_SEGMENTS,
  EXPENSE_CATEGORIES,
  EXPENSE_UNITS,
  INTERFACE_CODES,
  LIMIT_ACTIONS,
} from '../shared/reference.js';
import { INTEGRATION_LOG_STATUSES, REPORT_STATUSES } from '../shared/status.js';
import {
  bool,
  id,
  idList,
  isoDate,
  number,
  oneOf,
  optionalText,
  pattern,
  queryBool,
  sarAmount,
  schema,
  unitRate,
  version,
} from './request.js';

const nullable = (rule) => rule.allow(null).required();
const requiredText = (max, message) =>
  Joi.string()
    .trim()
    .required()
    .min(1)
    .max(max)
    .messages({ 'string.empty': message, 'any.required': message });
const limit = (max) => Joi.number().integer().min(1).max(max);
// ─── Expenses (API §4) ──────────────────────────────────────────────────────

const expenseFields = {
  typeId: id().required().messages({ 'any.required': 'Choose an expense type' }),
  expenseDate: isoDate().required(),
  merchant: optionalText(240),
  description: optionalText(500),
  attendees: optionalText(500),
  justification: optionalText(1000),
  amount: nullable(sarAmount()),
  currency: Joi.string()
    .pattern(/^[A-Z]{3}$/)
    .required()
    .messages({ 'string.pattern.base': 'Choose a currency' }),
  /** Mileage km (≤ 2 decimals). */
  quantity: nullable(pattern(/^\d{1,6}(\.\d{1,2})?$/, 'Enter the kilometres')),
  tripId: nullable(id()),
  quickPayId: nullable(id()),
  costCenter: optionalText(30),
  taxInvoice: bool().required(),
  receiptId: nullable(id()),
};
/** '' and null both mean "not given" and are stored as null. */
const blankToNull = (value) =>
  Object.fromEntries(Object.entries(value).map(([key, v]) => [key, v === '' ? null : v]));
const expenseObject = (extra) => Joi.object({ ...expenseFields, ...extra }).custom(blankToNull);
export const expenseInputSchema = schema(expenseObject());
export const expenseUpdateSchema = schema(expenseObject({ version: version() }));
/** Dry run (POST /expenses/validate); expenseId = the expense being edited. */
export const expenseValidateSchema = schema(expenseObject({ expenseId: id().allow(null) }));

// ─── Reports and audit (API §5, §7) ─── ───────────────────────────────────

const purpose = () => {
  const message = 'Enter the business purpose (at least 3 characters)';
  return Joi.string().trim().min(3).max(500).required().messages({
    'string.min': message,
    'string.empty': message,
    'any.required': message,
  });
};
const expenseIds = () =>
  idList().min(1).max(200).messages({ 'array.min': 'Choose at least one expense' });
export const reportCreateSchema = schema(
  Joi.object({ purpose: purpose(), expenseIds: expenseIds().required() }),
);
/** The purpose, and the full set of lines when they change. */
export const reportUpdateSchema = schema(
  Joi.object({ purpose: purpose(), expenseIds: expenseIds(), version: version() }),
);
export const reportVersionSchema = schema(Joi.object({ version: version() }));
export const reportListQuerySchema = schema(Joi.object({ status: oneOf(REPORT_STATUSES) }));
/** FR-AUD-04: 0 = disallow; never above the claimed amount; a reason is mandatory. */
export const lineAdjustSchema = schema(
  Joi.object({
    approvedAmount: sarAmount().required(),
    reason: requiredText(500, 'Enter a reason'),
  }),
);

// ─── Payables and Quick Pays (API §8) ───────────────────────────────────────

export const sendRequestSchema = schema(
  Joi.object({
    ids: idList().min(1).max(100).required().messages({ 'array.min': 'Choose at least one' }),
  }),
);
export const excludeSchema = schema(Joi.object({ reason: requiredText(500, 'Enter a reason') }));

// ─── Reference data (API §3) ────────────────────────────────────────────────

const search = () => Joi.string().trim().allow('').max(60);
export const coaQuerySchema = schema(
  Joi.object({
    segment: oneOf(COA_SEGMENTS).required(),
    q: search(),
    includeDisabled: queryBool(),
  }),
);

// ─── Setup (API §10) ────────────────────────────────────────────────────────

export const prerequisitesQuerySchema = schema(
  Joi.object({ bu: oneOf(BUSINESS_UNITS), failingOnly: queryBool() }),
);

const expenseTypeFields = {
  name: requiredText(80, 'Enter a name'),
  nameAr: Joi.string().trim().allow('').max(80).allow(null).required(),
  category: oneOf(EXPENSE_CATEGORIES).required(),
  naturalAccount: pattern(/^\d{5}$/, 'Enter the 5-digit natural account').required(),
  defaultLimitSar: nullable(sarAmount()),
  limitAction: oneOf(LIMIT_ACTIONS).required(),
  receiptOverSar: nullable(sarAmount()),
  justificationReq: bool().required(),
  attendeesReq: bool().required(),
  vatEligible: bool().required(),
  unit: nullable(oneOf(EXPENSE_UNITS)),
  unitRateSar: nullable(unitRate()),
  icon: oneOf(EXPENSE_TYPE_ICONS).required(),
  sortOrder: number().integer().min(0).max(9999).required(),
  isPlaceholder: bool().required(),
  active: bool().required(),
};
/** The form decides by category (FR-CAP-05): mileage = km × rate (D-45: no per diem). */
function checkCategory(v) {
  const problems = [];
  if (v.category === 'MILEAGE') {
    if (v.unit !== 'KM') problems.push(['unit', 'Mileage is counted in km']);
    if (!v.unitRateSar) problems.push(['unitRateSar', 'Enter the rate per km']);
  } else {
    if (v.unit !== null) problems.push(['unit', 'Standard types have no unit']);
    if (v.unitRateSar) problems.push(['unitRateSar', 'Standard types have no unit rate']);
  }
  return problems;
}
export const expenseTypeCreateSchema = schema(
  Joi.object({
    ...expenseTypeFields,
    typeCode: Joi.string()
      .trim()
      .uppercase()
      .pattern(/^[A-Z][A-Z0-9_]{1,29}$/)
      .required()
      .messages({ 'string.pattern.base': 'Use capitals, digits and _ (e.g. MEALS)' }),
  }),
  checkCategory,
);
export const expenseTypeUpdateSchema = schema(
  Joi.object({ ...expenseTypeFields, version: version() }),
  checkCategory,
);

export const systemOptionUpdateSchema = schema(
  Joi.object({
    optionValue: Joi.string().trim().allow('').max(400).required(),
    version: version(),
  }),
);

export const auditRuleUpdateSchema = schema(
  Joi.object({
    paramNumber: nullable(number().min(0).max(1_000_000)),
    active: bool().required(),
    version: version(),
  }),
);

export const setupHistoryQuerySchema = schema(
  Joi.object({ table: oneOf(SETUP_TABLES), limit: limit(500) }),
);

// ─── Integrations (API §10) and the dev Fusion simulator (D-36) ─────────────

export const integrationLogQuerySchema = schema(
  Joi.object({
    interface: oneOf(INTERFACE_CODES),
    status: oneOf(INTEGRATION_LOG_STATUSES),
    limit: limit(500),
  }),
);
export const devFailNextSchema = schema(
  Joi.object({
    target: oneOf(['createInvoice', 'getInvoice', 'findInvoices']).required(),
    httpStatus: number().valid(400, 500, 503).required(),
  }),
);
export const devAutoAdvanceSchema = schema(Joi.object({ enabled: bool().required() }));
