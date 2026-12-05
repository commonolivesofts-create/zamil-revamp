import { Router } from 'express';
import { createOriginCheck } from '../middleware/csrf.js';
import { registerHrRoutes } from './registrars/hr.routes.js';
import { registerSecurityRoutes } from './registrars/security.routes.js';
import { prepareWorkflowIntegration } from './registrars/workflow.routes.js';

/**
 * Versioned business API (/api/v1). `deps` lets tests substitute repositories and the
 * connection/transaction helpers; production uses the shared Oracle LOW pool.
 *
 * @param {object} appConfig Validated configuration.
 * @param {object} [deps]
 */
export function createApiRouter(appConfig, deps = {}) {
  const router = Router();
  router.use(createOriginCheck({ allowedOrigins: appConfig.auth.allowedOrigins }));

  const security = registerSecurityRoutes(router, appConfig, deps);
  const { wf2Runtime, mountWorkflowRoutes } = prepareWorkflowIntegration(appConfig, deps, security);

  registerHrRoutes(router, appConfig, deps, { ...security, wf2Runtime });
  mountWorkflowRoutes(router);

  return router;
}
