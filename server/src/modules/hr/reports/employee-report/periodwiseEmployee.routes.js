import { Router } from 'express';
import { validate } from '../../../../middleware/validate.js';
import { createPeriodwiseEmployeeController } from './periodwiseEmployee.controller.js';
import { emptyQuerySchema, reportQuerySchema } from './periodwiseEmployee.validation.js';

// CI3 HR Employee report (XX_DIGI_EMP_MASTER); authorized by the existing Employee report
// permission resource (HR.CONTRACTOR_EMPLOYEES), read-only VIEW only.
const EMPLOYEE_REPORT = 'HR.CONTRACTOR_EMPLOYEES';

/**
 * CI3 HR Employee report, mounted at /api/v1/hr/reports/periodwise-employees. Read-only:
 * every route requires an authenticated session and HR.CONTRACTOR_EMPLOYEES:VIEW (re-evaluated
 * in Oracle per request). Validation runs after authorization. The lookup is declared first.
 */
export function createPeriodwiseEmployeeRouter({
  periodwiseEmployeeService,
  authorize,
  authenticate,
}) {
  const controller = createPeriodwiseEmployeeController({ periodwiseEmployeeService });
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
