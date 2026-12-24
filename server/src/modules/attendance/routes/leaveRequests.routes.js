// Leave Requests (CI3 /leave-requests): GET /leave-requests/defaults and POST /leave-requests/list,
// both ATTENDANCE.LEAVE_REQUESTS:VIEW. Read only; no export (CI3 had none).
import { AppError } from '../../../shared/errors/AppError.js';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { PERMISSIONS } from '../attendance.constants.js';
import { dMY } from '../attendance.format.js';
import {
  dateFilter,
  emptyQuerySchema,
  listQuerySchema,
  validate,
} from '../attendance.validation.js';
import { periodEndingOn } from '../data/dashboard.repository.js';
import { pageMeta } from '../data/sql.js';
import { payrollPeriodContaining } from '../domain/payrollPeriod.js';

/** { page, limit, filters: { fromDate?, toDate? } } (search is accepted and ignored, as CI3). */
export const leaveRequestListQuerySchema = listQuerySchema({
  fromDate: dateFilter,
  toDate: dateFilter,
});

/**
 * @param {object} deps
 * @param {import('express').Router} deps.router
 * @param {Function} deps.authorize
 * @param {ReturnType<typeof import('../data/leaveRequests.repository.js').leaveRequestsRepository>} deps.leave
 * @param {() => Date} [deps.now]
 */
export function registerLeaveRequestRoutes({ router, authorize, leave, now = () => new Date() }) {
  const { LEAVE_REQUESTS_VIEW: view } = PERMISSIONS;
  const canView = authorize(view.resource, view.action);

  router.get(
    '/leave-requests/defaults',
    canView,
    validate({ query: emptyQuerySchema }),
    async (_req, res) => {
      const period = periodEndingOn(await leave.latestProcessedDate());
      sendSuccess(res, { fromDate: period.fromDate, toDate: period.toDate });
    },
  );

  router.post(
    '/leave-requests/list',
    canView,
    validate({ body: leaveRequestListQuerySchema }),
    async (req, res) => {
      const { page, limit, filters } = req.body;
      // CI3: no dates means the payroll period containing today.
      const fallback = payrollPeriodContaining(now());
      const fromDate = filters.fromDate ?? fallback.from;
      const toDate = filters.toDate ?? fallback.to;
      if (fromDate > toDate) {
        throw new AppError(400, 'VALIDATION', 'From Date cannot be greater than To Date.');
      }
      const [summary, items] = await Promise.all([
        leave.summary(fromDate, toDate),
        leave.page(fromDate, toDate, page, limit),
      ]);
      sendSuccess(res, {
        period: { fromDate, toDate, fromLabel: dMY(fromDate), toLabel: dMY(toDate) },
        summary,
        items,
        pagination: pageMeta(page, limit, summary.total),
      });
    },
  );
}
