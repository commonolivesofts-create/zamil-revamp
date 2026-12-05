import Joi from 'joi';
import {
  ISO_DATE_PATTERN,
  emptySchema,
  isoDateSchema,
  positiveIdSchema,
} from '../../../../shared/validation/common.validation.js';

export const SICK_LEAVE_TYPE = 'Sick Leave';

const date = isoDateSchema({ pattern: ISO_DATE_PATTERN, errorCode: 'any.invalid', message: null });

const id = positiveIdSchema.required();

export const idParams = Joi.object({
  headerId: id,
});

export const attachmentParams = Joi.object({
  headerId: id,
  attachmentId: id,
});

export const employeeParams = Joi.object({
  empNumber: Joi.string().trim().max(40).required(),
});

export const empty = emptySchema;

export const employeesQuery = Joi.object({
  q: Joi.string().trim().max(100).allow(''),
  pageSize: Joi.number().integer().min(1).max(100).default(25),
});

export const listQuery = Joi.object({
  status: Joi.string()
    .trim()
    .uppercase()
    .valid('DRAFT', 'INPROCESS', 'APPROVED', 'REJECTED', 'ALL')
    .default('ALL'),

  from: date,
  to: date,

  empId: Joi.string().max(40),
  empName: Joi.string().max(200),

  mine: Joi.boolean().default(false),

  page: Joi.number().integer().min(1).default(1),

  pageSize: Joi.number().integer().min(1).max(100).default(25),
});

export const writeBody = Joi.object({
  empNumber: Joi.string().trim().max(40).required(),

  // Legacy form 1076 has one fixed leave type (no lookup).
  leaveType: Joi.string().trim().valid(SICK_LEAVE_TYPE).default(SICK_LEAVE_TYPE),

  fromDate: date.required(),
  toDate: date.required(),

  fromDayType: Joi.string().valid('FULL', 'HALF').required(),

  toDayType: Joi.string().valid('FULL', 'HALF').required(),

  comments: Joi.string().trim().min(1).max(2000).required(),

  // Never trust values controlled by the client.
  days: Joi.any().strip(),
  empName: Joi.any().strip(),
  status: Joi.any().strip(),
  createdBy: Joi.any().strip(),
});
