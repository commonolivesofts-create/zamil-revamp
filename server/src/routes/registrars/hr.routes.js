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

  // Reference lookups shared by every user; services that receive no cache simply load.
  const lookupCache =
    deps.lookupCache ??
    createTtlCache({
      ttlMs: appConfig.lookups?.cacheTtlMs ?? 0,
      maxEntries: appConfig.lookups?.cacheMaxEntries ?? 1,
    });
  shared = { ...shared, lookupCache };

  // The offer e-mail carries an accept link on the frontend (same base as password links).
  registerRecruitmentRoutes(
    router,
    deps,
    { ...shared, acceptLinkBase: appConfig.links?.baseUrl ?? null },
    countsCache,
  );
  registerHrReportRoutes(router, deps, {
    ...shared,
    surveySubmitRateLimit: appConfig.survey?.submitRateLimit,
  });
  registerEmployeeServicesRoutes(router, appConfig, deps, shared);
  registerTalentManagementRoutes(router, deps, shared, countsCache);
  registerHrLetterRoutes(router, deps, { ...shared, appConfig });
}
