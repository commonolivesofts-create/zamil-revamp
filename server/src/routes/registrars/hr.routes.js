import { registerEmployeeServicesRoutes } from '../../modules/hr/employee-services/employeeServices.routes.js';
import { registerHrLetterRoutes } from '../../modules/hr/letters/letters.routes.js';
import { registerRecruitmentRoutes } from '../../modules/hr/recruitment/recruitment.routes.js';
import { registerHrReportRoutes } from '../../modules/hr/reports/reports.routes.js';
import { registerTalentManagementRoutes } from '../../modules/hr/talent-management/talentManagement.routes.js';
import { createTtlCache } from '../../shared/cache/ttlCache.js';

/** Compose HR subdomains while preserving their existing API paths and dependencies. */
export function registerHrRoutes(router, appConfig, deps, shared) {
  const countsCache =
    deps.countsCache ??
    createTtlCache({
      ttlMs: appConfig.dashboard?.countsCacheTtlMs ?? 0,
      maxEntries: appConfig.dashboard?.countsCacheMaxEntries ?? 1,
    });

  registerRecruitmentRoutes(router, deps, shared, countsCache);
  registerHrReportRoutes(router, deps, shared);
  registerEmployeeServicesRoutes(router, appConfig, deps, shared);
  registerTalentManagementRoutes(router, deps, shared, countsCache);
  registerHrLetterRoutes(router, deps, shared);
}
