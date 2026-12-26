// Joi request schemas for the attendance routes (ported from the standalone zod schemas in
// attendance/packages/shared). Unknown keys are stripped, as zod did; blank filters mean "not set".
import Joi from 'joi';

import { AppError } from '../../shared/errors/AppError.js';
import {
  ALERT_SEVERITIES,
  ALERT_TYPES,
  ALERTS_PAGE_SIZE,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE,
  MAX_PAGE_SIZE,
} from './attendance.constants.js';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day as YYYY-MM-DD. */
const isRealDay = (value) => {
  if (!ISO_DAY.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};

/** Optional free-text filter: trimmed, max 100 characters, '' = not set. */
export const textFilter = Joi.string().trim().max(100).empty('');

/** Optional ISO date filter (YYYY-MM-DD), '' = not set. */
export const dateFilter = Joi.string()
  .trim()
  .empty('')
  .custom((value, helpers) => (isRealDay(value) ? value : helpers.error('any.invalid')))
  .messages({ 'any.invalid': '{{#label}} must be a date (YYYY-MM-DD)' });

const page = Joi.number().integer().min(1).max(MAX_PAGE).default(1);
const search = Joi.string().trim().max(100).allow('').default('');

/** The filters object: only the listed keys, the rest stripped. */
const filtersObject = (keys) => Joi.object(keys).default({}).options({ stripUnknown: true });

/** { page, limit, search, filters } for a POST <path>/list. */
export function listQuerySchema(filterKeys, { pageSize = DEFAULT_PAGE_SIZE } = {}) {
  return Joi.object({
    page,
    limit: Joi.number().integer().min(1).max(MAX_PAGE_SIZE).default(pageSize),
    search,
    filters: filtersObject(filterKeys),
  }).options({ stripUnknown: true });
}

/** { search, filters } for a POST <path>/export (same filters, no paging). */
export function exportQuerySchema(filterKeys) {
  return Joi.object({ search, filters: filtersObject(filterKeys) }).options({
    stripUnknown: true,
  });
}

export const employeeFilters = {
  fullName: textFilter,
  userId: textFilter,
  employeeNumber: textFilter,
  email: textFilter,
  jobTitle: textFilter,
  department: textFilter,
  joiningDate: dateFilter,
};

export const absenceFilters = {
  empNo: textFilter,
  empName: textFilter,
  departmentName: textFilter,
  position: textFilter,
  leaveType: textFilter,
  approvalStatus: textFilter,
  totalDays: textFilter,
  /** Leaves that end on or after this date. */
  leaveFrom: dateFilter,
  /** Leaves that start on or before this date. */
  leaveTo: dateFilter,
};

export const timesheetFilters = {
  empNo: textFilter,
  empName: textFilter,
  shift: textFilter,
  attDateStart: dateFilter,
  attDateEnd: dateFilter,
};

/* ---- Alerts: CI3 readFilters ignores bad values instead of failing ---- */

/** A YYYY-MM-DD day; anything else becomes '' = not set (the server picks the default). */
const lenientDay = Joi.any().custom((value) => {
  const text = typeof value === 'string' ? value.trim() : '';
  return ISO_DAY.test(text) ? text : '';
});
/** One of `values` (lower-cased), anything else = '' (no filter). */
const oneOf = (values) =>
  Joi.any()
    .custom((value) => {
      const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
      return values.includes(text) ? text : '';
    })
    .default('');

const alertFilters = filtersObject({
  fromDate: lenientDay,
  toDate: lenientDay,
  type: oneOf(ALERT_TYPES),
  severity: oneOf(ALERT_SEVERITIES),
});

export const alertListQuerySchema = Joi.object({
  page,
  limit: Joi.number().integer().min(1).max(MAX_PAGE_SIZE).default(ALERTS_PAGE_SIZE),
  filters: alertFilters,
}).options({ stripUnknown: true });

export const alertExportQuerySchema = Joi.object({ filters: alertFilters }).options({
  stripUnknown: true,
});

export const emptyQuerySchema = Joi.object({});

/** Validates and replaces req.query / req.body / req.params; failures are 400 VALIDATION. */
export function validate(schemas) {
  return (req, _res, next) => {
    for (const [part, schema] of Object.entries(schemas)) {
      const { error, value } = schema.validate(req[part] ?? {}, {
        abortEarly: false,
        convert: true,
      });
      if (error) {
        return next(
          new AppError(
            400,
            'VALIDATION',
            'Validation failed',
            error.details.map((e) => ({ field: e.path.join('.'), message: e.message })),
          ),
        );
      }
      Object.defineProperty(req, part, {
        value,
        writable: true,
        configurable: true,
        enumerable: true,
      });
    }
    next();
  };
}
