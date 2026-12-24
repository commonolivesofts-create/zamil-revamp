// Daily Attendance (CI3 /daily-attendance; standalone modules/dailyAttendance):
//   POST /daily-attendance/list   { page, limit, filters: { fromDate?, toDate?, search? } }
//        -> { fromDate, toDate, summary, items, pagination, ebsAvailable, ebsMessage }
//   POST /daily-attendance/export { filters } -> daily_attendance_<from>_to_<to>.csv
// ATTENDANCE.DAILY_ATTENDANCE:VIEW (+ :EXPORT for the export). The punches come from the ADW
// mirror of the biometric tables (decision D4-B). Until the DBA creates the mirror (ORA-00942)
// the list answers ebsAvailable: false with empty figures and the export a 503 with the same
// message, never a 500.
import Joi from 'joi';

import { AppError } from '../../../shared/errors/AppError.js';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { MAX_PAGE, MAX_PAGE_SIZE, PERMISSIONS } from '../attendance.constants.js';
import { toIsoDate } from '../attendance.format.js';
import { dateFilter, textFilter, validate } from '../attendance.validation.js';
import { isMissingMirror } from '../data/ebsSource.js';
import { pageMeta } from '../data/sql.js';
import { sendCsv } from './report.js';

/** CI3 page size. */
export const DAILY_ATTENDANCE_PAGE_SIZE = 15;

export const DAILY_ATTENDANCE_UNAVAILABLE_MESSAGE =
  'Biometric punches are not available on this server yet, so Daily Attendance cannot be shown. Please try again later or contact the HR systems team.';

const filters = Joi.object({ fromDate: dateFilter, toDate: dateFilter, search: textFilter })
  .default({})
  .options({ stripUnknown: true });

export const dailyAttendanceListQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).max(MAX_PAGE).default(1),
  limit: Joi.number().integer().min(1).max(MAX_PAGE_SIZE).default(DAILY_ATTENDANCE_PAGE_SIZE),
  filters,
}).options({ stripUnknown: true });

export const dailyAttendanceExportQuerySchema = Joi.object({ filters }).options({
  stripUnknown: true,
});

/** CI3: missing dates mean today (the To date defaults to the From date); reversed is refused. */
export function resolveDailyAttendanceQuery(input, reversedMessage, now = new Date()) {
  const fromDate = input.fromDate ?? toIsoDate(now);
  const toDate = input.toDate ?? fromDate;
  if (fromDate > toDate) throw new AppError(400, 'VALIDATION', reversedMessage);
  return { fromDate, toDate, search: input.search ?? '' };
}

/** CI3 get_summary, field for field: late, absent, leave, weekend and occasion are always 0. */
export function dailyAttendanceSummary({ scheduled, checkedIn, missingPunch }) {
  return {
    scheduledEmployees: scheduled,
    checkedIn,
    onTime: checkedIn,
    late: 0,
    totalLateMinutes: 0,
    notCheckedIn: Math.max(0, scheduled - checkedIn),
    absent: 0,
    missingPunch,
    approvedLeave: 0,
    weekend: 0,
    occasion: 0,
  };
}

/** CI3 export: UTF-8 BOM, five columns, a header-only file when nothing matches. */
export const DAILY_ATTENDANCE_EXPORT = Object.freeze({
  filePrefix: 'daily_attendance',
  emptyMessage: '',
  allowEmpty: true,
  bom: true,
  columns: [
    { label: 'Employee ID', value: (r) => r.empNo },
    { label: 'First Name', value: (r) => r.empName },
    { label: 'Date', value: (r) => r.attDateDisplay },
    { label: 'First Punch', value: (r) => r.punchIn },
    { label: 'Last Punch', value: (r) => r.punchOut },
  ],
});

const unavailable = (cause) =>
  new AppError(503, 'EBS_MIRROR_UNAVAILABLE', DAILY_ATTENDANCE_UNAVAILABLE_MESSAGE, undefined, {
    cause,
  });

/**
 * @param {object} deps
 * @param {import('express').Router} deps.router
 * @param {Function} deps.authorize
 * @param {ReturnType<typeof import('../data/dailyAttendance.repository.js').dailyAttendanceRepository>} deps.daily
 * @param {() => Date} [deps.now]
 */
export function registerDailyAttendanceRoutes({
  router,
  authorize,
  daily,
  now = () => new Date(),
}) {
  const { DAILY_ATTENDANCE_VIEW: view, DAILY_ATTENDANCE_EXPORT: exp } = PERMISSIONS;
  const canView = authorize(view.resource, view.action);

  router.post(
    '/daily-attendance/list',
    canView,
    validate({ body: dailyAttendanceListQuerySchema }),
    async (req, res) => {
      const { page, limit } = req.body;
      const query = resolveDailyAttendanceQuery(
        req.body.filters,
        'From date must be less than or equal to To date.',
        now(),
      );
      const base = { fromDate: query.fromDate, toDate: query.toDate };
      try {
        const [counts, items] = await Promise.all([
          daily.summary(query),
          daily.page(query, page, limit),
        ]);
        sendSuccess(res, {
          ...base,
          summary: dailyAttendanceSummary(counts),
          items,
          // Every grouped row is one employee-day with a punch: "checked in" is the row count.
          pagination: pageMeta(page, limit, counts.checkedIn),
          ebsAvailable: true,
          ebsMessage: null,
        });
      } catch (error) {
        if (!isMissingMirror(error)) throw error;
        req.log?.warn?.({ err: error }, 'attendance daily attendance: biometric mirror missing');
        sendSuccess(res, {
          ...base,
          summary: dailyAttendanceSummary({ scheduled: 0, checkedIn: 0, missingPunch: 0 }),
          items: [],
          pagination: pageMeta(page, limit, 0),
          ebsAvailable: false,
          ebsMessage: DAILY_ATTENDANCE_UNAVAILABLE_MESSAGE,
        });
      }
    },
  );

  router.post(
    '/daily-attendance/export',
    canView,
    authorize(exp.resource, exp.action),
    validate({ body: dailyAttendanceExportQuerySchema }),
    async (req, res) => {
      const query = resolveDailyAttendanceQuery(
        req.body.filters,
        'From date cannot be greater than To date.',
        now(),
      );
      let rows;
      try {
        rows = await daily.all(query);
      } catch (error) {
        if (isMissingMirror(error)) throw unavailable(error);
        throw error;
      }
      const day = (iso) => iso.replace(/-/g, '');
      sendCsv(
        res,
        DAILY_ATTENDANCE_EXPORT,
        rows,
        `daily_attendance_${day(query.fromDate)}_to_${day(query.toDate)}.csv`,
      );
    },
  );
}
