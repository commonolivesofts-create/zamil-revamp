import { createDictionaryService } from '../../modules/workflow-manager/mapping/dictionary.service.js';
import { createSourceMappingService } from '../../modules/workflow-manager/sourceMapping.service.js';
import { createWorkflowManagerRouter } from '../../modules/workflow-manager/workflowManager.routes.js';
import { createWorkflowManagerService } from '../../modules/workflow-manager/workflowManager.service.js';
import {
  createWorkflowManagerV2Router,
  createWorkflowRuntime,
} from '../../modules/workflow-manager-v2/index.js';
import { registerRequisitionWorkflow } from '../../modules/hr/recruitment/personnel-requisition/requisition.workflow.js';
import { registerOrientationTrainingWorkflow } from '../../modules/hr/recruitment/orientation-training/orientationTraining.workflow.js';
import { registerProbationEvaluationWorkflow } from '../../modules/hr/recruitment/probation-evaluation/probationEvaluation.workflow.js';
import { registerQualityWorkflows } from '../../modules/quality-technical/quality.workflow.js';
import {
  createHubWorkflowRouter,
  registerHubWorkflows,
} from '../../modules/workflow-manager-v2/integration/hubs/index.js';

/**
 * Prepares the shared Workflow Manager V2 runtime (for form integrations such as requisitions)
 * and returns a route registrar for Workflow Manager V1 (/workflow-manager) and V2 (/workflow-v2).
 */
export function prepareWorkflowIntegration(appConfig, deps, shared) {
  const {
    db,
    authenticate,
    authorize,
    auditService,
    authorizationService,
    delivery,
    employeeDirectory,
  } = shared;
  const wf2EmailsInBackground = deps.wf2EmailsInBackground ?? true;
  const wf2Runtime =
    deps.wf2Runtime ??
    createWorkflowRuntime({
      db,
      repositories: deps.wf2Repositories,
      handlers: deps.wf2FormHandlers,
      delivery,
      linkBase: appConfig.links?.baseUrl ?? null,
      emailsInBackground: wf2EmailsInBackground,
    });
  if (!deps.wf2FormHandlers) {
    registerHubWorkflows();
    registerRequisitionWorkflow({ runtime: wf2Runtime });
    registerOrientationTrainingWorkflow({
      runtime: wf2Runtime,
      repository: deps.orientationTrainingRepository,
      holds: (userId, permission, options) =>
        authorizationService.holds(userId, permission, options),
    });
    registerProbationEvaluationWorkflow({
      runtime: wf2Runtime,
      repository: deps.probationEvaluationRepository,
      holds: (userId, permission, options) =>
        authorizationService.holds(userId, permission, options),
    });
    registerQualityWorkflows({
      runtime: wf2Runtime,
      repository: deps.qualityRepository,
      finalCopyEmail: appConfig.quality?.finalCopyEmail ?? null,
      holds: (userId, permission, options) =>
        authorizationService.holds(userId, permission, options),
    });
  }

  function mountWorkflowRoutes(router) {
    if (!deps.wf2FormHandlers) {
      router.use(
        '/workflow-v2/hubs',
        createHubWorkflowRouter({
          db,
          runtime: wf2Runtime,
          authenticate,
          auditService,
        }),
      );
    }
    // Workflow Manager M1 (Form Registry, Data Source Registry) and M2-A (source version mapping):
    // configuration only. Dictionary reads run READ ONLY on their own LOW-pool connections.
    router.use(
      '/workflow-manager',
      createWorkflowManagerRouter({
        workflowManagerService: createWorkflowManagerService({
          repository: deps.workflowManagerRepository,
          withConnection: db.withConnection,
          withTransaction: db.withTransaction,
          holds: (userId, permission, options) =>
            authorizationService.holds(userId, permission, options),
        }),
        sourceMappingService: createSourceMappingService({
          repository: deps.sourceMappingRepository,
          registryRepository: deps.workflowManagerRepository,
          dictionaryService:
            deps.workflowDictionaryService ??
            createDictionaryService({ withConnection: db.withConnection }),
          withConnection: db.withConnection,
          withTransaction: db.withTransaction,
        }),
        authenticate,
        authorize,
        auditService,
      }),
    );

    // Workflow Manager V2 (docs/workflow-manager-v2/): a separate workstream from the Workflow
    // Manager above, with its own routes, permissions (WORKFLOW_MANAGER_V2) and XX_ZRV_WF2_* tables.
    router.use(
      '/workflow-v2',
      createWorkflowManagerV2Router({
        db,
        repositories: deps.wf2Repositories,
        handlers: deps.wf2FormHandlers,
        delivery,
        linkBase: appConfig.links?.baseUrl ?? null,
        emailsInBackground: wf2EmailsInBackground,
        employeeDirectory,
        holds: (userId, permission, options) =>
          authorizationService.holds(userId, permission, options),
        authenticate,
        authorize,
        auditService,
      }),
    );
  }

  return { wf2Runtime, mountWorkflowRoutes };
}
