import { Router } from 'express';
import { materialDisposalRoutes } from '../modules/operations/material-disposal/materialDisposal.routes.js';
import { materialRecycleRoutes } from '../modules/operations/material-recycle/materialRecycle.routes.js';
import { overtimeRequisitionRoutes } from '../modules/operations/overtime-requisition/overtimeRequisition.routes.js';
import { overtimeRegisterRoutes } from '../modules/operations/overtime-register/overtimeRegister.routes.js';
import { createOriginCheck } from '../middleware/csrf.js';
import { createActivityAuditMiddleware } from '../middleware/activityAudit.js';
import { createCredentialedCors } from '../middleware/credentialedCors.js';
import { createEmployeeDirectoryService } from '../modules/employee-directory/employeeDirectory.service.js';
import { registerHrRoutes } from './registrars/hr.routes.js';
import { registerTechnicalRoutes } from './registrars/technical.routes.js';
import { registerSecurityRoutes } from './registrars/security.routes.js';
import { prepareWorkflowIntegration } from './registrars/workflow.routes.js';
import { registerTrainingHubRoutes } from '../modules/training-hub/trainingHub.module.js';
import { registerAttendanceRoutes } from '../modules/attendance/attendance.module.js';
import { registerExpenseHubRoutes } from '../modules/expense-hub/expenseHub.module.js';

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
  router.use(createActivityAuditMiddleware());

  // The hubs run on separate origins and call only these two Zamil endpoints directly. Keep
  // credentialed CORS scoped to the CSRF bootstrap and the V2 hub-form submission route.
  const csrfBootstrapCors = createCredentialedCors({
    allowedOrigins: appConfig.auth.allowedOrigins,
    methods: ['GET'],
  });
  const hubSubmitCors = createCredentialedCors({
    allowedOrigins: appConfig.auth.allowedOrigins,
    methods: ['POST'],
    headers: ['Content-Type', 'X-CSRF-Token'],
  });
  router.options('/auth/csrf', csrfBootstrapCors);
  router.get('/auth/csrf', csrfBootstrapCors);
  router.options('/workflow-v2/hubs/:formCode', hubSubmitCors);
  router.post('/workflow-v2/hubs/:formCode', hubSubmitCors);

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
  registerTrainingHubRoutes(router, appConfig, deps, shared);
  registerAttendanceRoutes(router, appConfig, deps, shared);
  registerExpenseHubRoutes(router, appConfig, deps, { ...shared, wf2Runtime });
  router.use('/operations/material-disposal', materialDisposalRoutes({ ...shared, wf2Runtime }));
  router.use('/operations/material-recycle', materialRecycleRoutes({ ...shared, wf2Runtime }));
  router.use(
    '/operations/overtime-requisition',
    overtimeRequisitionRoutes({ ...shared, wf2Runtime }),
  );
  router.use('/operations/overtime-register', overtimeRegisterRoutes(shared));
  registerTechnicalRoutes(router, appConfig, deps, { ...shared, wf2Runtime });
  mountWorkflowRoutes(router);

  return router;
}
