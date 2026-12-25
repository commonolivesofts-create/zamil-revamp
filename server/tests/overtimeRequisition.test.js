import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import request from 'supertest';
import {
  OVERTIME_REQUISITION_FORM_CODE,
  overtimeRequisitionRoutes,
} from '../src/modules/production-planning/overtime-requisition/overtimeRequisition.routes.js';

const CSRF = 'test-csrf-token';
const PROFILE = {
  OWNER_ID: '456',
  REQUESTOR_NAME: 'Synthetic Requester',
  REQUESTOR_EMAIL: ' Synthetic.User@Example.test ',
  MANAGER_NAME: 'Synthetic Manager',
};
const EMPLOYEE = {
  employeeNumber: '1001',
  name: 'Synthetic Employee',
  department: 'Synthetic Dept',
  jobTitle: 'Synthetic Job',
};

/** Fake Oracle connection: answers by SQL shape and records every statement. */
function fixture({
  profile = PROFILE,
  employees = [EMPLOYEE],
  header = { id: '900', status: null },
  detailRow = {
    id: '900',
    isOwner: 1,
    productionManager: 'Accept',
    operationManager: 'Draft',
    adminManager: 'Draft',
  },
  wf2Runtime = null,
  actions = [],
} = {}) {
  const calls = [];
  const connection = {
    async execute(sql, binds) {
      calls.push({ sql, binds });
      if (/xx_zrv_users/i.test(sql)) return { rows: profile ? [profile] : [] };
      if (/^\s*SELECT COUNT\(\*\) AS TOTAL/i.test(sql)) return { rows: [{ TOTAL: 1 }] };
      if (/WITH selected/i.test(sql)) return { rows: [{ id: '900' }] };
      if (/FROM xx_digi_emp_master e/i.test(sql)) return { rows: employees };
      if (/INSERT INTO XXZP.XXPZ_OT_REQ_HEADER/i.test(sql)) {
        return { outBinds: { headerId: ['900'] } };
      }
      if (/FOR UPDATE/i.test(sql)) return { rows: header ? [header] : [] };
      if (/AS "isOwner"/i.test(sql)) {
        const row = Array.isArray(detailRow) ? detailRow.shift() : detailRow;
        return { rows: row ? [row] : [] };
      }
      return { rows: [], rowsAffected: 1 };
    },
  };
  const app = express();
  app.use(express.json());
  app.use(
    overtimeRequisitionRoutes({
      authenticate(req, _res, next) {
        req.auth = { userId: '123', csrfToken: CSRF };
        next();
      },
      authorize(resource, action) {
        assert.equal(resource, 'PRODUCTION_PLANNING.OVERTIME_REQUISITION');
        assert.ok(['VIEW', 'CREATE', 'UPDATE'].includes(action));
        return (_req, _res, next) => {
          actions.push(action);
          next();
        };
      },
      auditService: { recordIndependently: async () => {} },
      db: {
        withConnection: (_pool, work) => work(connection),
        withTransaction: (_pool, work) => work(connection),
      },
      wf2Runtime,
    }),
  );
  app.use((error, _req, res, _next) =>
    res.status(error.statusCode || 500).json({ code: error.code, details: error.details }),
  );
  return { api: request(app), calls, actions };
}

const body = {
  division: 'PKG',
  lines: [{ employeeNumber: '1001', workAssignment: 'Line 3 changeover', date: '2026-03-05' }],
};

test('list binds the session owner and upper-cased email and filters before pagination', async () => {
  const { api, calls } = fixture();
  const response = await api
    .get('/?q=abc&division=AAP&status=Draft&dateFrom=2026-01-01&dateTo=2026-02-01&limit=10')
    .expect(200);
  assert.equal(response.body.pagination.total, 1);
  assert.deepEqual(response.body.data, [{ id: '900' }]);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.deepEqual(calls[0].binds, { userId: '123' });
  for (const { sql, binds } of calls.slice(1)) {
    assert.match(sql, /h\.attribute4 = :owner/);
    assert.match(sql, /UPPER\(TRIM\(h\.requestor_email\)\) = :email/);
    assert.equal(binds.owner, '456');
    assert.equal(binds.email, 'SYNTHETIC.USER@EXAMPLE.TEST');
    assert.equal(binds.q, 'abc');
    assert.equal(binds.division, '300000003618177');
    assert.equal(binds.legacyDivision, 'IBM', 'older CI3 rows store IBM for AAP BU');
    assert.equal(binds.status, 'Draft');
    assert.doesNotMatch(sql, /abc|Synthetic/);
  }
  assert.match(calls[2].sql, /msg_type='OTR'/);
  assert.equal(calls[2].binds.pageSize, 10);
});

