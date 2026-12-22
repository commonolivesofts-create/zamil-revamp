import { Router } from 'express';
import { validate } from '../../../../middleware/validate.js';
import { createEmployeeReportController } from './employeeReport.controller.js';
import { emptyQuerySchema, reportQuerySchema } from './employeeReport.validation.js';

// CI3 HR Employee report (XX_DIGI_EMP_MASTER); read-only VIEW permission.
const EMPLOYEE_REPORT = 'HR.EMPLOYEE_REPORT';

/**
 * CI3 HR Employee report, mounted at /api/v1/hr/reports/periodwise-employees. Read-only:
 * every route requires an authenticated session and HR.EMPLOYEE_REPORT:VIEW (re-evaluated
 * in Oracle per request). Validation runs after authorization. The lookup is declared first.
 */
export function createEmployeeReportRouter({
  employeeReportService,
  authorize,
  authenticate,
}) {
  const controller = createEmployeeReportController({ employeeReportService });
  const read = (query) => [authenticate, authorize(EMPLOYEE_REPORT, 'VIEW'), validate({ query })];
  const router = Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/lookups/departments', ...read(emptyQuerySchema), controller.departments);
  router.get('/', ...read(reportQuerySchema), controller.report);

  return router;
}
