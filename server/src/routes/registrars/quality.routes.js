import { QUALITY_FORMS } from '../../modules/quality-technical/quality.forms.js';
import { createQualityRouter } from '../../modules/quality-technical/quality.routes.js';
import { createQualityService } from '../../modules/quality-technical/quality.service.js';
import { createTtlCache } from '../../shared/cache/ttlCache.js';
import { createDiskStorage } from '../../shared/storage/diskStorage.js';

/** Quality & Technical: one router per form definition, under /quality-technical. */
export function registerQualityRoutes(router, appConfig, deps, shared) {
  const { db, authenticate, authorize, auditService, authorizationService, wf2Runtime } = shared;
  const storage = deps.qualityStorage ?? createDiskStorage();
  const lookupCache =
    deps.lookupCache ??
    createTtlCache({
      ttlMs: appConfig.lookups?.cacheTtlMs ?? 0,
      maxEntries: appConfig.lookups?.cacheMaxEntries ?? 1,
    });
  for (const form of QUALITY_FORMS) {
    const service = createQualityService({
      form,
      storage,
      lookupCache,
      repository: deps.qualityRepository,
      withConnection: db.withConnection,
      withTransaction: db.withTransaction,
      workflowRuntime: wf2Runtime,
      holds: (userId, permission, options) =>
        authorizationService.holds(userId, permission, options),
    });
    router.use(
      form.path,
      createQualityRouter({ form, service, authenticate, authorize, auditService }),
    );
  }
}
