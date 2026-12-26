import { TECHNICAL_FORMS } from '../../modules/technical/technical.forms.js';
import { createTechnicalRouter } from '../../modules/technical/technical.routes.js';
import { createTechnicalService } from '../../modules/technical/technical.service.js';
import { createTtlCache } from '../../shared/cache/ttlCache.js';
import { createDiskStorage } from '../../shared/storage/diskStorage.js';

/** Technical: one router per form definition, under /technical. */
export function registerTechnicalRoutes(router, appConfig, deps, shared) {
  const { db, authenticate, authorize, auditService, authorizationService, wf2Runtime } = shared;
  const storage = deps.technicalStorage ?? createDiskStorage();
  const lookupCache =
    deps.lookupCache ??
    createTtlCache({
      ttlMs: appConfig.lookups?.cacheTtlMs ?? 0,
      maxEntries: appConfig.lookups?.cacheMaxEntries ?? 1,
    });
  for (const form of TECHNICAL_FORMS) {
    const service = createTechnicalService({
      form,
      storage,
      lookupCache,
      repository: deps.technicalRepository,
      withConnection: db.withConnection,
      withTransaction: db.withTransaction,
      workflowRuntime: wf2Runtime,
      holds: (userId, permission, options) =>
        authorizationService.holds(userId, permission, options),
    });
    router.use(
      form.path,
      createTechnicalRouter({ form, service, authenticate, authorize, auditService }),
    );
  }
}
