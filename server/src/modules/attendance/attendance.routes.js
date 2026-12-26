// Attendance inside the main API: /api/v1/attendance/*. Every route needs the Zamil session and
// ATTENDANCE.HUB:VIEW (deny by default), then the page's own permission; every state-changing
// method (including the POST list/export reads) needs the CSRF token. Responses are no-store:
// they carry organisation-wide HR data.
import { Router } from 'express';

import { createRequireCsrfToken } from '../../middleware/csrf.js';
import { PERMISSIONS } from './attendance.constants.js';
import { registerAlertRoutes } from './routes/alerts.routes.js';
import { registerAttendanceCardRoutes } from './routes/attendanceCard.routes.js';
import { registerContractorRoutes } from './routes/contractors.routes.js';
import { registerContractorSummaryRoutes } from './routes/contractorSummary.routes.js';
import { registerDailyAttendanceRoutes } from './routes/dailyAttendance.routes.js';
import { registerDashboardRoutes } from './routes/dashboard.routes.js';
import { registerLeaveRequestRoutes } from './routes/leaveRequests.routes.js';
import { registerManagerRoutes } from './routes/manager.routes.js';
import { registerPayrollRoutes } from './routes/payroll.routes.js';
import { registerProcessingRoutes } from './routes/processing.routes.js';
import { registerListReportRoutes } from './routes/reports.routes.js';
import { registerSetupRoutes } from './routes/setup.routes.js';

/**
 * @param {object} deps
 * @param {{ employees: object, absences: object, timesheet: object, alerts: object, dashboard: { load(): Promise<object> } }} deps.services
 * @param {Function} deps.authenticate
 * @param {Function} deps.authorize main `authorize(resource, action)`
 * @param {object} deps.auditService
 */
export function createAttendanceRouter({
  services,
  authenticate,
  authorize,
  authorizationService,
  auditService,
}) {
  const router = Router();
  const csrf = createRequireCsrfToken({ auditService });
  const hub = PERMISSIONS.HUB_VIEW;

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  // Safe methods pass the CSRF check; POST/PUT/DELETE need the session's token.
  router.use(authenticate, csrf, authorize(hub.resource, hub.action));

  registerDashboardRoutes({ router, authorize, dashboard: services.dashboard });
  registerListReportRoutes({ router, authorize, repositories: services });
  registerAlertRoutes({ router, authorize, alerts: services.alerts });
  if (services.setup)
    registerSetupRoutes({ router, authorize, authorizationService, setup: services.setup });
  if (services.leave) registerLeaveRequestRoutes({ router, authorize, leave: services.leave });
  // POST /manager/decision is not registered (D6): see routes/manager.routes.js.
  if (services.manager) registerManagerRoutes({ router, manager: services.manager });
  if (services.dailyAttendance)
    registerDailyAttendanceRoutes({ router, authorize, daily: services.dailyAttendance });
  if (services.contractorSummary)
    registerContractorSummaryRoutes({
      router,
      authorize,
      contractorSummary: services.contractorSummary,
    });

  if (services.contractors)
    registerContractorRoutes({ router, authorize, contractors: services.contractors });

  if (services.attendanceCard)
    registerAttendanceCardRoutes({ router, authorize, attendanceCard: services.attendanceCard });
  if (services.processing)
    registerProcessingRoutes({
      router,
      authorize,
      processing: services.processing,
      onProcessed: () => services.dashboard?.invalidate?.(),
    });
  if (services.payroll) registerPayrollRoutes({ router, authorize, payroll: services.payroll });

  return router;
}
