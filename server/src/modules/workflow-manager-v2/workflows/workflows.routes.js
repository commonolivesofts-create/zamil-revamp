import { sendPaginated, sendSuccess } from '../../../shared/responses/apiResponse.js';
import { rowVersionBodySchema } from '../wf2.validation.js';
import { publicationBodySchema } from '../mapping/mapping.validation.js';
import { MAPPING_TRANSITIONS } from '../mapping/mapping.routes.js';
import {
  employeeSearchQuerySchema,
  approverListCheckQuerySchema,
  formFieldsParams,
  versionCreateBodySchema,
  versionDeleteQuerySchema,
  versionUpdateBodySchema,
  resolvePreviewBodySchema,
  simulateBodySchema,
  workflowCloneBodySchema,
  workflowCreateBodySchema,
  workflowIdParams,
  workflowListQuerySchema,
  workflowUpdateBodySchema,
  workflowVersionParams,
} from './workflows.validation.js';

/**
 * Workflow designer routes (A04–A06, M3). Every route requires WORKFLOWS:VIEW; changes need
 * the matching WORKFLOWS action and publication steps the matching PUBLICATION permission.
 */
export function registerWorkflowRoutes(router, { read, write, P, service }) {
  const VIEW = [P.WORKFLOWS, 'VIEW'];
  const ok = (work, status) => async (req, res) => sendSuccess(res, await work(req), status);

  router.get(
    '/lookups/resolvers',
    ...read(VIEW),
    ok(() => service.resolvers()),
  );
  router.get(
    '/lookups/employees',
    ...read(VIEW, { query: employeeSearchQuerySchema }),
    ok((req) => service.searchEmployees(req.query)),
  );
  router.get(
    '/lookups/roles',
    ...read(VIEW),
    ok(() => service.listRoles()),
  );
  router.get(
    '/lookups/approver-list/check',
    ...read(VIEW, { query: approverListCheckQuerySchema }),
    ok((req) => service.checkApproverList(req.query)),
  );
  router.get(
    '/lookups/form-fields/:formId',
    ...read(VIEW, { params: formFieldsParams }),
    ok((req) => service.formFields(req.params.formId)),
  );

  router.get('/workflows', ...read(VIEW, { query: workflowListQuerySchema }), async (req, res) => {
    const { page, pageSize } = req.query;
    const { total, items } = await service.listWorkflows(req.query);
    sendPaginated(res, items, { page, limit: pageSize, total });
  });
  router.post(
    '/workflows',
    ...write([VIEW, [P.WORKFLOWS, 'CREATE']], { body: workflowCreateBodySchema }),
    ok((req) => service.createWorkflow(req.auth, req.body), 201),
  );
  router.get(
    '/workflows/:workflowId',
    ...read(VIEW, { params: workflowIdParams }),
    ok((req) => service.getWorkflow(req.params.workflowId)),
  );
  router.put(
    '/workflows/:workflowId',
    ...write([VIEW, [P.WORKFLOWS, 'UPDATE']], {
      params: workflowIdParams,
      body: workflowUpdateBodySchema,
    }),
    ok((req) => service.updateWorkflow(req.auth, req.params.workflowId, req.body)),
  );
  for (const [path, active] of [
    ['activate', true],
    ['deactivate', false],
  ]) {
    router.post(
      `/workflows/:workflowId/${path}`,
      ...write([VIEW, [P.WORKFLOWS, 'UPDATE']], {
        params: workflowIdParams,
        body: rowVersionBodySchema,
      }),
      ok((req) => service.setWorkflowActive(req.auth, req.params.workflowId, active, req.body)),
    );
  }
  // A deactivated workflow that no request used can be removed with all its versions.
  router.delete(
    '/workflows/:workflowId',
    ...write([VIEW, [P.WORKFLOWS, 'DELETE']], { params: workflowIdParams }),
    ok((req) => service.deleteWorkflow(req.auth, req.params.workflowId)),
  );
  router.post(
    '/workflows/:workflowId/clone',
    ...write([VIEW, [P.WORKFLOWS, 'CREATE']], {
      params: workflowIdParams,
      body: workflowCloneBodySchema,
    }),
    ok((req) => service.cloneWorkflow(req.auth, req.params.workflowId, req.body), 201),
  );

  const base = '/workflows/:workflowId/versions';
  router.post(
    base,
    ...write([VIEW, [P.WORKFLOWS, 'CREATE']], {
      params: workflowIdParams,
      body: versionCreateBodySchema,
    }),
    ok((req) => service.createVersion(req.auth, req.params.workflowId, req.body), 201),
  );
  router.get(
    `${base}/:versionId`,
    ...read(VIEW, { params: workflowVersionParams }),
    ok((req) => service.getVersion(req.params.workflowId, req.params.versionId)),
  );
  router.put(
    `${base}/:versionId`,
    ...write([VIEW, [P.WORKFLOWS, 'UPDATE']], {
      params: workflowVersionParams,
      body: versionUpdateBodySchema,
    }),
    ok((req) =>
      service.updateVersion(req.auth, req.params.workflowId, req.params.versionId, req.body),
    ),
  );
  router.delete(
    `${base}/:versionId`,
    ...write([VIEW, [P.WORKFLOWS, 'DELETE']], {
      params: workflowVersionParams,
      query: versionDeleteQuerySchema,
    }),
    ok((req) =>
      service.deleteVersion(req.auth, req.params.workflowId, req.params.versionId, req.query),
    ),
  );
  // POST because the record key / values travel in the body; it reads only. Reading a real
  // record shows business data, so the mapping permission is required too.
  router.post(
    `${base}/:versionId/resolve`,
    ...write([VIEW, [P.MAPPINGS, 'VIEW']], {
      params: workflowVersionParams,
      body: resolvePreviewBodySchema,
    }),
    ok((req) => service.resolvePreview(req.params.workflowId, req.params.versionId, req.body)),
  );
  // Simulation (M6): the same evaluation plus delegations, timings, actions and rendered
  // emails. Read-only — nothing is saved, no status changes, no email is sent.
  router.post(
    `${base}/:versionId/simulate`,
    ...write([VIEW, [P.MAPPINGS, 'VIEW']], {
      params: workflowVersionParams,
      body: simulateBodySchema,
    }),
    ok((req) => service.simulate(req.params.workflowId, req.params.versionId, req.body)),
  );
  router.get(
    `${base}/:versionId/history`,
    ...read(VIEW, { params: workflowVersionParams }),
    ok((req) => service.history(req.params.workflowId, req.params.versionId)),
  );
  // Workflows are published by the person who designs them — no separate review (2026-11-27).
  router.post(
    `${base}/:versionId/publish-now`,
    ...write([VIEW, [P.WORKFLOWS, 'UPDATE']], {
      params: workflowVersionParams,
      body: publicationBodySchema,
    }),
    ok((req) =>
      service.transition(
        req.auth,
        req.params.workflowId,
        req.params.versionId,
        'PUBLISH_DIRECT',
        req.body,
      ),
    ),
  );
  for (const [path, action, permission] of MAPPING_TRANSITIONS) {
    router.post(
      `${base}/:versionId/${path}`,
      ...write([VIEW, [P.PUBLICATION, permission]], {
        params: workflowVersionParams,
        body: publicationBodySchema,
      }),
      ok((req) =>
        service.transition(req.auth, req.params.workflowId, req.params.versionId, action, req.body),
      ),
    );
  }
}
