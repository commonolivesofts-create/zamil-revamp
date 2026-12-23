import { createContractorEmployeeRouter } from './employee-report/contractorEmployee.routes.js';
import { createContractorEmployeeService } from './employee-report/contractorEmployee.service.js';
import { createEmployeeReportRouter } from './employee-report/employeeReport.routes.js';
import { createEmployeeReportService } from './employee-report/employeeReport.service.js';
import { createSurveyReportRouter } from './survey-report/surveyReport.routes.js';
import { createSurveyReportService } from './survey-report/surveyReport.service.js';
import { createTtlCache } from '../../../shared/cache/ttlCache.js';

/** Compose HR report features under their existing API paths. */
export function registerHrReportRoutes(router, deps, shared) {
  const { db, authenticate, authorize, auditService, surveySubmitRateLimit } = shared;
  const employeeReportService = createEmployeeReportService({
    repository: deps.employeeReportRepository,
    withConnection: db.withConnection,
    ...(deps.employeeReportToday ? { today: deps.employeeReportToday } : {}),
    // A minute is enough to page through a result; a few scopes bound the memory held.
    scopeCache:
      deps.employeeReportScopeCache === undefined
        ? createTtlCache({ ttlMs: 60_000, maxEntries: 8 })
        : deps.employeeReportScopeCache,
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
    createEmployeeReportRouter({ employeeReportService, authorize, authenticate }),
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
