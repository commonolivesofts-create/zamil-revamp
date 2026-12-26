import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import request from 'supertest';
import { report } from '../src/modules/operations/material-disposal/materialDisposal.repository.js';
import { materialDisposalRoutes } from '../src/modules/operations/material-disposal/materialDisposal.routes.js';

function fixture(results, { service, csrfToken = undefined } = {}) {
  const calls = [];
  const connection = {
    async execute(sql, binds) {
      calls.push({ sql, binds });
      return { rows: results.shift() };
    },
  };
  const app = express();
  app.use(
    materialDisposalRoutes({
      authenticate(req, res, next) {
        req.auth = { userId: '123', ...(csrfToken ? { csrfToken } : {}) };
        next();
      },
      authorize(resource, action) {
        assert.equal(resource, 'OPERATIONS.MATERIAL_DISPOSAL');
        assert.ok(['VIEW', 'CREATE', 'UPDATE'].includes(action));
        return (_req, _res, next) => next();
      },
      auditService: { recordIndependently: async () => {} },
      db: { withConnection: (_pool, read) => read(connection) },
      service,
    }),
  );
  app.use((error, _req, res, _next) => res.status(error.statusCode || 500).end());
  return { api: request(app), calls };
}
test('inventory search binds the division organization and excludes monetary fields', async () => {
  const { api, calls } = fixture([[{ OWNER_ID: '456' }], [], [{ OWNER_ID: '456' }], []]);
  await api.get('/inventory?division=AAP&q=AB').expect(200);
  await api.get('/inventory?division=PKG&code=AB').expect(200);
  assert.deepEqual(calls[1].binds, { organization: '300000003595398', q: 'AB' });
  assert.deepEqual(calls[3].binds, { organization: '300000003595383', code: 'AB' });
  assert.match(calls[3].sql, /SUM\(s.transaction_quantity\)/i);
  for (const { sql } of calls) assert.doesNotMatch(sql, /item_cost|total_cost|unit_cost/i);
});
test('inventory lookup refuses ambiguous searches and unrecognized divisions', async () => {
  const { api, calls } = fixture([]);
  await api.get('/inventory?division=AAP&q=AB&code=AB').expect(400);
  await api.get('/inventory?division=unknown&code=AB').expect(400);
  assert.equal(calls.length, 0);
});
test('disposal report binds legacy owner and filters before pagination', async () => {
  const { api, calls } = fixture([[{ OWNER_ID: '456' }], [{ TOTAL: 1 }], [{ id: '7' }]]);
  const response = await api.get('/?q=abc&limit=15&dateFrom=2025-01-02').expect(200);
  assert.equal(response.body.pagination.total, 1);
  assert.deepEqual(response.body.data, [{ id: '7' }]);
  for (const { sql, binds } of calls.slice(1)) {
    assert.match(sql, /requested_by\s*=\s*:owner/i);
    assert.equal(binds.owner, '456');
    assert.equal(binds.q, 'abc');
    assert.doesNotMatch(sql, /abc|reject-material/i);
  }
});
test('missing mapping, unauthorized header and bad filter fail closed', async () => {
  const missing = fixture([[]]);
  await missing.api.get('/').expect(403);
  assert.equal(missing.calls.length, 1);
  const other = fixture([[{ OWNER_ID: '456' }], []]);
  await other.api.get('/8').expect(404);
  assert.equal(other.calls.length, 2);
  const invalid = fixture([]);
  await invalid.api.get('/?owner=7').expect(400);
  await invalid.api.get('/?dateFrom=2026-02-31').expect(400);
  await invalid.api.get('/?type=reject-material').expect(400);
  assert.equal(invalid.calls.length, 0);
});
test('detail filters each query by owner and excludes cost columns', async () => {
  const { api, calls } = fixture([
    [{ OWNER_ID: '456' }],
    [{ id: '7' }],
    [{ ownerId: '456', businessUnit: '300000003618177' }],
    [],
    [],
    [],
  ]);
  const result = await api.get('/7').expect(200);
  assert.deepEqual(result.body.data, {
    id: '7',
    isOwner: true,
    businessUnit: '300000003618177',
    lines: [],
    history: [],
    attachments: [],
  });
  for (const { sql, binds } of calls.slice(1)) {
    assert.equal(binds.owner, '456');
    assert.equal(binds.id, '7');
    assert.match(sql, /requested_by\s*=\s*:owner/i);
    assert.doesNotMatch(sql, /unit_cost|total_cost|book_value|gain_loss_value/i);
  }
});

