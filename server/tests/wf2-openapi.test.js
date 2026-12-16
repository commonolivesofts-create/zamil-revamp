/*
 * Workflow Manager V2 OpenAPI contract: every route of the real V2 router is documented with
 * session security, a WORKFLOW_MANAGER_V2 permission and — for every change — the CSRF header;
 * and nothing is documented that the router does not serve.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadOpenApiSpec } from '../src/routes/docs.routes.js';
import { createHubWorkflowRouter } from '../src/modules/workflow-manager-v2/integration/hubs/index.js';
import { createWf2Router } from '../src/modules/workflow-manager-v2/wf2.routes.js';

const BASE = '/api/v1/workflow-v2';
const noop = (_req, _res, next) => next();

function servedRoutes() {
  const services = new Proxy({}, { get: () => new Proxy({}, { get: () => async () => ({}) }) });
  const router = createWf2Router({
    services,
    authenticate: noop,
    authorize: () => noop,
    auditService: { recordIndependently: async () => {} },
  });
  const hubRouter = createHubWorkflowRouter({
    db: {},
    runtime: {},
    authenticate: noop,
    auditService: { recordIndependently: async () => {} },
    adapters: [],
  });
  const v2Routes = router.stack
    .filter((layer) => layer.route)
    .flatMap((layer) =>
      Object.keys(layer.route.methods).map((method) => [
        method,
        BASE + layer.route.path.replace(/:([A-Za-z]+)/g, '{$1}'),
      ]),
    );
  const hubRoutes = hubRouter.stack
    .filter((layer) => layer.route)
    .flatMap((layer) =>
      Object.keys(layer.route.methods).map((method) => [
        method,
        `${BASE}/hubs` + layer.route.path.replace(/:([A-Za-z]+)/g, '{$1}'),
      ]),
    );
  return [...v2Routes, ...hubRoutes];
}

describe('workflow manager V2 OpenAPI contract', () => {
  it('documents exactly the served routes, with security, permission and CSRF', () => {
    const { paths } = loadOpenApiSpec();
    const served = servedRoutes();
    assert.ok(served.length >= 20);
    const documented = Object.entries(paths)
      .filter(([path]) => path === BASE || path.startsWith(`${BASE}/`))
      .flatMap(([path, item]) => Object.keys(item).map((method) => [method, path]));
    const key = ([m, p]) => `${m.toUpperCase()} ${p}`;
    assert.deepEqual(documented.map(key).sort(), served.map(key).sort());
    for (const [method, path] of served) {
      const operation = paths[path][method];
      assert.deepEqual(operation.security, [{ sessionCookie: [] }], `${method} ${path} security`);
      // Record workflow routes serve every form page: access is the form's own resource.
      if (path.startsWith(`${BASE}/record-workflow`)) {
        assert.match(operation.description, /form's own resource/, `${path} permission`);
      } else if (path.startsWith(`${BASE}/notifications`)) {
        assert.match(operation.description, /signed-in user/, `${path} user scope`);
      } else if (path.startsWith(`${BASE}/hubs/`)) {
        assert.match(
          operation.description,
          /authenticated Zamil employee session/,
          `${path} session`,
        );
      } else {
        assert.match(
          operation.description,
          /WORKFLOW_MANAGER_V2\.[A-Z_]+:[A-Z]+/,
          `${path} permission`,
        );
      }
      const csrf = (operation.parameters ?? []).some(
        (p) => p.$ref === '#/components/parameters/CsrfToken',
      );
      assert.equal(csrf, method !== 'get', `${method} ${path} CSRF header`);
      assert.deepEqual(operation.tags, ['Workflow Manager V2']);
    }
  });
});
