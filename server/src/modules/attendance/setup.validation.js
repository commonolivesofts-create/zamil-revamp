// Joi schemas for the attendance setup data: Shifts, Sub Shifts (shift week), Timetable and
// Occasions (ported from attendance/packages/shared modules/{shifts,timetables,occasions}.ts and
// fields.ts). Messages keep the CI3 form_validation wording. Cross-field rules (end >= start) are
// checked in the routes with `endBeforeStart`, so the message lands on the end-date field.
import Joi from 'joi';

import { AppError } from '../../shared/errors/AppError.js';
import { dateFilter, textFilter } from './attendance.validation.js';

/** Time of day as 'HH:MM' (24 h), the format stored in every attendance table. */
export const HHMM = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const isRealDay = (value) => {
  if (!ISO_DAY.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};

export const STATUSES = Object.freeze(['ACTIVE', 'INACTIVE']);
export const YES_NO = Object.freeze(['Y', 'N']);
/** DAY_NO 1 = Sunday ... 7 = Saturday (CI3). */
export const WEEKDAYS = Object.freeze([
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]);

const required = (label) => ({
  'any.required': `The ${label} field is required.`,
  'string.empty': `The ${label} field is required.`,
  'string.base': `The ${label} field is required.`,
});

const requiredText = (label, max) =>
  Joi.string()
    .trim()
    .max(max)
    .required()
    .messages({
      ...required(label),
      'string.max': `The ${label} field cannot exceed ${max} characters in length.`,
    });

/** Optional trimmed text; '' / missing become null. */
const optionalText = (label, max) =>
  Joi.string()
    .trim()
    .max(max)
    .allow(null)
    .empty('')
    .default(null)
    .messages({ 'string.max': `The ${label} field cannot exceed ${max} characters in length.` });

const realDay = (label) => (value, helpers) =>
  isRealDay(value) ? value : helpers.message(`The ${label} field must be a valid date.`);

const dateField = (label) =>
  Joi.string().trim().required().custom(realDay(label)).messages(required(label));

const optionalDateField = (label) =>
  Joi.string().trim().allow(null).empty('').default(null).custom(realDay(label));

const hhmm = (label) =>
  Joi.string()
    .trim()
    .required()
    .pattern(HHMM)
    .messages({
      ...required(label),
      'string.pattern.base': `The ${label} field must be a valid time (HH:MM).`,
    });

const status = Joi.string()
  .trim()
  .required()
  .valid(...STATUSES)
  .messages({ ...required('Status'), 'any.only': 'The Status field must be ACTIVE or INACTIVE.' });

const yesNo = (label) =>
  Joi.string()
    .trim()
    .required()
    .valid(...YES_NO)
    .messages({ ...required(label), 'any.only': `The ${label} field must be Y or N.` });

const optionalEnum = (values) =>
  Joi.string()
    .trim()
    .empty('')
    .valid(...values);
const timeFilter = Joi.string().trim().empty('').pattern(HHMM);

/** 400 VALIDATION on `endKey` when both days are set and end < start (ISO days compare as text). */
export function endBeforeStart(value, startKey, endKey, message) {
  const start = value[startKey];
  const end = value[endKey];
  if (start && end && end < start) {
    throw new AppError(400, 'VALIDATION', 'Validation failed', [{ field: endKey, message }]);
  }
  return value;
}

/* ---- params ---- */

export const uuidParamSchema = Joi.object({
  uuid: Joi.string().trim().guid().required(),
}).options({ stripUnknown: true });

export const idParamSchema = Joi.object({
  id: Joi.number().integer().min(1).max(Number.MAX_SAFE_INTEGER).required(),
}).options({ stripUnknown: true });

/* ---- Shifts ---- */

export const shiftFilters = {
  shiftName: textFilter,
  status: optionalEnum(STATUSES),
  startDate: dateFilter,
  endDate: dateFilter,
  checkIn: timeFilter,
  checkOut: timeFilter,
};

export const shiftDetailFilters = { shiftName: textFilter, status: optionalEnum(STATUSES) };

export const shiftInputSchema = Joi.object({
  shiftName: requiredText('Shift Name', 100),
  status,
  startDate: dateField('Start Date'),
  endDate: dateField('End Date'),
  checkIn: hhmm('Check In'),
  checkOut: hhmm('Check Out'),
  weekdayOvertimeCap: optionalText('Weekday Overtime Cap', 20),
  weekendOvertimeCap: optionalText('Weekend Overtime Cap', 20),
}).options({ stripUnknown: true });

const optionalTime = Joi.string().trim().allow('', null).max(5).default('');

/** Seven rows (Sunday first); pairing and format checked by `weekIssues` with CI3's texts. */
export const shiftWeekInputSchema = Joi.object({
  days: Joi.array()
    .items(
      Joi.object({
        punchIn: optionalTime,
        punchOut: optionalTime,
        grossTime: optionalTime,
      }).options({ stripUnknown: true }),
    )
    .length(7)
    .required()
    .messages({
      'array.length': 'Invalid shift detail rows.',
      'any.required': 'Invalid shift detail rows.',
    }),
}).options({ stripUnknown: true });

/** CI3 validatePayload order and texts: the format check wins over pairing. */
export function weekIssues(days) {
  const issues = [];
  days.forEach((day, index) => {
    const punchIn = day.punchIn ?? '';
    const punchOut = day.punchOut ?? '';
    const grossTime = day.grossTime ?? '';
    const issue = (field, message) => issues.push({ field: `days.${index}.${field}`, message });
    if (punchIn && !HHMM.test(punchIn)) issue('punchIn', 'Punch In must be in HH:MM format.');
    else if (!punchIn && punchOut)
      issue('punchIn', 'Punch In is required when Punch Out is entered.');
    if (punchOut && !HHMM.test(punchOut)) issue('punchOut', 'Punch Out must be in HH:MM format.');
    else if (punchIn && !punchOut)
      issue('punchOut', 'Punch Out is required when Punch In is entered.');
    if (grossTime && !HHMM.test(grossTime))
      issue('grossTime', 'Gross Time must be in HH:MM format.');
  });
  return issues;
}

/* ---- Timetable ---- */

export const timetableFilters = {
  empNo: textFilter,
  empName: textFilter,
  shiftId: Joi.string()
    .trim()
    .empty('')
    .pattern(/^\d{1,18}$/),
  status: optionalEnum(STATUSES),
  startDate: dateFilter,
  endDate: dateFilter,
};

export const timetableInputSchema = Joi.object({
  empNo: Joi.string()
    .trim()
    .required()
    .pattern(/^0*[1-9]\d{0,14}$/)
    .messages({
      ...required('Employee Number'),
      'string.pattern.base': 'The Employee Number field must be a valid positive number.',
    }),
  empName: requiredText('Employee Name', 150),
  shiftId: Joi.string()
    .trim()
    .required()
    .pattern(/^[1-9]\d{0,17}$/)
    .messages({ ...required('Shift'), 'string.pattern.base': 'Please select a valid shift.' }),
  status,
  startDate: dateField('Start Date'),
  endDate: optionalDateField('End Date'),
  overtimeAllowed: yesNo('Overtime Allowed'),
  excludeTimesheet: yesNo('Exclude Timesheet'),
}).options({ stripUnknown: true });

/** GET /timetables/employee/:empNo: CI3 get_employee_by_number messages. */
export function lookupEmpNo(raw) {
  const empNo = String(raw ?? '').trim();
  const fail = (message) => new AppError(400, 'VALIDATION', message);
  if (!/^\d+$/.test(empNo) || empNo.length > 15) throw fail('Employee Number must be numeric.');
  if (empNo.length < 3) throw fail('Please enter at least 3 digits for Employee Number.');
  return empNo;
}

/* ---- Occasions ---- */

export const occasionFilters = {
  occasionName: textFilter,
  occasionType: textFilter,
  /** Occasions starting on or after this date. */
  fromDate: dateFilter,
  /** Occasions ending on or before this date. */
  toDate: dateFilter,
  countAsPresent: optionalEnum(YES_NO),
  paidHoliday: optionalEnum(YES_NO),
  isActive: optionalEnum(YES_NO),
  shiftId: Joi.string()
    .trim()
    .empty('')
    .pattern(/^\d{1,18}$/),
};

export const occasionInputSchema = Joi.object({
  occasionName: requiredText('Occasion Name', 255),
  fromDate: dateField('From Date'),
  toDate: dateField('To Date'),
  occasionType: optionalText('Occasion Type', 100),
  countAsPresent: yesNo('Count As Present'),
  paidHoliday: yesNo('Paid Holiday'),
  isActive: yesNo('Is Active'),
  shiftIds: Joi.array()
    .items(
      Joi.string()
        .trim()
        .pattern(/^\d{1,18}$/)
        .messages({ 'string.pattern.base': 'Invalid shift.' }),
    )
    .max(200)
    .default([]),
  remarks: optionalText('Remarks', 500),
}).options({ stripUnknown: true });

/** Trim, drop blanks and duplicates (first wins); null when empty (CI3 normalizeShiftIds). */
export function normalizeShiftIds(ids) {
  const unique = [...new Set((ids ?? []).map((id) => String(id).trim()).filter(Boolean))];
  return unique.length ? unique.join(',') : null;
}
