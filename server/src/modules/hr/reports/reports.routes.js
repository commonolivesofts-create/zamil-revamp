import { createContractorEmployeeRouter } from './employee-report/contractorEmployee.routes.js';
import { createContractorEmployeeService } from './employee-report/contractorEmployee.service.js';
import { createPeriodwiseEmployeeRouter } from './employee-report/periodwiseEmployee.routes.js';
import { createPeriodwiseEmployeeService } from './employee-report/periodwiseEmployee.service.js';
import { createSurveyReportRouter } from './survey-report/surveyReport.routes.js';
import { createSurveyReportService } from './survey-report/surveyReport.service.js';
import { createTtlCache } from '../../../shared/cache/ttlCache.js';

/** Compose HR report features under their existing API paths. */
export function registerHrReportRoutes(router, deps, shared) {
  const { db, authenticate, authorize, auditService, surveySubmitRateLimit } = shared;
  const periodwiseEmployeeService = createPeriodwiseEmployeeService({
    repository: deps.periodwiseEmployeeRepository,
    withConnection: db.withConnection,
    ...(deps.periodwiseToday ? { today: deps.periodwiseToday } : {}),
    // A minute is enough to page through a result; a few scopes bound the memory held.
    scopeCache:
      deps.periodwiseScopeCache === undefined
        ? createTtlCache({ ttlMs: 60_000, maxEntries: 8 })
        : deps.periodwiseScopeCache,
  });
  const contractorEmployeeService = createContractorEmployeeService({
    repository: deps.contractorEmployeeRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
  });
  const surveyReportService =
    deps.surveyReportService ??
    createSurveyReportService({
      repository: deps.surveyReportRepository,
      withConnection: db.withConnection,
      withTransaction: db.withTransaction,
    });

  router.use(
    '/hr/reports/periodwise-employees',
    createPeriodwiseEmployeeRouter({ periodwiseEmployeeService, authorize, authenticate }),
  );
  router.use(
    '/hr',
    createContractorEmployeeRouter({
      contractorEmployeeService,
      authorize,
      authenticate,
      auditService,
    }),
  );
  router.use(
    '/survey',
    createSurveyReportRouter({
      surveyReportService,
      authenticate,
      authorize,
      auditService,
      surveyResourceKey: deps.surveyResourceKey ?? 'HR.SURVEY_REPORTS',
      submitRateLimit: deps.surveySubmitRateLimit ?? surveySubmitRateLimit,
    }),
  );
}
