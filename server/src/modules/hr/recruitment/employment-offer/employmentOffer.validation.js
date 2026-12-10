import Joi from 'joi';
import {
  emptySchema,
  isoDateSchema,
  positiveIdSchema,
} from '../../../../shared/validation/common.validation.js';
import { countsBodySchema } from '../../../../shared/validation/countsBody.js';
import { dbText } from '../../../../shared/validation/formText.validation.js';

/*
 * Employment Offer Form request schemas (README_employment_offer_form.md §7.1, §9).
 * NUMBER PK identifiers travel as decimal strings; legacy column spellings (line ATTRIBUTE1 =
 * comment, ATTRIBUTE2 = salary-arabic duplicate) are internal — the API payload uses the
 * README §3.2 names only. Business dates arrive as ISO 'YYYY-MM-DD' and are converted to the
 * stored 'DD-Mon-YYYY' form in the service (§3.1).
 */
const id = positiveIdSchema;
const NO_CONTROL_CHARACTERS = /^[^\p{Cc}]+$/u;
const text = (max) =>
  Joi.string().trim().max(max).pattern(NO_CONTROL_CHARACTERS).allow('').optional();
const requiredText = (max) =>
  Joi.string().trim().min(1).max(max).pattern(NO_CONTROL_CHARACTERS).required();

export const emptyQuerySchema = emptySchema;
export const emptyBodySchema = emptySchema;

export const headerIdParams = Joi.object({ headerId: id.required() });
export const offerVersionParams = headerIdParams.keys({
  versionNo: Joi.number().integer().positive().max(Number.MAX_SAFE_INTEGER).required(),
});

// §7.1 query parameters (README verbatim, page/pageSize/sortBy/sortDir).
const page = Joi.number().integer().min(1).max(100000).default(1);
const pageSize = Joi.number().integer().min(1).max(100).default(20);
// Date-only values (docs/02 §4). Joi's .isoDate() would rewrite the value into a full timestamp,
// so the YYYY-MM-DD shape and the calendar validity are checked explicitly and the original
// string is kept for the service's TO_DATE conversion.
const isoDate = isoDateSchema();
// Optional: the accept-by date saved on the offer is used when absent.
export const sendOfferBodySchema = Joi.object({ acceptByDate: isoDate.allow(null, '') });
export const salaryBandQuerySchema = Joi.object({
  reqNo: Joi.string()
    .trim()
    .pattern(/^(?=.*[1-9])[0-9]{1,38}$/)
    .required(),
});

// Business-unit ids only; labels are contradictory in the legacy views (README §8.9), so the
// API never labels them.
export const BU_VALUES = Object.freeze(['300000002689294', '300000002689307']);

export const listQuerySchema = Joi.object({
  page,
  pageSize,
  search: text(100),
  intNo: text(100),
  requisitionNo: text(100),
  division: Joi.string().valid(...BU_VALUES),
  // Lifecycle: saves write Draft, sending writes Sent, the candidate's e-mail link writes Accepted,
  // and HR's acceptance-date action writes Completed (legacy rows may still read Complete).
  status: text(30),
  dateFrom: isoDate,
  dateTo: isoDate,
  createdBy: id,
  sortBy: Joi.string()
    .valid('HEADER_ID', 'OFFER_DATE', 'EMPLOYEE_NAME', 'CREATION_DATE')
    .default('HEADER_ID'),
  sortDir: Joi.string().valid('asc', 'desc').default('desc'),
});

// The dashboard's counts: the list's filters, many filter sets per request.
export const countsBody = countsBodySchema(listQuerySchema, [
  'intNo',
  'requisitionNo',
  'division',
  'status',
  'dateFrom',
  'dateTo',
]);

// BASIC_SALARY is a NUMBER; legacy stripped commas client-side, so a comma string ("8,500")
// is accepted and normalized to a number server-side (README §9).
const salary = Joi.alternatives().try(
  Joi.number().min(0),
  Joi.string()
    .trim()
    .pattern(/^(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/)
    .custom((value, helpers) => {
      const parsed = Number(value.replaceAll(',', ''));
      if (Number.isNaN(parsed)) return helpers.error('number.base');
      return parsed;
    }, 'strip salary commas'),
);
// Live Oracle ATTRIBUTE11 is NUMBER; only decimal requisition numbers fit.
const requisitionNoValue = Joi.alternatives().try(
  Joi.string()
    .trim()
    .pattern(/^[0-9]{1,38}$/),
  Joi.number().integer().min(0),
);

const lineSchema = Joi.object({
  basicSalary: salary.optional(),
  basicSalaryAr: dbText(500),
  housingAllowance: dbText(500),
  housingAllowanceAr: dbText(500),
  transportation: dbText(500),
  transportationAr: dbText(500),
  annualVacation: dbText(500),
  annualVacationAr: dbText(500),
  ticket: dbText(500),
  ticketAr: dbText(500),
  medical: dbText(500),
  medicalAr: dbText(500),
  contractPeriod: dbText(500),
  contractPeriodAr: dbText(500),
  // Required: APPROXIMATE_STARTING_DATE is a NOT NULL DATE (README §9).
  approximateStartingDate: isoDate.required(),
  approximateStartingDateAr: dbText(100),
  // Optional: the SQL applies the hardcoded defaults from §1.2 via NVL when absent.
  probationaryPeriod: dbText(500),
  probationaryPeriodAr: dbText(500),
  comment: dbText(500, { multiline: true }),
});

/**
 * Full create/update payload (README §3.2, §9) for both POST and PUT. `status` is server-owned
 * and never accepted from this payload; `line` is a single object, required.
 */
export const writeBodySchema = Joi.object({
  offerDate: isoDate.required(),
  // Date the candidate must accept by (shown in the e-mail; the accept link expires after it).
  acceptByDate: isoDate.allow(null, ''),
  employeeName: requiredText(200),
  employeeNameAr: text(200),
  position: requiredText(200),
  division: Joi.string()
    .trim()
    .valid(...BU_VALUES)
    .required(),
  to: text(50),
  toArabic: text(50),
  applicant: text(200),
  // Stored on the linked interview assessment (INT_NO); absent leaves it unchanged.
  candidateEmail: Joi.string().trim().lowercase().email({ tlds: false }).max(240).allow('', null),
  intNo: requiredText(100),
  reqNo: requisitionNoValue.optional(),
  line: lineSchema.required(),
});

export const acceptanceBodySchema = Joi.object({
  acceptedDate: isoDate.required(),
  reason: text(1000),
});

// --- Lookup/helper query schemas (README §8) -----------------------------------------------------

export const candidatesQuerySchema = Joi.object({
  // Default false preserves legacy behaviour (README §8.1).
  excludeOffered: Joi.boolean().default(false),
});

export const allowancesQuerySchema = Joi.object({
  type: Joi.string()
    .valid('housing', 'transportation', 'contract-period', 'annual-vacation', 'medical', 'ticket')
    .required(),
});

export const numberToArabicQuerySchema = Joi.object({
  number: Joi.number().required(),
});

export const hijriDateQuerySchema = Joi.object({
  date: isoDate.required(),
});