test('missing employee mapping fails closed and bad filters never reach Oracle', async () => {
  const missing = fixture({ profile: null });
  await missing.api.get('/').expect(403);
  assert.equal(missing.calls.length, 1);
  const invalid = fixture();
  for (const query of [
    '/?owner=7',
    '/?division=IPP',
    '/?status=Approved',
    '/?dateFrom=2026-02-31',
    '/?dateFrom=2026-03-01&dateTo=2026-02-01',
    '/?limit=101',
  ]) {
    await invalid.api.get(query).expect(400);
  }
  assert.equal(invalid.calls.length, 0);
});

test('detail scopes every query to the owner and shapes approvals', async () => {
  const { api, calls } = fixture();
  const response = await api.get('/900').expect(200);
  assert.equal(response.body.data.isOwner, true);
  assert.deepEqual(response.body.data.approvals, {
    productionManager: 'Accept',
    operationManager: 'Draft',
    adminManager: 'Draft',
  });
  assert.equal(response.body.data.productionManager, undefined);
  for (const { sql, binds } of calls.slice(1)) {
    assert.equal(binds.id, '900');
    assert.equal(binds.owner, '456');
    assert.match(sql, /h\.attribute4 = :owner/);
  }
  assert.match(calls.at(-1).sql, /msg_type='OTR'/);
});

