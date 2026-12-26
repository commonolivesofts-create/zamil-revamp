import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import request from 'supertest';
import { materialRecycleRoutes } from '../src/modules/production-planning/material-recycle/materialRecycle.routes.js';
import { createMaterialDisposalService } from '../src/modules/production-planning/material-disposal/materialDisposal.service.js';
import { RECYCLE } from '../src/modules/production-planning/material-disposal/materialForms.js';

function fixture(results) {
  const calls = [];
  const resources = new Set();
  const connection = {
    async execute(sql, binds) {
      calls.push({ sql, binds });
      return { rows: results.shift() };
    },
  };
  const app = express();
  app.use(
    materialRecycleRoutes({
      authenticate(req, _res, next) {
        req.auth = { userId: '123' };
        next();
      },
      authorize(resource) {
        resources.add(resource);
        return (_req, _res, next) => next();
      },
      auditService: { recordIndependently: async () => {} },
      db: { withConnection: (_pool, read) => read(connection) },
    }),
  );
  app.use((error, _req, res, _next) => res.status(error.statusCode || 500).end());
  return { api: request(app), calls, resources };
}

test('recycle routes use their own resource and only the recycle request types', async () => {
  const { api, calls, resources } = fixture([[{ OWNER_ID: '456' }], [{ TOTAL: 0 }], []]);
  await api.get('/?type=npi').expect(200);
  assert.deepEqual([...resources], ['PRODUCTION_PLANNING.MATERIAL_RECYCLE']);
  for (const { sql } of calls.slice(1)) {
    assert.match(sql, /form_type IN \('crf-return','reject-material','npi','expired'\)/);
    assert.doesNotMatch(sql, /'sell'|'dispose'/);
  }
  await api.get('/?type=sell').expect(400);
});

test('a recycle draft is stored as CI3 TYPE_OF_FORM sof and rejects disposal types', async () => {
  const calls = [];
  const repository = new Proxy(
    {
      requester: async () => ({ OWNER_ID: '456', REQUESTOR_NAME: 'Requester' }),
      verifiedLines: async () => ({ lines: [{ line: 1, totalCost: 0 }] }),
      insertHeader: async (_connection, values) => {
        calls.push(values);
        return '9';
      },
      detail: async (_connection, _owner, id, form) => ({ id, form: form.key }),
    },
    { get: (target, name) => target[name] ?? (async () => {}) },
  );
  const service = createMaterialDisposalService({
    form: RECYCLE,
    repository,
    withTransaction: (_pool, work) => work({}),
    storage: { save: async () => {}, remove: async () => {} },
  });
  const draft = (type) =>
    JSON.stringify({
      type,
      division: 'PKG',
      lines: [{ code: 'A', subinventory: 'S', quantity: 1 }],
    });
  assert.deepEqual(await service.saveDraft({ userId: '1' }, null, draft('expired')), {
    id: '9',
    form: 'recycle',
  });
  assert.equal(calls[0].form.typeOfForm, 'sof');
  await assert.rejects(service.saveDraft({ userId: '1' }, null, draft('sell')), {
    statusCode: 400,
  });
});

test('a line without a subinventory skips the stock check and stores no subinventory (as CI3)', async () => {
  const { verifiedLines } =
    await import('../src/modules/production-planning/material-disposal/materialDisposal.repository.js');
  const calls = [];
  const connection = {
    async execute(sql, binds) {
      calls.push({ sql, binds });
      return { rows: [{ itemId: '1', description: 'Item', unit: 'Kg', unitCost: 2 }] };
    },
  };
  const result = await verifiedLines(connection, {
    division: 'AAP',
    lines: [{ code: 'A', subinventory: '', quantity: 3 }],
  });
  assert.equal(calls.length, 1, 'no on-hand query');
  assert.doesNotMatch(calls[0].sql, /ONHAND/i);
  assert.equal(result.lines[0].subinventory, null);
  assert.equal(result.lines[0].available, null);
  assert.equal(result.lines[0].totalCost, 6);
});
