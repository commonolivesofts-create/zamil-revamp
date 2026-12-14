import { Router } from 'express';
import { createOriginCheck } from '../middleware/csrf.js';
import { createCredentialedCors } from '../middleware/credentialedCors.js';
import { createEmployeeDirectoryService } from '../modules/employee-directory/employeeDirectory.service.js';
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

  // TrainingHub runs on a separate origin and calls only these two Zamil endpoints directly.
  // Keep credentialed CORS scoped to the CSRF bootstrap and the V2 request submission bridge.
  const csrfBootstrapCors = createCredentialedCors({
    allowedOrigins: appConfig.auth.allowedOrigins,
    methods: ['GET'],
  });
  const trainingRequestCors = createCredentialedCors({
    allowedOrigins: appConfig.auth.allowedOrigins,
    methods: ['POST'],
    headers: ['Content-Type', 'X-CSRF-Token'],
  });
  router.options('/auth/csrf', csrfBootstrapCors);
  router.get('/auth/csrf', csrfBootstrapCors);
  router.options('/workflow-v2/hubs/training-requests', trainingRequestCors);
  router.post('/workflow-v2/hubs/training-requests', trainingRequestCors);

  const security = registerSecurityRoutes(router, appConfig, deps);
  const employeeDirectory =
    deps.employeeDirectoryService ??
    createEmployeeDirectoryService({
      repository: deps.employeeDirectoryRepository,
      withConnection: security.db.withConnection,
    });
  const shared = { ...security, employeeDirectory };
  const { wf2Runtime, mountWorkflowRoutes } = prepareWorkflowIntegration(appConfig, deps, shared);

  registerHrRoutes(router, appConfig, deps, { ...shared, wf2Runtime });
  mountWorkflowRoutes(router);

  return router;
}
