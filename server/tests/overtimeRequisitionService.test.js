import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createOvertimeRequisitionService } from '../src/modules/production-planning/overtime-requisition/overtimeRequisition.service.js';
import {
  legacyDate,
  verifiedLines,
  viewerOf,
} from '../src/modules/production-planning/overtime-requisition/overtimeRequisition.repository.js';

const payload = {
  division: 'AAP',
  lines: [
    { employeeNumber: '1001', workAssignment: ' Packing line ', date: '2026-12-01' },
    { employeeNumber: '1001', workAssignment: 'Packing line', date: '2026-12-02' },
  ],
};

function fixture({
  draft = null,
  profile = { OWNER_ID: '456', REQUESTOR_NAME: 'Synthetic' },
} = {}) {
  const calls = [];
  const repository = {
    viewerOf,
    async requester(_connection, userId) {
      calls.push(['requester', userId]);
      return profile;
    },
    async verifiedLines(_connection, lines) {
      calls.push(['verifiedLines', lines]);
      return { lines: lines.map((line, index) => ({ ...line, line: index + 1 })) };
    },
    async lockDraft(_connection, viewer, id) {
      calls.push(['lockDraft', viewer.owner, id]);
      return draft;
    },
    async insertHeader(_connection, input) {
      calls.push(['insertHeader', input.profile.OWNER_ID, input.division]);
      return '77';
    },
    async updateHeader(_connection, input) {
      calls.push(['updateHeader', input.id, input.division]);
    },
    async insertLines(_connection, input) {
      calls.push(['insertLines', input.headerId, input.lines.length]);
    },
    async detail(_connection, viewer, id) {
      calls.push(['detail', viewer.owner, id]);
      return { id: String(id), status: 'Draft' };
    },
  };
  const service = createOvertimeRequisitionService({
    repository,
    withConnection: async (_pool, work) => work({}),
    withTransaction: async (_pool, work) => work({}),
  });
  return { service, calls };
}

test('creates an owner-mapped draft with trimmed, verified lines and no workflow action', async () => {
  const { service, calls } = fixture();
  const result = await service.saveDraft({ userId: '123' }, null, payload);
  assert.equal(result.id, '77');
  assert.deepEqual(calls[0], ['requester', '123']);
  assert.equal(calls[1][1][0].workAssignment, 'Packing line');
  assert.deepEqual(
    calls.find(([name]) => name === 'insertHeader'),
    ['insertHeader', '456', 'AAP'],
  );
  assert.deepEqual(
    calls.find(([name]) => name === 'insertLines'),
    ['insertLines', '77', 2],
  );
  assert.equal(
    calls.some(([name]) => /workflow|submit/i.test(name)),
    false,
  );
});

test('updates only an owner draft; missing is 404 and submitted is 409', async () => {
  const ok = fixture({ draft: { id: '77', status: null } });
  await ok.service.saveDraft({ userId: '123' }, '77', payload);
  assert.ok(
    ok.calls.some(([name, owner, id]) => name === 'lockDraft' && owner === '456' && id === '77'),
  );
  assert.ok(
    ok.calls.some(
      ([name, id, division]) => name === 'updateHeader' && id === '77' && division === 'AAP',
    ),
  );

  const missing = fixture();
  await assert.rejects(missing.service.saveDraft({ userId: '123' }, '88', payload), {
    statusCode: 404,
  });
  for (const status of ['Inprocess', 'Accepted', 'Rejected']) {
    const submitted = fixture({ draft: { id: '77', status } });
    await assert.rejects(submitted.service.saveDraft({ userId: '123' }, '77', payload), {
      statusCode: 409,
    });
    assert.equal(
      submitted.calls.some(([name]) => name === 'updateHeader' || name === 'insertLines'),
      false,
    );
  }
  const blank = fixture({ draft: { id: '77', status: '  ' } });
  await blank.service.saveDraft({ userId: '123' }, '77', payload);
});

test('rejects unmapped users, duplicate employee dates and client-supplied identity fields', async () => {
  const unmapped = fixture({ profile: null });
  await assert.rejects(unmapped.service.saveDraft({ userId: '123' }, null, payload), {
    statusCode: 403,
  });
  const { service, calls } = fixture();
  const duplicate = { ...payload, lines: [payload.lines[0], { ...payload.lines[0] }] };
  await assert.rejects(service.saveDraft({ userId: '123' }, null, duplicate), (error) => {
    assert.equal(error.statusCode, 400);
    assert.match(error.message, /once per overtime date/);
    return true;
  });
  for (const extra of [{ requestFrom: 'x' }, { email: 'x' }, { status: 'Accepted' }]) {
    await assert.rejects(service.saveDraft({ userId: '123' }, null, { ...payload, ...extra }), {
      statusCode: 400,
    });
  }
  assert.equal(calls.length, 0);
});

test('legacy CDATE uses DD-MON-YYYY and owner email is normalized for binding', () => {
  assert.equal(legacyDate('2026-03-05'), '05-MAR-2026');
  assert.equal(legacyDate('2026-12-31'), '31-DEC-2026');
  assert.deepEqual(viewerOf({ OWNER_ID: '1', REQUESTOR_EMAIL: ' A.b@X.test ' }), {
    owner: '1',
    email: 'A.B@X.TEST',
  });
  assert.deepEqual(viewerOf({ OWNER_ID: '1', REQUESTOR_EMAIL: null }), { owner: '1', email: null });
});

test('verifiedLines binds each distinct number once and rejects unknown employees', async () => {
  const calls = [];
  const connection = (rows) => ({
    async execute(sql, binds) {
      calls.push({ sql, binds });
      return { rows };
    },
  });
  const known = await verifiedLines(
    connection([{ employeeNumber: '1001', name: 'N', department: 'D', jobTitle: 'J' }]),
    payload.lines,
  );
  assert.deepEqual(calls[0].binds, { e0: '1001' });
  assert.match(calls[0].sql, /current_emp_flag = 'Y'/);
  assert.deepEqual(
    known.lines.map(({ line, date, jobAssignment }) => [line, date, jobAssignment]),
    [
      [1, '01-DEC-2026', 'J'],
      [2, '02-DEC-2026', 'J'],
    ],
  );
  const unknown = await verifiedLines(connection([]), payload.lines);
  assert.equal(unknown.field, 'lines[0].employeeNumber');
});