test('detail of someone else is 404 unless the caller is a Workflow Manager V2 participant', async () => {
  const outsider = fixture({ detailRow: null });
  await outsider.api.get('/900').expect(404);
  await outsider.api.get('/abc').expect(400);

  const seen = [];
  const runtime = (holderUserId) => ({
    async timeline(_connection, input) {
      seen.push(input);
      return [{ requesterUserId: 7, tasks: [{ holderUserId, originalUserId: 8 }] }];
    },
  });
  // The owner-scoped read misses; a participant then reads the record without the owner filter.
  const participant = fixture({
    wf2Runtime: runtime(123),
    detailRow: [null, { id: '900', isOwner: 0 }],
  });
  const response = await participant.api.get('/900').expect(200);
  assert.equal(response.body.data.isOwner, false);
  assert.equal(OVERTIME_REQUISITION_FORM_CODE, 'OVERTIME_REQUISITION');
  assert.deepEqual(seen[0], { formCode: 'OVERTIME_REQUISITION', recordKey: { HEADER_ID: '900' } });
  const headerReads = participant.calls.filter(({ sql }) => /AS "isOwner"/.test(sql));
  assert.equal(headerReads.length, 2);
  assert.match(headerReads[0].sql, /WHERE h\.header_id = :id AND \(h\.attribute4 = :owner/);
  assert.doesNotMatch(headerReads[1].sql, /WHERE h\.header_id = :id AND/);
  const lineRead = participant.calls.find(({ sql }) => /XXPZ_OT_REQ_LINE l/.test(sql));
  assert.deepEqual(lineRead.binds, { id: '900' });

  const stranger = fixture({ wf2Runtime: runtime(999), detailRow: null });
  await stranger.api.get('/900').expect(404);
});

test('employee lookup needs CREATE, binds the search and returns only four fields', async () => {
  const { api, calls, actions } = fixture();
  const response = await api.get('/employees?q=10').expect(200);
  assert.deepEqual(response.body.data, [EMPLOYEE]);
  assert.ok(actions.includes('CREATE'));
  assert.deepEqual(calls[1].binds, { q: '10' });
  assert.match(calls[1].sql, /current_emp_flag = 'Y'/);
  assert.match(calls[1].sql, /FETCH FIRST 25 ROWS ONLY/);
  assert.doesNotMatch(calls[1].sql, /salary|allowance|email|nationality/i);
  await api.get('/employees?employeeNumber=1001').expect(200);
  assert.deepEqual(calls[3].binds, { employeeNumber: '1001' });
  await api.get('/employees').expect(200);
  assert.deepEqual(calls[5].binds, { q: null });
  await api.get('/employees?q=1&employeeNumber=1').expect(400);
  await api.get('/employees?employeeNumber=12a').expect(400);
});

test('writes require the CSRF token and their own permission', async () => {
  const { api, calls, actions } = fixture();
  await api.post('/').send(body).expect(403);
  await api.put('/900').send(body).expect(403);
  assert.equal(calls.length, 0);
  await api.post('/').set('X-CSRF-Token', CSRF).send(body).expect(201);
  await api.put('/900').set('X-CSRF-Token', CSRF).send(body).expect(200);
  assert.ok(actions.includes('CREATE'));
  assert.ok(actions.includes('UPDATE'));
});

test('create derives requester and employee details from Oracle, never from the client', async () => {
  const { api, calls } = fixture();
  await api
    .post('/')
    .set('X-CSRF-Token', CSRF)
    .send({ ...body, from: 'Spoofed', to: 'Spoofed' })
    .expect(400);
  await api
    .post('/')
    .set('X-CSRF-Token', CSRF)
    .send({ ...body, lines: [{ ...body.lines[0], name: 'Spoofed', department: 'Spoofed' }] })
    .expect(400);
  assert.equal(calls.length, 0);

  const response = await api.post('/').set('X-CSRF-Token', CSRF).send(body).expect(201);
  assert.equal(response.body.data.id, '900');
  const header = calls.find(({ sql }) => /INSERT INTO XXZP.XXPZ_OT_REQ_HEADER/.test(sql));
  assert.equal(header.binds.requester, 'Synthetic Requester');
  assert.equal(header.binds.manager, 'Synthetic Manager');
  assert.equal(header.binds.email, PROFILE.REQUESTOR_EMAIL);
  assert.equal(header.binds.owner, '456');
  assert.equal(header.binds.division, '300000003618190');
  assert.match(header.binds.uuid, /^[0-9a-f-]{36}$/);
  assert.match(header.sql, /RETURNING HEADER_ID INTO :headerId/);
  const line = calls.find(({ sql }) => /INSERT INTO XXZP.XXPZ_OT_REQ_LINE/.test(sql));
  assert.deepEqual(
    {
      headerId: line.binds.headerId,
      serial: line.binds.serial,
      employeeNumber: line.binds.employeeNumber,
      name: line.binds.name,
      department: line.binds.department,
      jobAssignment: line.binds.jobAssignment,
      workAssignment: line.binds.workAssignment,
      cdate: line.binds.cdate,
      division: line.binds.division,
      createdBy: line.binds.createdBy,
    },
    {
      headerId: '900',
      serial: 1,
      employeeNumber: '1001',
      name: 'Synthetic Employee',
      department: 'Synthetic Dept',
      jobAssignment: 'Synthetic Job',
      workAssignment: 'Line 3 changeover',
      cdate: '05-MAR-2026',
      division: '300000003618190',
      createdBy: 'Synthetic Requester',
    },
  );
});

test('invalid bodies return 400 with field hints; unknown employees return 422', async () => {
  const { api } = fixture();
  const post = (payload) => api.post('/').set('X-CSRF-Token', CSRF).send(payload);
  const bad = [
    {},
    { division: 'IPP', lines: body.lines },
    { division: 'AAP', lines: [] },
    { division: 'AAP', lines: [{ ...body.lines[0], date: '05-03-2026' }] },
    { division: 'AAP', lines: [{ ...body.lines[0], date: '2026-02-30' }] },
    { division: 'AAP', lines: [{ ...body.lines[0], workAssignment: '  ' }] },
    { division: 'AAP', lines: [{ ...body.lines[0], workAssignment: 'x'.repeat(501) }] },
    { division: 'AAP', lines: [{ ...body.lines[0], employeeNumber: '10a' }] },
    { division: 'AAP', lines: [body.lines[0], { ...body.lines[0], workAssignment: 'Other' }] },
    { division: 'AAP', lines: Array.from({ length: 101 }, () => body.lines[0]) },
  ];
  for (const payload of bad) {
    const response = await post(payload).expect(400);
    assert.equal(response.body.code, 'VALIDATION_ERROR');
    assert.ok(Array.isArray(response.body.details.fields));
  }
  const unknown = fixture({ employees: [] });
  const response = await unknown.api.post('/').set('X-CSRF-Token', CSRF).send(body).expect(422);
  assert.equal(response.body.details.field, 'lines[0].employeeNumber');
  assert.equal(
    unknown.calls.some(({ sql }) => /INSERT/.test(sql)),
    false,
  );
});

test('update edits only an owned draft, persists the division and replaces every line', async () => {
  const notOwned = fixture({ header: null });
  await notOwned.api.put('/900').set('X-CSRF-Token', CSRF).send(body).expect(404);
  assert.equal(
    notOwned.calls.some(({ sql }) => /UPDATE XXZP|DELETE|INSERT/.test(sql)),
    false,
  );
  const submitted = fixture({ header: { id: '900', status: 'Inprocess' } });
  await submitted.api.put('/900').set('X-CSRF-Token', CSRF).send(body).expect(409);
  assert.equal(
    submitted.calls.some(({ sql }) => /UPDATE XXZP|DELETE|INSERT/.test(sql)),
    false,
  );
  const { api, calls } = fixture();
  await api.put('/900').set('X-CSRF-Token', CSRF).send(body).expect(200);
  const lock = calls.find(({ sql }) => /FOR UPDATE/.test(sql));
  assert.deepEqual(lock.binds, {
    id: '900',
    owner: '456',
    email: 'SYNTHETIC.USER@EXAMPLE.TEST',
  });
  const update = calls.find(({ sql }) => /UPDATE XXZP.XXPZ_OT_REQ_HEADER/.test(sql));
  assert.match(update.sql, /STATUS IS NULL/);
  assert.equal(update.binds.division, '300000003618190');
  const order = calls
    .map(({ sql }) => (/DELETE/.test(sql) ? 'delete' : /INSERT/.test(sql) ? 'insert' : null))
    .filter(Boolean);
  assert.deepEqual(order, ['delete', 'insert']);
});
