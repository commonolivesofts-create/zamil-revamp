import { sendPaginated, sendSuccess } from '../../../shared/responses/apiResponse.js';
import { rowVersionBodySchema } from '../wf2.validation.js';
import { publicationBodySchema } from '../mapping/mapping.validation.js';
import { MAPPING_TRANSITIONS } from '../mapping/mapping.routes.js';
import { CONTEXT_RECIPIENTS, PLACEHOLDERS, TEMPLATE_EVENTS } from './templateModel.js';
import {
  templateCreateBodySchema,
  templateDeleteQuerySchema,
  templateDraftPreviewBodySchema,
  templateFormQuerySchema,
  templateGlobalApplyBodySchema,
  templateGlobalStandardBodySchema,
  templateIdParams,
  templateListQuerySchema,
  templatePreviewBodySchema,
  templateUpdateBodySchema,
  templateVersionCreateBodySchema,
  templateVersionDeleteQuerySchema,
  templateVersionParams,
  templateVersionUpdateBodySchema,
} from './templates.validation.js';

/**
 * Email template routes (A07, M4b). Every route requires TEMPLATES:VIEW; changes need the
 * matching TEMPLATES action, publication steps the matching PUBLICATION permission and a
 * test-send TEMPLATES:RUN.
 */
export function registerTemplateRoutes(router, { read, write, P, service }) {
  const VIEW = [P.TEMPLATES, 'VIEW'];
  const ok = (work, status) => async (req, res) => sendSuccess(res, await work(req), status);

  router.get(
    '/lookups/template-vocabulary',
    ...read(VIEW),
    ok(() => ({
      events: TEMPLATE_EVENTS,
      placeholders: Object.entries(PLACEHOLDERS).map(([name, p]) => ({
        name,
        label: p.label,
        events: p.events,
      })),
      contextRecipients: Object.entries(CONTEXT_RECIPIENTS).map(([who, r]) => ({
        who,
        label: r.label,
        events: r.events,
      })),
    })),
  );
  router.get('/templates', ...read(VIEW, { query: templateListQuerySchema }), async (req, res) => {
    const { page, pageSize } = req.query;
    const { total, items } = await service.listTemplates(req.query);
    sendPaginated(res, items, { page, limit: pageSize, total });
  });
  router.post(
    '/templates',
    ...write([VIEW, [P.TEMPLATES, 'CREATE']], { body: templateCreateBodySchema }),
    ok((req) => service.createTemplate(req.auth, req.body), 201),
  );
  router.get(
    '/templates/global',
    ...read(VIEW),
    ok(() => service.getGlobalSummary()),
  );
  router.post(
    '/templates/global-standard',
    ...write([VIEW, [P.TEMPLATES, 'UPDATE']], { body: templateGlobalStandardBodySchema }),
    ok((req) => service.applyGlobalStandard(req.auth, req.body)),
  );
  router.get(
    '/templates/:templateId',
    ...read(VIEW, { params: templateIdParams }),
    ok((req) => service.getTemplate(req.params.templateId)),
  );
  router.put(
    '/templates/:templateId',
    ...write([VIEW, [P.TEMPLATES, 'UPDATE']], {
      params: templateIdParams,
      body: templateUpdateBodySchema,
    }),
    ok((req) => service.updateTemplate(req.auth, req.params.templateId, req.body)),
  );
  // A deactivated template can be removed, freeing its code for reuse. Active ones are in use.
  router.delete(
    '/templates/:templateId',
    ...write([VIEW, [P.TEMPLATES, 'DELETE']], {
      params: templateIdParams,
      query: templateDeleteQuerySchema,
    }),
    ok((req) => service.deleteTemplate(req.auth, req.params.templateId, req.query)),
  );
  for (const [path, active] of [
    ['activate', true],
    ['deactivate', false],
  ]) {
    router.post(
      `/templates/:templateId/${path}`,
      ...write([VIEW, [P.TEMPLATES, 'UPDATE']], {
        params: templateIdParams,
        body: rowVersionBodySchema,
      }),
      ok((req) => service.setTemplateActive(req.auth, req.params.templateId, active, req.body)),
    );
  }
  router.post(
    '/templates/:templateId/apply-global',
    ...write([VIEW, [P.TEMPLATES, 'UPDATE']], {
      params: templateIdParams,
      body: templateGlobalApplyBodySchema,
    }),
    ok((req) => service.applyGlobalTemplate(req.auth, req.params.templateId, req.body)),
  );

  const base = '/templates/:templateId/versions';
  router.post(
    base,
    ...write([VIEW, [P.TEMPLATES, 'CREATE']], {
      params: templateIdParams,
      body: templateVersionCreateBodySchema,
    }),
    ok((req) => service.createVersion(req.auth, req.params.templateId, req.body), 201),
  );
  router.get(
    `${base}/:versionId`,
    ...read(VIEW, { params: templateVersionParams, query: templateFormQuerySchema }),
    ok((req) => service.getVersion(req.params.templateId, req.params.versionId, req.query.formId)),
  );
  router.put(
    `${base}/:versionId`,
    ...write([VIEW, [P.TEMPLATES, 'UPDATE']], {
      params: templateVersionParams,
      query: templateFormQuerySchema,
      body: templateVersionUpdateBodySchema,
    }),
    ok((req) =>
      service.updateVersion(
        req.auth,
        req.params.templateId,
        req.params.versionId,
        req.body,
        req.query.formId,
      ),
    ),
  );
  router.delete(
    `${base}/:versionId`,
    ...write([VIEW, [P.TEMPLATES, 'DELETE']], {
      params: templateVersionParams,
      query: templateVersionDeleteQuerySchema,
    }),
    ok((req) =>
      service.deleteVersion(req.auth, req.params.templateId, req.params.versionId, req.query),
    ),
  );
  router.get(
    `${base}/:versionId/history`,
    ...read(VIEW, { params: templateVersionParams }),
    ok((req) => service.history(req.params.templateId, req.params.versionId)),
  );
  // Live editor draft: renders the exact same branded HTML as a delivered email.
  router.post(
    '/templates/preview-draft',
    ...write(VIEW, { body: templateDraftPreviewBodySchema }),
    ok((req) => service.previewDraft(req.body)),
  );
  // POST because sample values travel in the body; it renders only.
  router.post(
    `${base}/:versionId/preview`,
    ...write(VIEW, { params: templateVersionParams, body: templatePreviewBodySchema }),
    ok((req) => service.preview(req.params.templateId, req.params.versionId, req.body)),
  );
  router.post(
    `${base}/:versionId/test-send`,
    ...write([VIEW, [P.TEMPLATES, 'RUN']], {
      params: templateVersionParams,
      body: templatePreviewBodySchema,
    }),
    ok((req) => service.testSend(req.auth, req.params.templateId, req.params.versionId, req.body)),
  );
  // Email templates are published by the person who writes them — no separate review (2026-11-27).
  router.post(
    `${base}/:versionId/publish-now`,
    ...write([VIEW, [P.TEMPLATES, 'UPDATE']], {
      params: templateVersionParams,
      query: templateFormQuerySchema,
      body: publicationBodySchema,
    }),
    ok((req) =>
      service.transition(
        req.auth,
        req.params.templateId,
        req.params.versionId,
        'PUBLISH_DIRECT',
        req.body,
        req.query.formId,
      ),
    ),
  );
  for (const [path, action, permission] of MAPPING_TRANSITIONS) {
    router.post(
      `${base}/:versionId/${path}`,
      ...write([VIEW, [P.PUBLICATION, permission]], {
        params: templateVersionParams,
        body: publicationBodySchema,
      }),
      ok((req) =>
        service.transition(req.auth, req.params.templateId, req.params.versionId, action, req.body),
      ),
    );
  }
}
