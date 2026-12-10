import Joi from 'joi';
import {
  emptySchema,
  isoDateSchema,
  positiveIdSchema,
} from '../../../../shared/validation/common.validation.js';
import { countsBodySchema } from '../../../../shared/validation/countsBody.js';
import { dbText } from '../../../../shared/validation/formText.validation.js';

const id = positiveIdSchema;
const NO_CONTROL_CHARACTERS = /^[^\p{Cc}]+$/u;
const text = (max) =>
  Joi.string().trim().max(max).pattern(NO_CONTROL_CHARACTERS).allow('').optional();
const requiredText = (max) =>
  Joi.string().trim().min(1).max(max).pattern(NO_CONTROL_CHARACTERS).required();
const page = Joi.number().integer().min(1).max(100000).default(1);
const pageSize = Joi.number().integer().min(1).max(100).default(20);
const isoDate = isoDateSchema();

export const FORM_TYPES = Object.freeze([
  'Workers_Technicians',
  'Trainee',
  'Engineers_Staff',
  'Department_Managers',
  'Supervisors_and_Foremens',
]);

// REQUEST_STATUS values the legacy form writes (insert, then Probation_Model::updateRequestStatus).
export const REQUEST_STATUSES = Object.freeze(['DRAFT', 'INPROCESS', 'APPROVED', 'REJECTED']);

export const emptyQuerySchema = emptySchema;
export const emptyBodySchema = emptySchema;
export const headerIdParams = Joi.object({ headerId: id.required() });
export const employeesQuerySchema = Joi.object({ search: text(100) });
export const employeeDetailsQuerySchema = Joi.object({ empName: requiredText(200) });
// New-hire journey: evaluations coming due, and the prefill of one new hire.
export const dueQuerySchema = Joi.object({
  withinDays: Joi.number().integer().min(0).max(365).default(30),
});
export const newHireQuerySchema = Joi.object({
  empNo: Joi.string()
    .pattern(/^\d{1,15}$/)
    .required(),
});
export const criteriaQuerySchema = Joi.object({
  formType: Joi.string()
    .valid(...FORM_TYPES)
    .required(),
});

export const listQuerySchema = Joi.object({
  page,
  pageSize,
  search: text(100),
  requestStatus: Joi.string().valid(...REQUEST_STATUSES),
  formType: Joi.string().valid(...FORM_TYPES),
  empNumber: text(50),
  department: text(200),
  dateFrom: isoDate,
  dateTo: isoDate,
  sortBy: Joi.string()
    .valid('HEADER_ID', 'CREATED_AT', 'EMP_NAME', 'TOTAL_RATING')
    .default('HEADER_ID'),
  // The authoritative PAF spec and existing HR modules call this sortDir.
  sortDir: Joi.string().valid('asc', 'desc').default('desc'),
});

// The dashboard's counts: the list's filters, many filter sets per request.
export const countsBody = countsBodySchema(listQuerySchema, [
  'requestStatus',
  'formType',
  'empNumber',
  'department',
  'dateFrom',
  'dateTo',
]);

// Every probation text column is VARCHAR2(500) (TEST dictionary).
const COLUMN = 500;
const rating = Joi.number().integer().valid(1, 2, 3, 4, 5);
// Values the server takes from elsewhere (employee master, criteria of the form type, session, the
// ratings) or that the legacy form never sends: accepted from older clients, then discarded.
const ignored = Joi.any().strip();
const IGNORED_HEADER = Object.freeze({
  evaluationPeriod: ignored,
  empId: ignored,
  grade: ignored,
  employeeName: ignored,
  jobTitle: ignored,
  department: ignored,
  totalRating: ignored,
  evaluationResult: ignored,
});

/**
 * The legacy create form (probation.php): form type, employee, joining date (prf_date, an editable
 * input filled with the employee's joining date) and the evaluation period are entered; Comments
 * and Suggestion are read only until the first save; each criterion of the form type takes an
 * optional 1–5 rating (blank is stored as 0). Criterion texts come from the form type.
 */
export const createBodySchema = Joi.object({
  ...IGNORED_HEADER,
  formType: Joi.string()
    .valid(...FORM_TYPES)
    .required(),
  employeeNumber: requiredText(50),
  formDate: isoDate,
  fromDate: isoDate.required(),
  toDate: isoDate.required(),
  comment: ignored,
  comments: ignored,
  lines: Joi.array()
    .items(Joi.object({ rating: rating.optional(), param: ignored, paramAr: ignored }))
    .max(20)
    .default([]),
})
  .custom((value, helpers) => {
    if (value.toDate < value.fromDate) return helpers.error('date.order');
    return value;
  })
  .messages({ 'date.order': 'toDate must be on or after fromDate' });

/**
 * The legacy edit form (prf_uplines.php) saves only Comments, Suggestion and the ratings, and
 * requires all of them; the other header fields are shown but not saved.
 */
export const updateBodySchema = Joi.object({
  ...IGNORED_HEADER,
  formType: ignored,
  employeeNumber: ignored,
  formDate: ignored,
  fromDate: ignored,
  toDate: ignored,
  comment: dbText(COLUMN, { required: true, multiline: true }),
  comments: dbText(COLUMN, { required: true, multiline: true }),
  lines: Joi.array()
    .items(
      Joi.object({
        lineId: id.required(),
        rating: rating.required(),
        param: ignored,
        paramAr: ignored,
      }),
    )
    .max(20)
    .unique('lineId')
    .required(),
});
