import { createEmployeeOfTheMonthRouter } from './reward-nomination/employeeOfTheMonth.routes.js';
import { createEmployeeOfTheMonthService } from './reward-nomination/employeeOfTheMonth.service.js';
import { createPerformanceAppraisalRouter } from './performance-appraisal/performanceAppraisal.routes.js';
import { createPerformanceAppraisalService } from './performance-appraisal/performanceAppraisal.service.js';

/** Compose HR talent-management features under their existing API paths. */
export function registerTalentManagementRoutes(router, deps, shared, countsCache) {
  const { db, authenticate, authorize, auditService } = shared;
  const performanceAppraisalService = createPerformanceAppraisalService({
    countsCache,
    repository: deps.performanceAppraisalRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
  });
  const employeeOfTheMonthService = createEmployeeOfTheMonthService({
    countsCache,
    repository: deps.employeeOfTheMonthRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
  });

  router.use(
    '/hr/performance-appraisals',
    createPerformanceAppraisalRouter({
      performanceAppraisalService,
      authorize,
      authenticate,
      auditService,
    }),
  );
  router.use(
    '/hr/employee-of-the-month',
    createEmployeeOfTheMonthRouter({
      service: employeeOfTheMonthService,
      authorize,
      authenticate,
      auditService,
    }),
  );
}
