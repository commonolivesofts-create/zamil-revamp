import { createWf2Router } from './wf2.routes.js';
import { createFormsService } from './forms/forms.service.js';
import { createOverviewService } from './overview/overview.service.js';
import { createMappingService } from './mapping/mapping.service.js';
import { createPublication } from './publication/publication.service.js';

/**
 * Composes Workflow Manager V2 for the API router. `deps` lets tests substitute repositories
 * (deps.wf2Repositories.<area>) and the connection/transaction helpers.
 */
export function createWorkflowManagerV2Router({
  db = {},
  repositories = {},
  handlers,
  authenticate,
  authorize,
  auditService,
}) {
  const common = { withConnection: db.withConnection, withTransaction: db.withTransaction };
  const services = {
    overview: createOverviewService({ ...common, repository: repositories.overview }),
    forms: createFormsService({ ...common, repository: repositories.forms, handlers }),
    mappings: createMappingService({
      ...common,
      repository: repositories.mappings,
      dictionary: repositories.dictionary,
      forms: repositories.forms,
      publication: createPublication({ versions: repositories.versions }),
    }),
  };
  return createWf2Router({ services, authenticate, authorize, auditService });
}
