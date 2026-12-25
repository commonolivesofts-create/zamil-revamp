// Payroll File (CI3 /report/payroll-file):
//   POST /payroll-file/list, /payroll-file/export   (PAYROLL_FILE:VIEW [+ EXPORT])
//   POST /payroll-file/adjustment                   (PAYROLL_FILE:ADJUST; MERGE XX_DIGI_ATT_PYRL_FILE_ADJ)
import Joi from 'joi';

import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { PERMISSIONS } from '../attendance.constants.js';
import { dateFilter, textFilter, validate } from '../attendance.validation.js';
import { registerReportRoutes } from './report.js';

export const payrollFilters = {
  empNo: textFilter,
  empName: textFilter,
  fromDate: dateFilter,
  toDate: dateFilter,
};

/** CI3 export_payroll_file: the values exactly as the list returned them. */
export const PAYROLL_FILE_EXPORT = Object.freeze({
  filePrefix: 'payroll_file_data',
  emptyMessage: 'No payroll file data found to export.',
  columns: [
    { label: 'Emp No', value: (r) => r.empNo },
    { label: 'Emp Name', value: (r) => r.empName },
    { label: 'Late', value: (r) => r.late },
    { label: 'Early', value: (r) => r.early },
    { label: 'Total Delay', value: (r) => r.totDelay },
    { label: 'Overtime Hours', value: (r) => r.overtimeHrs },
    { label: 'Absence WO', value: (r) => r.absenceWo },
  ],
});

const decimal = (message) =>
  Joi.string()
    .trim()
    .max(12)
    .pattern(/^\d+(\.\d{1,2})?$/)
    .required()
    .messages({
      'any.required': message,
      'string.empty': message,
      'string.base': message,
      'string.max': message,
      'string.pattern.base': message,
    });
const isoDay = (message) =>
  dateFilter.required().messages({ 'any.required': message, 'any.invalid': message });

/** CI3 save_adjustment rules and messages. */
export const payrollAdjustmentSchema = Joi.object({
  empNo: Joi.string().trim().max(30).required().messages({
    'any.required': 'Employee Number is required.',
    'string.empty': 'Employee Number is required.',
  }),
  empName: Joi.string().trim().max(240).allow('').default(''),
  fromDate: isoDay('Valid From Date is required.'),
  toDate: isoDay('Valid To Date is required.'),
  late: decimal('Late must be a valid number.'),
  early: decimal('Early must be a valid number.'),
  totDelay: decimal('Total Delay must be a valid number.'),
  overtimeHrs: decimal('Overtime Hours must be a valid number.'),
  absenceWo: Joi.string().trim().max(6).pattern(/^\d+$/).required().messages({
    'any.required': 'Absence WO must be a whole number.',
    'string.empty': 'Absence WO must be a whole number.',
    'string.max': 'Absence WO must be a whole number.',
    'string.pattern.base': 'Absence WO must be a whole number.',
  }),
})
  .options({ stripUnknown: true })
  .custom((value, helpers) =>
    value.fromDate > value.toDate
      ? helpers.message('To Date must be on or after From Date.')
      : value,
  );

/**
 * @param {object} deps
 * @param {import('express').Router} deps.router
 * @param {Function} deps.authorize
 * @param {ReturnType<import('../data/payroll.repository.js').payrollRepository>} deps.payroll
 */
export function registerPayrollRoutes({ router, authorize, payroll }) {
  registerReportRoutes({
    router,
    authorize,
    path: '/payroll-file',
    permissions: { view: PERMISSIONS.PAYROLL_FILE_VIEW, export: PERMISSIONS.PAYROLL_FILE_EXPORT },
    filters: payrollFilters,
    repository: payroll,
    csv: PAYROLL_FILE_EXPORT,
  });

  const adjust = PERMISSIONS.PAYROLL_FILE_ADJUST;
  router.post(
    '/payroll-file/adjustment',
    authorize(adjust.resource, adjust.action),
    validate({ body: payrollAdjustmentSchema }),
    async (req, res) => {
      await payroll.saveAdjustment(req.body);
      sendSuccess(res, { message: 'Payroll adjustment saved successfully.' });
    },
  );
}
