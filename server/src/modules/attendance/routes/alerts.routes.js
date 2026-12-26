// Alerts & Exceptions (CI3 /alerts-exceptions and /alerts-exceptions/export):
//   POST /alerts/list   { page, limit, filters } -> summary cards + one page of exceptions
//   POST /alerts/export { filters }              -> attendance_exceptions_*.csv
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { PERMISSIONS } from '../attendance.constants.js';
import { nowDMYTime, toIsoDate } from '../attendance.format.js';
import {
  alertExportQuerySchema,
  alertListQuerySchema,
  validate,
} from '../attendance.validation.js';
import { pageMeta } from '../data/sql.js';
import { sendCsv } from './report.js';

/** CI3 readFilters: from = 1st of this month, to = today, swapped when reversed. */
export function resolveAlertFilters(filters, now = new Date()) {
  let fromDate = filters.fromDate || toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1));
  let toDate = filters.toDate || toIsoDate(now);
  if (fromDate > toDate) [fromDate, toDate] = [toDate, fromDate];
  return { fromDate, toDate, type: filters.type ?? '', severity: filters.severity ?? '' };
}

/** CI3 export: UTF-8 BOM, readable headers, a header-only file when nothing matches. */
export const ALERTS_EXPORT = Object.freeze({
  filePrefix: 'attendance_exceptions',
  emptyMessage: '',
  allowEmpty: true,
  bom: true,
  columns: [
    { label: 'Exception Type', value: (r) => r.exceptionLabel },
    { label: 'Severity', value: (r) => r.severity },
    { label: 'Employee Number', value: (r) => r.empNo },
    { label: 'Employee Name', value: (r) => r.empName },
    { label: 'Department', value: (r) => r.department },
    { label: 'Shift', value: (r) => r.shift },
    { label: 'Attendance Date', value: (r) => r.attDateDisplay },
    { label: 'Punch In', value: (r) => r.punchIn },
    { label: 'Punch Out', value: (r) => r.punchOut },
    { label: 'Overtime', value: (r) => r.overtime },
    { label: 'Absence', value: (r) => r.absence },
    { label: 'Details', value: (r) => r.details },
  ],
});

export function registerAlertRoutes({ router, authorize, alerts }) {
  const { ALERTS_VIEW: view, ALERTS_EXPORT: exp } = PERMISSIONS;

  router.post(
    '/alerts/list',
    authorize(view.resource, view.action),
    validate({ body: alertListQuerySchema }),
    async (req, res) => {
      const query = req.body;
      const filters = resolveAlertFilters(query.filters);
      const [summary, total, items] = await Promise.all([
        alerts.summary(filters),
        alerts.count(filters),
        alerts.rows(filters, query.limit, (query.page - 1) * query.limit),
      ]);
      sendSuccess(res, {
        fromDate: filters.fromDate,
        toDate: filters.toDate,
        summary,
        items,
        pagination: pageMeta(query.page, query.limit, total),
        generatedAt: nowDMYTime(),
      });
    },
  );

  router.post(
    '/alerts/export',
    authorize(view.resource, view.action),
    authorize(exp.resource, exp.action),
    validate({ body: alertExportQuerySchema }),
    async (req, res) => {
      sendCsv(res, ALERTS_EXPORT, await alerts.rows(resolveAlertFilters(req.body.filters), 0, 0));
    },
  );
}
