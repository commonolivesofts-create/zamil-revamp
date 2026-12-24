// Attendance processing (CI3 processattendance/*, the "Generate Attendance" dialog):
//   GET  /processing/departments
//   GET  /processing/employees?department=   (CI3 get_employees_by_department; ALL -> [])
//   POST /processing/run                     (CI3 process_attendance; MERGE XX_DIGI_ATT_ATT_SHEET)
// All need PROCESSING:RUN. One run at a time per server process (a second gets 409), the range is
// capped, and a successful run clears the dashboard cache.
import Joi from 'joi';

import { AppError } from '../../../shared/errors/AppError.js';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { PERMISSIONS } from '../attendance.constants.js';
import { validate } from '../attendance.validation.js';
import { ALL } from '../data/processing.repository.js';
import { runProcessing } from '../domain/processing/run.js';

/** Longest range one run may cover (CI3 had no limit; a year is a full payroll cycle and more). */
export const MAX_PROCESS_DAYS = 366;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const isRealDay = (value) => {
  if (!ISO_DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const requiredDay = (missing, invalid) =>
  Joi.string()
    .trim()
    .required()
    .custom((value, helpers) => (isRealDay(value) ? value : helpers.error('any.invalid')))
    .messages({ 'any.required': missing, 'string.empty': missing, 'any.invalid': invalid });

const departmentText = Joi.string().trim().max(240);

/** Same checks and messages as the CI3 dialog; ALL departments forces ALL employees. */
export const processRequestSchema = Joi.object({
  department: departmentText.required().messages({
    'any.required': 'Please select department.',
    'string.empty': 'Please select department.',
  }),
  employeeNumber: Joi.string().trim().max(30).allow('').default(''),
  fromDate: requiredDay('Please select from date.', 'Valid from date is required.'),
  toDate: requiredDay('Please select to date.', 'Valid to date is required.'),
})
  .options({ stripUnknown: true })
  .custom((value, helpers) => {
    const all = value.department.toUpperCase() === ALL;
    if (!all && value.employeeNumber === '') return helpers.message('Please select employee.');
    if (value.fromDate > value.toDate)
      return helpers.message('From date must be less than or equal to to date.');
    const days = (Date.parse(value.toDate) - Date.parse(value.fromDate)) / 86_400_000 + 1;
    if (days > MAX_PROCESS_DAYS)
      return helpers.message(`Process at most ${MAX_PROCESS_DAYS} days at a time.`);
    return { ...value, employeeNumber: all ? ALL : value.employeeNumber };
  });

const employeesQuerySchema = Joi.object({
  department: departmentText.required().messages({
    'any.required': 'Department is required.',
    'string.empty': 'Department is required.',
  }),
});

/**
 * @param {object} deps
 * @param {import('express').Router} deps.router
 * @param {Function} deps.authorize
 * @param {ReturnType<import('../data/processing.repository.js').processingRepository>} deps.processing
 * @param {() => void} [deps.onProcessed] called after a successful run (dashboard cache)
 */
export function registerProcessingRoutes({ router, authorize, processing, onProcessed }) {
  const { resource, action } = PERMISSIONS.PROCESSING_RUN;
  const canRun = authorize(resource, action);
  let running = false;

  router.get('/processing/departments', canRun, async (_req, res) => {
    sendSuccess(res, { departments: await processing.departments() });
  });

  router.get(
    '/processing/employees',
    canRun,
    validate({ query: employeesQuerySchema }),
    async (req, res) => {
      const { department } = req.query;
      if (department.toUpperCase() === ALL) return sendSuccess(res, { employees: [] });
      sendSuccess(res, { employees: await processing.employeesByDepartment(department) });
    },
  );

  router.post(
    '/processing/run',
    canRun,
    validate({ body: processRequestSchema }),
    async (req, res) => {
      if (running)
        throw new AppError(
          409,
          'CONFLICT',
          'Attendance processing is already running. Try again when it has finished.',
        );
      running = true;
      try {
        const summary = await runProcessing(processing, req.body);
        onProcessed?.();
        sendSuccess(res, { message: 'Attendance process completed.', summary });
      } finally {
        running = false;
      }
    },
  );
}
