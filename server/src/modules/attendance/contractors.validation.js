// Joi schemas for Contractors and Contractor Employees (ported from attendance/packages/shared
// modules/contractors.ts). Messages keep the CI3 form_validation wording (Contractor.php
// applyContractorValidationRules / applyEmployeeValidationRules). Lengths are CI3's where CI3 set
// one, otherwise the ADW column's. Numbers that land in NUMBER columns (contractor number,
// rate, replacement) are checked here so Oracle never sees text there.
import Joi from 'joi';

import { dateFilter, textFilter } from './attendance.validation.js';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const DMY = /^(\d{2})\/(\d{2})\/(\d{4})$/;
/** CI3 'numeric'. */
const NUMERIC = /^[-+]?[0-9]*\.?[0-9]+$/;

const isRealDay = (value) => {
  if (!ISO_DAY.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};

const required = (label) => ({
  'any.required': `The ${label} field is required.`,
  'string.empty': `The ${label} field is required.`,
  'string.base': `The ${label} field is required.`,
});
const maxLength = (label, max) => ({
  'string.max': `The ${label} field cannot exceed ${max} characters in length.`,
});

const requiredText = (label, max) =>
  Joi.string()
    .trim()
    .max(max)
    .required()
    .messages({ ...required(label), ...maxLength(label, max) });

/** Optional trimmed text; '' / missing become null. */
const optionalText = (label, max) =>
  Joi.string().trim().max(max).allow(null).empty('').default(null).messages(maxLength(label, max));

/** CI3 'numeric' on an optional field: '' / missing = null. */
const optionalNumber = (label) =>
  Joi.string()
    .trim()
    .max(40)
    .pattern(NUMERIC)
    .allow(null)
    .empty('')
    .default(null)
    .messages({
      'string.pattern.base': `The ${label} field must contain only numbers.`,
      'string.max': `The ${label} field must contain only numbers.`,
      'string.base': `The ${label} field must contain only numbers.`,
    });

/** CI3 valid_date_optional: YYYY-MM-DD or DD/MM/YYYY, returned as YYYY-MM-DD; '' = null. */
const optionalDate = (label) =>
  Joi.string()
    .trim()
    .allow(null)
    .empty('')
    .default(null)
    .custom((value, helpers) => {
      const dmy = DMY.exec(value);
      const iso = dmy ? `${dmy[3]}-${dmy[2]}-${dmy[1]}` : value;
      return isRealDay(iso) ? iso : helpers.message(`The ${label} field must be a valid date.`);
    });

/** Checkbox flags: CI3 stored "on" when ticked, NULL otherwise. */
const flag = Joi.any()
  .custom((value) => (value === 'on' || value === true ? 'on' : null))
  .default(null);

export const CONTRACTOR_STATUSES = Object.freeze(['Active', 'Inactive']);

/* ---- Contractors ---- */

export const contractorFilters = {
  conNumber: textFilter,
  conName: textFilter,
  status: textFilter,
};

export const contractorInputSchema = Joi.object({
  // XX_CONTRACTOR_INFO.CON_NUMBER is a NUMBER (employees are matched on it).
  conNumber: Joi.string()
    .trim()
    .max(50)
    .required()
    .pattern(/^\d+$/)
    .messages({
      ...required('Contractor Number'),
      ...maxLength('Contractor Number', 50),
      'string.pattern.base': 'The Contractor Number field must contain only numbers.',
    }),
  conName: requiredText('Contractor Name', 200),
  // CI3 valid_status: ACTIVE / INACTIVE in any case; stored as the list shows it (Active / Inactive).
  status: Joi.string()
    .trim()
    .required()
    .custom((value, helpers) => {
      const match = CONTRACTOR_STATUSES.find((s) => s.toUpperCase() === value.toUpperCase());
      return match ?? helpers.message('The Status field must be one of: ACTIVE, INACTIVE.');
    })
    .messages(required('Status')),
  rate: optionalNumber('Rate'),
  startDate: optionalDate('Start Date'),
  endDate: optionalDate('End Date'),
}).options({ stripUnknown: true });

/** GET /contractors/lookup?conNumber= (CI3 lookup_by_number). */
export const contractorLookupSchema = Joi.object({
  conNumber: Joi.string().trim().max(50).required().pattern(/^\d+$/).messages({
    'any.required': 'Contractor number is required.',
    'string.empty': 'Contractor number is required.',
    'string.base': 'Contractor number is required.',
    'string.max': 'Contractor not found.',
    'string.pattern.base': 'Contractor not found.',
  }),
}).options({ stripUnknown: true });

/* ---- Contractor employees ---- */

export const conEmployeeFilters = {
  division: textFilter,
  department: textFilter,
  conNumber: textFilter,
  status: textFilter,
  /** Employees starting on or after this day (CI3). */
  startDate: dateFilter,
  /** Employees ending on or before this day (CI3). */
  endDate: dateFilter,
};

// CI3 has no date-order rule for contractor employees (Contractor.php:578-582), so none here.
// The employee number is assigned by the server on create and never changed (CI3).
export const conEmployeeInputSchema = Joi.object({
  employeeName: requiredText('Employee Name', 200),
  conNumber: Joi.string()
    .trim()
    .max(50)
    .required()
    .pattern(/^\d+$/)
    .messages({
      ...required('Contractor'),
      'string.max': 'The selected Contractor does not exist.',
      'string.pattern.base': 'The selected Contractor does not exist.',
    }),
  division: requiredText('Division', 100),
  status: requiredText('Status', 50),
  rate: optionalNumber('Rate'),
  conName: optionalText('Contractor Name', 250),
  iqamah: optionalText('Iqamah', 20),
  department: optionalText('Department', 500),
  prodDep: optionalText('Production', 250),
  directBoss: optionalText('Direct Boss', 500),
  directBossId: optionalText('Direct Boss', 100),
  job: optionalText('Job Title', 500),
  jobTitle: optionalText('Job Title', 500),
  place: optionalText('Place of Work', 250),
  replacement: optionalNumber('Replacement #'),
  startDate: optionalDate('Start Date'),
  endDate: optionalDate('End Date'),
  ajeer: flag,
  sfda: flag,
  blacklist: flag,
  remark: optionalText('Remark', 1000),
}).options({ stripUnknown: true });
