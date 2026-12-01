import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { formIdParams } from '../forms/forms.validation.js';
import {
  formMappingParams,
  mappingCreateBodySchema,
  mappingDeleteQuerySchema,
  mappingUpdateBodySchema,
  previewBodySchema,
  publicationBodySchema,
  sourceColumnParams,
  sourceObjectParams,
  sourceObjectsQuerySchema,
} from './mapping.validation.js';

/**
 * Form mapping routes (A02/A03) on the V2 router. `read`/`write` are the router's guard
 * builders; every mapping route also requires MAPPINGS:VIEW, and publication actions need the
 * matching PUBLICATION permission.
 */
export const MAPPING_TRANSITIONS = Object.freeze([
  ['submit', 'SUBMIT', 'SUBMIT'],
  ['withdraw', 'WITHDRAW', 'SUBMIT'],
  ['approve', 'APPROVE', 'APPROVE'],
  ['request-changes', 'REQUEST_CHANGES', 'REJECT'],
  ['publish', 'PUBLISH', 'RELEASE'],
  ['retire', 'RETIRE', 'CLOSE'],
]);

export function registerMappingRoutes(router, { read, write, P, service }) {
  const VIEW = [P.MAPPINGS, 'VIEW'];
  const ok = (work, status) => async (req, res) => sendSuccess(res, await work(req), status);

  router.get(
    '/lookups/source-objects',
    ...read(VIEW, { query: sourceObjectsQuerySchema }),
    ok((req) => service.listSourceObjects(req.query)),
  );
  router.get(
    '/lookups/source-objects/:objectName',
    ...read(VIEW, { params: sourceObjectParams }),
    ok((req) => service.describeSourceObject(req.params.objectName)),
  );
  router.get(
    '/lookups/source-objects/:objectName/columns/:column/values',
    ...read(VIEW, { params: sourceColumnParams }),
    ok((req) => service.distinctValues(req.params.objectName, req.params.column)),
  );

  const base = '/forms/:formId/mappings';
  router.get(
    base,
    ...read(VIEW, { params: formIdParams }),
    ok((req) => service.listMappings(req.params.formId)),
  );
  router.post(
    base,
    ...write([VIEW, [P.MAPPINGS, 'CREATE']], {
      params: formIdParams,
      body: mappingCreateBodySchema,
    }),
    ok((req) => service.createMapping(req.auth, req.params.formId, req.body), 201),
  );
  router.get(
    `${base}/:mappingId`,
    ...read(VIEW, { params: formMappingParams }),
    ok((req) => service.getMapping(req.params.formId, req.params.mappingId)),
  );
  router.put(
    `${base}/:mappingId`,
    ...write([VIEW, [P.MAPPINGS, 'UPDATE']], {
      params: formMappingParams,
      body: mappingUpdateBodySchema,
    }),
    ok((req) => service.updateMapping(req.auth, req.params.formId, req.params.mappingId, req.body)),
  );
  router.delete(
    `${base}/:mappingId`,
    ...write([VIEW, [P.MAPPINGS, 'DELETE']], {
      params: formMappingParams,
      query: mappingDeleteQuerySchema,
    }),
    ok((req) =>
      service.deleteMapping(req.auth, req.params.formId, req.params.mappingId, req.query),
    ),
  );
  router.get(
    `${base}/:mappingId/sample-keys`,
    ...read(VIEW, { params: formMappingParams }),
    ok((req) => service.sampleKeys(req.params.formId, req.params.mappingId)),
  );
  // POST because the key travels in the body; it reads only (no business write).
  router.post(
    `${base}/:mappingId/preview`,
    ...write(VIEW, { params: formMappingParams, body: previewBodySchema }),
    ok((req) => service.preview(req.params.formId, req.params.mappingId, req.body)),
  );
  router.get(
    `${base}/:mappingId/history`,
    ...read(VIEW, { params: formMappingParams }),
    ok((req) => service.history(req.params.formId, req.params.mappingId)),
  );
  // Mappings are published by the person who maps them — no separate review (2026-11-27).
  router.post(
    `${base}/:mappingId/publish-now`,
    ...write([VIEW, [P.MAPPINGS, 'UPDATE']], {
      params: formMappingParams,
      body: publicationBodySchema,
    }),
    ok((req) =>
      service.transition(
        req.auth,
        req.params.formId,
        req.params.mappingId,
        'PUBLISH_DIRECT',
        req.body,
      ),
    ),
  );
  for (const [path, action, permission] of MAPPING_TRANSITIONS) {
    router.post(
      `${base}/:mappingId/${path}`,
      ...write([VIEW, [P.PUBLICATION, permission]], {
        params: formMappingParams,
        body: publicationBodySchema,
      }),
      ok((req) =>
        service.transition(req.auth, req.params.formId, req.params.mappingId, action, req.body),
      ),
    );
  }
}
