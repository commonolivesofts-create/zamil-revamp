import Joi from 'joi';
import { dbText } from '../../../../shared/validation/formText.validation.js';
import { countsBodySchema } from '../../../../shared/validation/countsBody.js';

/*
 * Personal Requisition Form request schemas (README_personal_requisition_form.md §3.2, §7.1, §9).
 * NUMBER(19,0) identifiers travel as decimal strings; legacy DB column spellings and enums
 * (REASON_OF_REQ values, GCC_EXP/WORK_EXP ranges, ATTRIBUTE1 ticket values) are kept because
 * renaming requires a DB migration (README §10.9). `requestDate` exists only on insert: update
 * never touches REQUEST_DATE (README §5.1), so it is rejected there as an unknown field.
 */
const id = Joi.string().pattern(/^[1-9][0-9]{0,18}$/);
const nullableId = Joi.string()
  .pattern(/^[0-9]{1,19}$/)
  .allow('')
  .optional();
const NO_CONTROL_CHARACTERS = /^[^\p{Cc}]+$/u;
const text = (max) =>
  Joi.string().trim().max(max).pattern(NO_CONTROL_CHARACTERS).allow('').allow(null).optional();
const requiredText = (max) =>
  Joi.string().trim().min(1).max(max).pattern(NO_CONTROL_CHARACTERS).required();
const date = Joi.string().isoDate();
const yn = Joi.string().valid('Y', 'N');
const experienceRange = Joi.string().valid('0 - 2', '2 - 5', '5 - 10', '> 10');
const positiveMoney = Joi.number()
  .positive()
  .custom((value, helpers) =>
    Math.abs(value * 100 - Math.round(value * 100)) < 1e-8
      ? value
      : helpers.error('number.precision', { limit: 2 }),
  )
  .messages({
    'number.positive': '{{#label}} must be greater than 0',
    'number.precision': '{{#label}} must have no more than {{#limit}} decimal places',
  });
const remarkText = dbText(1000, { multiline: true })
  .custom((value, helpers) => {
    if (value && [...value.replace(/\s/gu, '')].length < 4)
      return helpers.error('remark.minCharacters', { limit: 4 });
    return value;
  })
  .messages({
    'remark.minCharacters': '{{#label}} must contain at least 4 non-whitespace characters',
  });

export const emptyQuerySchema = Joi.object({});
export const emptyBodySchema = Joi.object({});

export const requisitionIdParams = Joi.object({ requisitionId: id.required() });
export const attachmentParams = Joi.object({
  requisitionId: id.required(),
  attachmentId: id.required(),
});

// README §9 validation rules shared by insert and update.
const writeFields = {
  jobId: nullableId.required(),
  jobName: dbText(150, { required: true }),
  deptId: nullableId.required(),
  deptName: dbText(150, { required: true }),
  sectionId: dbText(150, { required: true }),
  sectionName: dbText(150, { required: true }),
  dateNeeded: date.required(),
  reasonOfReq: Joi.string().valid('Replacement', 'Addition').required(),
  replacementFor: Joi.when('reasonOfReq', {
    is: Joi.string().valid('Replacement'),
    then: dbText(1000, { required: true }),
    otherwise: dbText(1000),
  }),
  reason: Joi.when('reasonOfReq', {
    is: Joi.string().valid('Addition'),
    then: dbText(1000, { required: true, multiline: true }),
    otherwise: dbText(1000, { multiline: true }),
  }),
  budgeted: yn.default('N'),
  budgetedSal: Joi.when('budgeted', {
    is: 'Y',
    then: positiveMoney.required(),
    otherwise: Joi.number().min(0).empty('').default(0),
  }),
  highSchool: yn.default('N'),
  diploma: yn.default('N'),
  higherDiploma: yn.default('N'),
  degree: yn.default('N'),
  masterDegree: yn.default('N'),
  gccExp: experienceRange.default('0 - 2'),
  workExp: experienceRange.default('0 - 2'),
  skills: dbText(2000),
  other: dbText(2000, { multiline: true }),
  remark: remarkText,
  totalPackage: Joi.number().min(0).allow(null).optional(),
};

export const createBodySchema = Joi.object({
  requestDate: date.required(),
  ...writeFields,
});

export const updateBodySchema = Joi.object({ ...writeFields });

export const recruitmentActionSchema = Joi.object({
  action: Joi.string().valid('hold', 'cancel', 'reopen', 'fill').required(),
  expectedStatus: Joi.string()
    .valid('Open', 'Accepted', 'Close', 'On Hold', 'Cancelled')
    .required(),
  reason: text(1000),
});

// §7.1 query parameters (README verbatim: page/pageSize/sortBy/sortDir).
const page = Joi.number().integer().min(1).max(100000).default(1);
const pageSize = Joi.number().integer().min(1).max(100).default(20);
const nameFilter = Joi.string().trim().min(1).max(100).pattern(NO_CONTROL_CHARACTERS);

export const listQuerySchema = Joi.object({
  page,
  pageSize,
  requisitionStatus: Joi.string().valid('Draft', 'Inprocess', 'Approved', 'Rejected'),
  ticketStatus: Joi.string().valid('Open', 'Accepted', 'Close', 'On Hold', 'Cancelled'),
  requisitionId: id,
  requesterName: nameFilter,
  jobName: nameFilter,
  deptName: nameFilter,
  reasonOfReq: Joi.string().valid('Replacement', 'Addition'),
  dateFrom: date,
  dateTo: date,
  search: nameFilter,
  createdBy: Joi.string().pattern(/^[0-9]{1,19}$/),
  sortBy: Joi.string()
    .valid('requisitionId', 'requestDate', 'dateNeeded', 'requesterName', 'creationDate')
    .default('requisitionId'),
  sortDir: Joi.string().valid('asc', 'desc').default('desc'),
});

// The dashboard's counts: the list's filters (README §7.2), many filter sets per request.
export const countsBody = countsBodySchema(listQuerySchema, [
  'requisitionStatus',
  'ticketStatus',
  'requisitionId',
  'requesterName',
  'jobName',
  'deptName',
  'reasonOfReq',
  'dateFrom',
  'dateTo',
]);

export const budgetQuerySchema = Joi.object({ fullName: requiredText(200) });
export const replacementForQuerySchema = Joi.object({
  search: Joi.string().trim().min(1).max(100).pattern(NO_CONTROL_CHARACTERS),
});
export const sectionsQuerySchema = Joi.object({
  departmentId: Joi.string()
    .pattern(/^[1-9][0-9]{0,18}$/)
    .required(),
});
export const mappedJobsQuerySchema = Joi.object({
  departmentId: Joi.string().pattern(/^[1-9][0-9]{0,18}$/),
  sectionId: Joi.string().trim().min(1).max(150).pattern(NO_CONTROL_CHARACTERS),
}).and('departmentId', 'sectionId');

// Attachment policy (README §9): legacy extension allowlist plus the owner-approved
// size cap (10 MB per file) and per-request count cap (10 files).
export const ATTACHMENT_EXTENSIONS = Object.freeze([
  'jpg',
  'jpeg',
  'png',
  'gif',
  'txt',
  'doc',
  'docx',
  'pdf',
  'xls',
  'xlsx',
  'csv',
  'html',
  'ppt',
  'pptx',
  'odt',
]);
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENT_FILES = 10;
