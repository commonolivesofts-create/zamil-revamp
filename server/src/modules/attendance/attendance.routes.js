// Attendance inside the main API: /api/v1/attendance/*. Every route needs the Zamil session and
// ATTENDANCE.HUB:VIEW (deny by default), then the page's own permission; every state-changing
// method (including the POST list/export reads) needs the CSRF token. Responses are no-store:
// they carry organisation-wide HR data.
import { Router } from 'express';

import { createRequireCsrfToken } from '../../middleware/csrf.js';
import { PERMISSIONS } from './attendance.constants.js';
import { registerAlertRoutes } from './routes/alerts.routes.js';
import { registerDashboardRoutes } from './routes/dashboard.routes.js';
import { registerListReportRoutes } from './routes/reports.routes.js';

/**
 * @param {object} deps
 * @param {{ employees: object, absences: object, timesheet: object, alerts: object, dashboard: { load(): Promise<object> } }} deps.services
 * @param {Function} deps.authenticate
 * @param {Function} deps.authorize main `authorize(resource, action)`
 * @param {object} deps.auditService
 */
export function createAttendanceRouter({ services, authenticate, authorize, auditService }) {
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

  return router;
}