test('draft endpoints require CSRF, apply their distinct permissions, and return downloads safely', async () => {
  const calls = [];
  const service = {
    async saveDraft(_auth, id, draft, files) {
      calls.push(['saveDraft', id, draft, files.length]);
      return { id: id ?? '77', reference: 'AAP BU-77', status: 'Draft' };
    },
    async readAttachment(_auth, headerId, attachmentId) {
      calls.push(['readAttachment', headerId, attachmentId]);
      return { fileName: 'support.pdf', buffer: Buffer.from('%PDF-1.4') };
    },
  };
  const actions = [];
  const app = express();
  app.use(
    materialDisposalRoutes({
      authenticate(req, _res, next) {
        req.auth = { userId: '123', csrfToken: 'test-csrf-token' };
        next();
      },
      authorize(_resource, action) {
        actions.push(action);
        return (_req, _res, next) => next();
      },
      auditService: { recordIndependently: async () => {} },
      db: { withConnection: async (_pool, read) => read({}) },
      service,
    }),
  );
  app.use((error, _req, res, _next) => res.status(error.statusCode || 500).end());

  await request(app)
    .post('/')
    .field('draft', JSON.stringify({ type: 'dispose' }))
    .expect(403);
  await request(app)
    .post('/')
    .set('X-CSRF-Token', 'test-csrf-token')
    .field('draft', JSON.stringify({ type: 'dispose' }))
    .expect(201);
  await request(app)
    .put('/77')
    .set('X-CSRF-Token', 'test-csrf-token')
    .field('draft', JSON.stringify({ type: 'dispose' }))
    .expect(200);
  const download = await request(app).get('/77/attachments/91').expect(200);

  assert.match(download.headers['content-disposition'], /attachment/);
  assert.equal(download.headers['x-content-type-options'], 'nosniff');
  assert.deepEqual(
    calls.map(([name, id]) => [name, id]),
    [
      ['saveDraft', null],
      ['saveDraft', '77'],
      ['readAttachment', '77'],
    ],
  );
  assert.ok(actions.includes('CREATE'));
  assert.ok(actions.includes('UPDATE'));
  assert.ok(actions.includes('VIEW'));
});

test('workflow participants may read a request; others and unregistered forms may not', async () => {
  const { isApprovalParticipant } =
    await import('../src/modules/operations/material-disposal/materialDisposal.routes.js');
  const cycles = [{ requesterUserId: 7, tasks: [{ holderUserId: 9, originalUserId: 8 }] }];
  const runtime = (result) => ({
    async timeline(_connection, { formCode, recordKey }) {
      assert.equal(formCode, 'MATERIAL_DISPOSAL');
      assert.deepEqual(recordKey, { HEADER_ID: '42' });
      if (result instanceof Error) throw result;
      return result;
    },
  });
  for (const userId of ['7', '8', '9']) {
    assert.equal(await isApprovalParticipant(runtime(cycles), {}, { userId, headerId: 42 }), true);
  }
  assert.equal(
    await isApprovalParticipant(runtime(cycles), {}, { userId: '10', headerId: 42 }),
    false,
  );
  assert.equal(await isApprovalParticipant(null, {}, { userId: '7', headerId: 42 }), false);
  const missing = Object.assign(new Error('Form not found'), { statusCode: 404 });
  assert.equal(
    await isApprovalParticipant(runtime(missing), {}, { userId: '7', headerId: 42 }),
    false,
  );
  await assert.rejects(
    isApprovalParticipant(runtime(new Error('db down')), {}, { userId: '7', headerId: 42 }),
    /db down/,
  );
});

test('the Approved status filter also finds older rows stored as Approved', async () => {
  const statements = [];
  const connection = {
    execute: async (sql, binds) => {
      statements.push({ sql, binds });
      return { rows: [] };
    },
  };
  for (const status of ['Accepted', 'Rejected'])
    await report(connection, 1, { page: 1, limit: 10, status }).catch(() => {});
  const [accepted] = statements.filter(({ binds }) => binds.status === 'Accepted');
  const [rejected] = statements.filter(({ binds }) => binds.status === 'Rejected');
  assert.match(accepted.sql, /TRIM\(h\.request_status\) IN \(:status,'Approved'\)/);
  assert.match(rejected.sql, /NVL\(TRIM\(h\.request_status\),'Draft'\) = :status/);
});
