import { createWf2Router } from './wf2.routes.js';
import { createFormsService } from './forms/forms.service.js';
import { createOverviewService } from './overview/overview.service.js';
import { createMappingService } from './mapping/mapping.service.js';
import { createPublication } from './publication/publication.service.js';
import { createResolverEngine } from './resolvers/resolverEngine.js';
import { createTemplatesService } from './templates/templates.service.js';
import { createDelegationsService } from './delegations/delegations.service.js';
import { createSubmissionService } from './runtime/submission.service.js';
import { createApprovalsService } from './runtime/approvals.service.js';
import { createNotificationsService } from './runtime/notifications.service.js';
import { createRecoveryService } from './runtime/recovery.service.js';
import { createMonitorService } from './runtime/monitor.service.js';
import { createRecordWorkflowService } from './runtime/recordWorkflow.service.js';
import { createPublishedCache } from './runtime/publishedCache.js';
import { PERMISSIONS } from './wf2.catalog.js';
import { createGenericHandlers } from './integration/genericHandler.js';
import {
  createWorkflowCompatibility,
  createWorkflowsService,
} from './workflows/workflows.service.js';

/**
 * The submission runtime forms call (isLive, submit, sendQueued, timeline), with the
 * application's mail delivery and link base. Form modules get this instance from the API
 * composition, so their submissions send the queued e-mails with working links.
 */
export function createWorkflowRuntime({
  db = {},
  repositories = {},
  handlers,
  delivery,
  linkBase = null,
  emailsInBackground = false,
  // Published template versions read once per process; tests may pass their own (or null).
  publishedCache = createPublishedCache(),
}) {
  return createSubmissionService({
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
    repository: repositories.runtime,
    forms: repositories.forms,
    mappings: repositories.mappings,
    dictionary: repositories.dictionary,
    workflows: repositories.workflows,
    templates: repositories.templates,
    delegations: repositories.delegations,
    resolver: createResolverEngine({ repository: repositories.resolver }),
    handlers,
    genericHandlers: genericHandlersOf(repositories),
    delivery,
    linkBase,
    emailsInBackground,
    publishedCache,
  });
}

/** The generic form connection over the same repositories as the services that use it. */
function genericHandlersOf(repositories = {}) {
  return createGenericHandlers({
    forms: repositories.forms,
    mappings: repositories.mappings,
    dictionary: repositories.dictionary,
    runtime: repositories.runtime,
  });
}

/**
 * Composes Workflow Manager V2 for the API router. `deps` lets tests substitute repositories
 * (deps.wf2Repositories.<area>) and the connection/transaction helpers.
 */
export function createWorkflowManagerV2Router({
  db = {},
  repositories = {},
  handlers,
  delivery,
  linkBase = null,
  emailsInBackground = false,
  employeeDirectory,
  // holds(userId, { moduleCode, resourceCode, actionCode }) from the authorization service.
  holds = async () => false,
  authenticate,
  authorize,
  auditService,
  // Published template versions and workflow designs shared by the router's services.
  publishedCache = createPublishedCache(),
}) {
  const common = { withConnection: db.withConnection, withTransaction: db.withTransaction };
  const publication = createPublication({ versions: repositories.versions });
  const templates = createTemplatesService({
    ...common,
    repository: repositories.templates,
    directory: repositories.directory,
    workflows: repositories.workflows,
    publication,
    delivery,
    linkBase,
  });
  const services = {
    templates,
    notifications: createNotificationsService({
      ...common,
      repository: repositories.runtime,
    }),
    delegations: createDelegationsService({ ...common, repository: repositories.delegations }),
    monitor: createMonitorService({ ...common, repository: repositories.runtime }),
    recovery: createRecoveryService({
      ...common,
      repository: repositories.runtime,
      workflows: repositories.workflows,
      templates: repositories.templates,
      resolver: createResolverEngine({ repository: repositories.resolver }),
      delivery,
      linkBase,
      publishedCache,
    }),
    approvals: createApprovalsService({
      ...common,
      repository: repositories.runtime,
      workflows: repositories.workflows,
      delegations: repositories.delegations,
      templates: repositories.templates,
      resolver: createResolverEngine({ repository: repositories.resolver }),
      delivery,
      linkBase,
      emailsInBackground,
      publishedCache,
      handlers,
      genericHandlers: genericHandlersOf(repositories),
      canRecover: (actor) => {
        const [moduleCode, resourceCode] = PERMISSIONS.RECOVERY.split('.');
        return holds(actor.userId, { moduleCode, resourceCode, actionCode: 'MANAGE' });
      },
      canMonitor: (actor) => {
        const [moduleCode, resourceCode] = PERMISSIONS.MONITOR.split('.');
        return holds(actor.userId, { moduleCode, resourceCode, actionCode: 'VIEW' });
      },
    }),
    runtime: createWorkflowRuntime({
      db,
      repositories,
      handlers,
      delivery,
      linkBase,
      emailsInBackground,
      publishedCache,
    }),
    overview: createOverviewService({ ...common, repository: repositories.overview }),
    forms: createFormsService({
      ...common,
      repository: repositories.forms,
      mappings: repositories.mappings,
      dictionary: repositories.dictionary,
      handlers,
    }),
    mappings: createMappingService({
      ...common,
      repository: repositories.mappings,
      dictionary: repositories.dictionary,
      forms: repositories.forms,
      publication,
      workflowCompatibility: createWorkflowCompatibility({
        repository: repositories.workflows,
        forms: repositories.forms,
      }),
    }),
    workflows: createWorkflowsService({
      ...common,
      repository: repositories.workflows,
      directory: repositories.directory,
      employeeDirectory,
      forms: repositories.forms,
      mappings: repositories.mappings,
      dictionary: repositories.dictionary,
      resolver: createResolverEngine({ repository: repositories.resolver }),
      templates: repositories.templates,
      delegations: repositories.delegations,
      linkBase,
      publication,
    }),
  };
  services.recordWorkflow = createRecordWorkflowService({
    ...common,
    forms: repositories.forms,
    mappings: repositories.mappings,
    dictionary: repositories.dictionary,
    runtime: services.runtime,
    ...(handlers ? { handlers } : {}),
    holds,
  });
  return createWf2Router({ services, authenticate, authorize, auditService });
}
