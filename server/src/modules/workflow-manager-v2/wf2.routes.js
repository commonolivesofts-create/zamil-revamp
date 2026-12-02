import { Router } from 'express';
import { createRequireCsrfToken } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';
import { sendPaginated, sendSuccess } from '../../shared/responses/apiResponse.js';
import { PERMISSIONS } from './wf2.catalog.js';
import {
  emptyBodySchema,
  emptyQuerySchema,
  exceptionListQuerySchema,
  rowVersionBodySchema,
} from './wf2.validation.js';
import { createFormsController } from './forms/forms.controller.js';
import { registerMappingRoutes } from './mapping/mapping.routes.js';
import { registerWorkflowRoutes } from './workflows/workflows.routes.js';
import { registerTemplateRoutes } from './templates/templates.routes.js';
import { registerDelegationRoutes } from './delegations/delegations.routes.js';
import {
  registerApprovalRoutes,
  registerInformationRoutes,
  registerTransferRoutes,
} from './runtime/approvals.routes.js';
import { registerNotificationRoutes } from './runtime/notifications.routes.js';
import { registerRecoveryRoutes } from './runtime/recovery.routes.js';
import { registerMonitorRoutes } from './runtime/monitor.routes.js';
import { registerRecordWorkflowRoutes } from './runtime/recordWorkflow.routes.js';
import {
  formCreateBodySchema,
  formIdParams,
  formListQuerySchema,
  formRuntimeBodySchema,
  formUpdateBodySchema,
} from './forms/forms.validation.js';

/**
 * Workflow Manager V2, mounted at /api/v1/workflow-v2 (separate from V1's
 * /api/v1/workflow-manager). Every route requires an authenticated session and a
 * WORKFLOW_MANAGER_V2 permission re-evaluated per request; changes also require the session-bound
 * CSRF token. Validation runs after authorization. Lookups are declared before /:id routes.
 */
export function createWf2Router({ services, authenticate, authorize, auditService }) {
  const requireCsrfToken = createRequireCsrfToken({ auditService });
  const guards = (permissions) =>
    permissions.map(([resource, action]) => authorize(resource, action));
  // `access` is one [resource, action] pair or a list of pairs that must all hold.
  const list = (access) => (Array.isArray(access[0]) ? access : [access]);
  const read = (access, schemas = {}) => [
    authenticate,
    ...guards(list(access)),
    validate({ query: emptyQuerySchema, ...schemas }, { fullPaths: true }),
  ];
  const write = (access, schemas = {}) => [
    authenticate,
    requireCsrfToken,
    ...guards(list(access)),
    validate({ query: emptyQuerySchema, body: emptyBodySchema, ...schemas }, { fullPaths: true }),
  ];

  // Record workflow (every form page): access is the form's own resource, checked per record.
  const signedIn = (schemas = {}) => [
    authenticate,
    validate({ query: emptyQuerySchema, ...schemas }, { fullPaths: true }),
  ];
  const signedInWrite = (schemas = {}) => [
    authenticate,
    requireCsrfToken,
    validate({ query: emptyQuerySchema, body: emptyBodySchema, ...schemas }, { fullPaths: true }),
  ];

  const P = PERMISSIONS;
  const forms = createFormsController({ formsService: services.forms });
  const router = Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  registerNotificationRoutes(router, { signedIn, signedInWrite, service: services.notifications });

  // --- Overview ----------------------------------------------------------------------------------
  if (services.recordWorkflow) {
    registerRecordWorkflowRoutes(router, {
      signedIn,
      signedInWrite,
      service: services.recordWorkflow,
    });
  }

  router.get('/overview', ...read([P.OVERVIEW, 'VIEW']), async (_req, res) => {
    sendSuccess(res, await services.overview.overview());
  });

  // --- Form registry -----------------------------------------------------------------------------
  router.get('/lookups/modules', ...read([P.FORMS, 'VIEW']), forms.modules);
  router.get('/lookups/form-codes', ...read([P.FORMS, 'VIEW']), forms.formCodes);
  router.get('/forms', ...read([P.FORMS, 'VIEW'], { query: formListQuerySchema }), forms.listForms);
  router.post(
    '/forms',
    ...write([P.FORMS, 'CREATE'], { body: formCreateBodySchema }),
    forms.createForm,
  );
  router.get('/forms/:formId', ...read([P.FORMS, 'VIEW'], { params: formIdParams }), forms.getForm);
  router.put(
    '/forms/:formId',
    ...write([P.FORMS, 'UPDATE'], { params: formIdParams, body: formUpdateBodySchema }),
    forms.updateForm,
  );
  router.post(
    '/forms/:formId/activate',
    ...write([P.FORMS, 'ACTIVATE'], { params: formIdParams, body: rowVersionBodySchema }),
    forms.activateForm,
  );
  router.post(
    '/forms/:formId/deactivate',
    ...write([P.FORMS, 'DEACTIVATE'], { params: formIdParams, body: rowVersionBodySchema }),
    forms.deactivateForm,
  );
  // A deactivated form that no request used can be removed (its code becomes free again).
  router.delete(
    '/forms/:formId',
    ...write([P.FORMS, 'DEACTIVATE'], { params: formIdParams }),
    forms.deleteForm,
  );
  router.post(
    '/forms/:formId/runtime/enable',
    ...write([P.FORM_RUNTIME, 'ACTIVATE'], { params: formIdParams, body: formRuntimeBodySchema }),
    forms.enableRuntime,
  );
  router.post(
    '/forms/:formId/runtime/disable',
    ...write([P.FORM_RUNTIME, 'DEACTIVATE'], { params: formIdParams, body: formRuntimeBodySchema }),
    forms.disableRuntime,
  );

  // --- Form data mapping (M2) -------------------------------------------------------------------
  registerMappingRoutes(router, { read, write, P, service: services.mappings });

  // --- Workflow designer (M3) ------------------------------------------------------------------
  registerWorkflowRoutes(router, { read, write, P, service: services.workflows });

  // --- Email templates (M4b) --------------------------------------------------------------------
  registerTemplateRoutes(router, { read, write, P, service: services.templates });

  // --- Delegations (M5) -------------------------------------------------------------------------
  registerDelegationRoutes(router, { read, write, P, service: services.delegations });

  // --- Approvals portal (E2) --------------------------------------------------------------------
  registerTransferRoutes(router, { read, write, P, service: services.approvals });
  registerInformationRoutes(router, { write, P, service: services.approvals });
  registerApprovalRoutes(router, { read, write, P, service: services.approvals });

  // --- Monitoring, export and cancelling (E6) --------------------------------------------------
  registerMonitorRoutes(router, {
    read,
    write,
    P,
    monitor: services.monitor,
    approvals: services.approvals,
  });

  // --- Recovery: e-mails, reminders and escalations, closing problems (E5) ----------------------
  registerRecoveryRoutes(router, { read, write, P, service: services.recovery });

  // --- Runtime problems (E1): submissions V2 refused, for administrators to fix -----------------
  router.get(
    '/exceptions',
    ...read([P.RECOVERY, 'MANAGE'], { query: exceptionListQuerySchema }),
    async (req, res) => {
      const { total, items } = await services.runtime.listExceptions(req.query);
      sendPaginated(res, items, { page: req.query.page, limit: req.query.pageSize, total });
    },
  );

  return router;
}
