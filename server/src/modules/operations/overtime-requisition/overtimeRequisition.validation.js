import Joi from 'joi';
import { dbText } from '../../../shared/validation/formText.validation.js';
import { isoDateSchema, positiveIdSchema } from '../../../shared/validation/common.validation.js';

export const DIVISIONS = Object.freeze(['AAP', 'PKG']);
export const STATUSES = Object.freeze(['Draft', 'Inprocess', 'Accepted', 'Rejected']);
export const MAX_LINES = 100;

const EMPLOYEE_NUMBER = /^[0-9]{1,15}$/;

export const listQuery = Joi.object({
  page: Joi.number().integer().min(1).max(1000000).default(1),
  limit: Joi.number().integer().min(1).max(100).default(25),
  q: Joi.string().trim().max(100),
  division: Joi.string().valid(...DIVISIONS),
  status: Joi.string().valid(...STATUSES),
  dateFrom: isoDateSchema(),
  dateTo: isoDateSchema(),
}).custom((value, helpers) =>
  value.dateFrom && value.dateTo && value.dateFrom > value.dateTo
    ? helpers.error('any.invalid')
    : value,
);

export const employeesQuery = Joi.object({
  q: Joi.string().trim().allow('').max(100),
  employeeNumber: Joi.string().trim().pattern(EMPLOYEE_NUMBER),
}).oxor('q', 'employeeNumber');

export const headerParams = Joi.object({ headerId: positiveIdSchema.required() });

/** POST / PUT body. Requester, names, departments and job titles are never taken from the client. */
export const draftBody = Joi.object({
  division: Joi.string()
    .valid(...DIVISIONS)
    .required(),
  lines: Joi.array()
    .min(1)
    .max(MAX_LINES)
    .items(
      Joi.object({
        employeeNumber: Joi.string().trim().pattern(EMPLOYEE_NUMBER).required(),
        // XXPZ_OT_REQ_LINE.WORK_ASS is VARCHAR2(500 BYTE).
        workAssignment: dbText(500, { required: true }),
        date: isoDateSchema().required(),
      }).unknown(false),
    )
    .unique((a, b) => a.employeeNumber === b.employeeNumber && a.date === b.date)
    .required(),
}).unknown(false);
