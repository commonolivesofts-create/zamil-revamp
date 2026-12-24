import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { TOOL_TRIAL, TRIAL, VALIDATION } from '../src/modules/quality-technical/quality.forms.js';
import { creatorIdOf } from '../src/modules/quality-technical/quality.service.js';
import { createQualityWorkflowHandler } from '../src/modules/quality-technical/quality.workflow.js';
import { createAuthStore, testAuthConfig } from './helpers/authFakes.js';
import { createQualityRepository, createQualityRuntime } from './helpers/qualityFakes.js';
import { installRbac, signIn } from './helpers/rbacFakes.js';

const API = '/api/v1/quality-technical';
const TOOL = {
  division: 'AAP',
  priority: 'High',
  machine: 'INJ.1',
  productCode: 'FG1',
  productType: 'Finished Good',
  customerName: 'Example Customer',
  labSamples: 2,
  customerSamples: 3,
  trialReason: 'Mold Modified',
  tests: ['VISUAL', 'DROP_TEST'],
  evidence: { DROP_TEST: { remarks: 'From one metre' } },
  materials: [
    { type: 'RM', item: 'RM100', description: 'Resin', dosage: 98.5, kg: 20 },
    { type: 'MB', item: '', description: '', dosage: null, kg: null },
  ],
};
const TRIAL_BODY = {
  division: 'PKG',
  priority: 'Normal',
  technician: 'Example Technician',
  productCode: 'FG2',
  productType: 'Finished Good',
  customerName: 'Example Customer',
  labSamples: 1,
  customerSamples: 0,
  changes: ['MOLD'],
};
const VALIDATION_BODY = {
  division: 'PKG',
  priority: 'Medium',
  equipment: 'Mold',
  requestDate: '2026-01-05',
  asset: '1001 - Example mold',
  description: 'New mold',
  iqAnswers: { 'IQ.Mold': { 0: 'Y', 4: 'N/A' } },
};

async function setup() {
  const store = createAuthStore();
  const rbac = installRbac(store, { syncPrivilegeFlags: true });
  const add = (employeeNumber, fullName) => {
    store.addEmployee({ employeeNumber, fullName, email: `u${employeeNumber}@example.invalid` });
    return store.addUser(employeeNumber, { passwordHash: 'argon2-hash-placeholder' });
  };
  const users = {
    creator: add('7001', 'Test Creator'),
    planner: add('7002', 'Test Planner'),
    producer: add('7003', 'Test Producer'),
    viewer: add('7004', 'Test Viewer'),
    denied: add('7005', 'Test Denied'),
  };
  const module = rbac.addModule('QUALITY_TECHNICAL');
  const permissions = {};
  const editors = rbac.addRole('QT_EDITOR');
  const viewers = rbac.addRole('QT_VIEWER');
  for (const code of ['TOOL_TRIAL_REQUESTS', 'TRIAL_REQUESTS', 'VALIDATION_REQUESTS']) {
    const resource = rbac.addResource(module, code);
    for (const action of ['VIEW', 'CREATE', 'UPDATE']) {
      const permission = rbac.addPermission(resource, action);
      permissions[`${code}:${action}`] = permission;
      rbac.grant(editors, permission);
      if (action === 'VIEW') rbac.grant(viewers, permission);
    }
  }
  for (const name of ['creator', 'planner', 'producer']) rbac.assign(users[name], editors);
  rbac.assign(users.viewer, viewers);

  const repository = createQualityRepository();
  const handlers = Object.fromEntries(
    [TOOL_TRIAL, TRIAL, VALIDATION].map((form) => [
      form.formCode,
      createQualityWorkflowHandler(form, { repository }),
    ]),
  );
  const { creator, planner, producer } = users;
  const runtime = createQualityRuntime({
    handlerOf: (code) => handlers[code],
    levels: [planner, producer, planner, creator].map((user) => user.userId),
  });
  const disk = new Map();
  const storage = {
    save: async ({ attachmentId, buffer }) => disk.set(attachmentId, buffer),
    read: async ({ attachmentId }) => {
      if (disk.has(attachmentId)) return disk.get(attachmentId);
      throw Object.assign(new Error('missing'), { code: 'ENOENT' });
    },
    remove: async ({ attachmentId }) => disk.delete(attachmentId),
  };
  const app = createApp(testAuthConfig(), {
    checkReadiness: async () => ({ LOW: true, HIGH: true }),
    api: {
      db: store.db,
      authRepository: store.authRepository,
      sessionRepository: store.sessionRepository,
      auditRepository: store.auditRepository,
      authorizationRepository: store.authorizationRepository,
      rbacRepository: store.rbacRepository,
      qualityRepository: repository,
      qualityStorage: storage,
      wf2Runtime: runtime,
    },
  });
  const sessions = {};
  for (const [name, user] of Object.entries(users)) sessions[name] = await signIn(store, user);
  const get = (path, who = 'creator') =>
    request(app).get(`${API}${path}`).set('Cookie', sessions[who].cookie);
  const change = (method, path, who) =>
    request(app)
      [method](`${API}${path}`)
      .set('Cookie', sessions[who].cookie)
      .set('X-CSRF-Token', sessions[who].csrf);
  const send = (method, path, body = {}, who = 'creator') => change(method, path, who).send(body);
  const upload = (path, { field, code, name, content }, who = 'creator') => {
    const call = change('post', path, who).field('field', field);
    if (code) call.field('code', code);
    return call.attach('file', Buffer.from(content), name);
  };
  return {
    app,
    users,
    rbac,
    permissions,
    repository,
    runtime,
    disk,
    sessions,
    handlers,
    get,
    send,
    upload,
  };
}
const ok = (response, status = 200) => {
  assert.equal(response.status, status, JSON.stringify(response.body));
  return response.body.data;
};
const refused = (response, status, code) => {
  assert.equal(response.status, status, JSON.stringify(response.body));
  if (code) assert.equal(response.body.error.code, code);
};

describe('Quality & Technical API', () => {
  let f;
  beforeEach(async () => {
    f = await setup();
  });

  it('needs a session, the permission of the form and a CSRF token', async () => {
    refused(await request(f.app).get(`${API}/trials`), 401);
    refused(await f.get('/trials', 'denied'), 403);
    refused(await f.send('post', '/trials', TRIAL_BODY, 'viewer'), 403);
    ok(await f.get('/trials', 'viewer'));
    const noToken = await request(f.app)
      .post(`${API}/trials`)
      .set('Cookie', f.sessions.creator.cookie)
      .send(TRIAL_BODY);
    refused(noToken, 403);
    f.rbac.override(f.users.creator, f.permissions['TRIAL_REQUESTS:UPDATE'], 'DENY');
    const { id, editable, canSubmit } = ok(await f.send('post', '/trials', TRIAL_BODY), 201);
    assert.deepEqual([editable, canSubmit], [[], false]);
    refused(await f.send('put', `/trials/${id}`), 403);
    refused(await f.send('post', `/trials/${id}/submit`), 403);
  });

  it('creates a tool trial with number, owner, total, lines and remarks', async () => {
    const record = ok(
      await f.send('post', '/tool-trials', { ...TOOL, trialOwner: 'Other', totalSamples: 99 }),
      201,
    );
    assert.equal(record.number, `AAP - 0${record.id}`);
    assert.equal(record.trialOwner, 'Test Creator');
    assert.equal(record.totalSamples, '5');
    assert.equal(record.status, 'DRAFT');
    assert.deepEqual(record.evidence.DROP_TEST, { remarks: 'From one metre', files: [] });
    assert.equal(record.materials.length, 2);
    assert.deepEqual(record.editable, ['product', 'samples', 'reason', 'materials']);
    assert.equal(record.canSubmit, true);
    assert.equal('creatorId' in record || 'uuid' in record, false);

    const changed = ok(await f.send('put', `/tool-trials/${record.id}`, { labSamples: 7 }));
    assert.equal(changed.totalSamples, '10');
    assert.equal(changed.customerName, 'Example Customer');
  });

  it('refuses unknown fields, wrong values, files in the body and too long text', async () => {
    for (const body of [
      { ...TRIAL_BODY, status: 'APPROVED' },
      { ...TRIAL_BODY, priority: 'Urgent' },
      { ...TRIAL_BODY, labSamples: 1.5 },
      { ...TRIAL_BODY, attachments: [] },
      { ...TRIAL_BODY, originatorDate: '2026-02-31' },
      // 60 characters, but 120 bytes in a 100-byte column.
      { ...TRIAL_BODY, customerName: 'م'.repeat(60) },
      { ...TRIAL_BODY, division: '' },
    ])
      refused(await f.send('post', '/trials', body), 400, 'VALIDATION_ERROR');
    refused(
      await f.send('post', '/trials', { ...TRIAL_BODY, plannedMachine: 'INJ.1' }),
      409,
      'SECTION_LOCKED',
    );
    assert.equal(f.repository.state.records.length, 0);
  });

  it('lets only the creator change a draft', async () => {
    const { id } = ok(await f.send('post', '/trials', TRIAL_BODY), 201);
    const other = ok(await f.get(`/trials/${id}`, 'planner'));
    assert.deepEqual([other.editable, other.canSubmit, other.canConsume], [[], false, false]);
    refused(
      await f.send('put', `/trials/${id}`, { customerName: 'X' }, 'planner'),
      409,
      'SECTION_LOCKED',
    );
    refused(await f.send('post', `/trials/${id}/submit`, {}, 'planner'), 403, 'NOT_REQUESTER');
  });

  it('submits a complete request and opens each section at its approval level', async () => {
    const { id } = ok(await f.send('post', '/tool-trials', { ...TOOL, machine: '' }), 201);
    const path = `/tool-trials/${id}`;
    const incomplete = await f.send('post', `${path}/submit`);
    refused(incomplete, 400, 'VALIDATION_ERROR');
    assert.deepEqual(
      incomplete.body.error.details.map((item) => item.field),
      ['machine'],
    );
    ok(await f.send('put', path, { machine: 'INJ.1' }));

    f.runtime.live = false;
    refused(await f.send('post', `${path}/submit`), 409, 'APPROVAL_NOT_LIVE');
    f.runtime.live = true;
    const sent = ok(await f.send('post', `${path}/submit`));
    assert.equal(sent.status, 'INPROCESS');
    assert.deepEqual(sent.editable, []);
    assert.deepEqual(sent.approval, {
      instanceId: '900',
      levelNo: 1,
      levelName: 'L1',
      waitingOn: ['Approver 1'],
    });
    assert.equal(f.runtime.sent.length, 1);
    refused(await f.send('post', `${path}/submit`), 409, 'CANNOT_SUBMIT_STATUS');

    assert.deepEqual(ok(await f.get(path, 'planner')).editable, ['planning']);
    assert.deepEqual(ok(await f.get(path, 'producer')).editable, []);
    ok(await f.send('put', path, { plannedDate: '2026-02-01' }, 'planner'));
    refused(await f.send('put', path, { sprueWeight: '4' }, 'planner'), 409, 'SECTION_LOCKED');
    refused(await f.send('put', path, { machine: 'INJ.2' }), 409, 'SECTION_LOCKED');

    await f.runtime.move(TOOL_TRIAL, id, { level: 2 });
    assert.deepEqual(ok(await f.get(path, 'producer')).editable, ['production']);
    assert.deepEqual(ok(await f.get(path, 'planner')).editable, []);
    await f.runtime.move(TOOL_TRIAL, id, { level: 4 });
    assert.deepEqual(ok(await f.get(path)).editable, ['technical']);
  });

  it('refuses a submission that could not be approved or is not explained', async () => {
    const fieldsOf = async (path, body) => {
      const { id } = ok(await f.send('post', path, body), 201);
      const response = await f.send('post', `${path}/${id}/submit`);
      refused(response, 400, 'VALIDATION_ERROR');
      return response.body.error.details.map((item) => item.field);
    };
    // Production needs a material line for the consumption report.
    assert.deepEqual(await fieldsOf('/tool-trials', { ...TOOL, materials: [] }), ['materials']);
    assert.deepEqual(await fieldsOf('/trials', { ...TRIAL_BODY, changes: ['OTHER'] }), [
      'changeComment',
    ]);
    const over = [{ type: 'RM', item: 'RM100', description: '', dosage: 101, kg: 1 }];
    refused(await f.send('post', '/tool-trials', { ...TOOL, materials: over }), 400);
  });

  it('never takes a user id for an employee number', () => {
    assert.equal(creatorIdOf({ userId: '7001', employeeNumber: '07001' }), '7001');
    for (const employeeNumber of [undefined, null, '', 'A7001'])
      assert.equal(creatorIdOf({ userId: '7001', employeeNumber }), null);
  });

  it('keeps production from approving before the consumption report is complete', async () => {
    const { id } = ok(await f.send('post', '/tool-trials', TOOL), 201);
    ok(await f.send('post', `/tool-trials/${id}/submit`));
    await f.runtime.move(TOOL_TRIAL, id, { level: 2 });
    const { beforeDecision } = f.handlers[TOOL_TRIAL.formCode];
    const decide = (stageNo, action) =>
      beforeDecision(null, { recordKey: { HEADER_ID: id }, stageNo, action });
    const save = (row) =>
      f.send('put', `/tool-trials/${id}/consumption`, { rows: [row] }, 'producer');
    await assert.rejects(decide(2, 'APPROVE'), { statusCode: 409, code: 'CONSUMPTION_REQUIRED' });
    await decide(2, 'REJECT');
    await decide(1, 'APPROVE');

    refused(await save({ item: 'RM999', actualKg: '1', comments: '' }), 409, 'LINES_CHANGED');
    ok(await save({ item: 'RM100', actualKg: '19.5', comments: '' }));
    await assert.rejects(decide(2, 'APPROVE'), { code: 'CONSUMPTION_REQUIRED' });
    const saved = ok(await save({ item: 'RM100', actualKg: '19.5', comments: 'ok' }));
    assert.equal(saved.materials[0].actualKg, '19.5');
    assert.equal(saved.materials[0].kg, '20');
    await decide(2, 'APPROVE');
    assert.equal(f.handlers[TRIAL.formCode].beforeDecision, undefined);
  });

  it('redoes a trial as the next version without the old results', async () => {
    const { id, number } = ok(await f.send('post', '/tool-trials', TOOL), 201);
    const path = `/tool-trials/${id}`;
    refused(await f.send('post', `${path}/revisions`), 409, 'CANNOT_REVISE');
    ok(
      await f.send('put', `${path}/consumption`, {
        rows: [{ item: 'RM100', actualKg: '19', comments: 'ok' }],
      }),
    );
    // The quantities used survive a save of the same material.
    assert.equal(
      ok(await f.send('put', path, { materials: TOOL.materials })).materials[0].actualKg,
      '19',
    );
    const { fileId } = ok(
      await f.upload(`${path}/files`, { field: 'attachments', name: 'a.txt', content: 'plan' }),
      201,
    );
    ok(await f.send('post', `${path}/submit`));
    await f.runtime.move(TOOL_TRIAL, id, { level: 4 });
    ok(await f.send('put', path, { passRedo: 'redo' }));
    refused(await f.send('post', `${path}/revisions`, {}, 'planner'), 409, 'CANNOT_REVISE');
    const copy = ok(await f.send('post', `${path}/revisions`), 201);
    assert.deepEqual(
      [copy.number, copy.version, copy.status, copy.passRedo, copy.latest],
      [number, 2, 'DRAFT', '', true],
    );
    assert.equal(copy.materials[0].item, 'RM100');
    assert.equal(copy.materials[0].actualKg, '');
    refused(await f.send('post', `${path}/revisions`), 409, 'CANNOT_REVISE');

    // Both versions share the file until the last one drops it.
    ok(await f.send('delete', `/tool-trials/${copy.id}/files/${fileId}`));
    assert.equal(f.disk.has(fileId), true);
    assert.equal(ok(await f.get(path)).attachments.length, 1);
  });

  it('restarts a rejected validation and creates its next version', async () => {
    const { id, iqAnswers } = ok(await f.send('post', '/validations', VALIDATION_BODY), 201);
    const path = `/validations/${id}`;
    assert.deepEqual(iqAnswers, { 'IQ.Mold': { 0: 'Y', 4: 'N/A' } });
    refused(await f.send('put', path, { iqAnswers: { 'IQ.Mold': { 75: 'Y' } } }), 400);
    ok(await f.send('post', `${path}/submit`));
    assert.deepEqual(ok(await f.get(path, 'planner')).editable, [
      'iq',
      'validationPlanning',
      'oq',
      'pq',
      'result',
      'confirmation',
    ]);
    assert.deepEqual(ok(await f.get(path, 'producer')).editable, []);
    await f.runtime.move(VALIDATION, id, { outcome: 'REJECTED' });
    assert.equal(ok(await f.get(path)).canRevise, true);
    ok(await f.send('post', `${path}/submit`));
    assert.deepEqual(f.runtime.submissions, ['SUBMIT', 'RESUBMIT']);
    await f.runtime.move(VALIDATION, id, { outcome: 'REJECTED' });
    assert.equal(ok(await f.send('post', `${path}/revisions`), 201).version, 2);
  });

  it('keeps an approved request read-only and returns a withdrawn one to draft', async () => {
    const { id } = ok(await f.send('post', '/trials', TRIAL_BODY), 201);
    const path = `/trials/${id}`;
    ok(await f.send('post', `${path}/submit`));
    await f.runtime.move(TRIAL, id, { outcome: 'WITHDRAWN' });
    assert.equal(ok(await f.get(path)).canSubmit, true);
    ok(await f.send('post', `${path}/submit`));
    await f.runtime.move(TRIAL, id, { outcome: 'APPROVED' });
    const done = ok(await f.get(path));
    assert.deepEqual([done.editable, done.canSubmit, done.canConsume], [[], false, false]);
    refused(
      await f.send('put', `${path}/consumption`, { rows: [{ code: 'RM1', quantity: '2' }] }),
      409,
      'CONSUMPTION_LOCKED',
    );
    refused(await f.send('post', `${path}/revisions`), 409, 'CANNOT_REVISE');
  });

  it('saves free consumption rows and needs code and quantity', async () => {
    const { id } = ok(await f.send('post', '/trials', TRIAL_BODY), 201);
    const save = (row) => f.send('put', `/trials/${id}/consumption`, { rows: [row] });
    refused(await save({ code: '', quantity: '2' }), 400);
    refused(await save({ code: 'RM1', quantity: '-2' }), 400);
    assert.equal(ok(await save({ code: 'RM1', quantity: '2.5' })).consumption[0].quantity, '2.5');
  });

  it('stores, downloads and removes files, and refuses unsafe ones', async () => {
    const { id } = ok(await f.send('post', '/tool-trials', TOOL), 201);
    const path = `/tool-trials/${id}/files`;
    const text = (field, extra) => ({ field, name: 'a.txt', content: 'fine', ...extra });
    const added = ok(await f.upload(path, text('evidence', { code: 'DROP_TEST' })), 201);
    assert.deepEqual([added.fileName, added.sizeBytes], ['a.txt', 4]);
    const record = ok(await f.get(`/tool-trials/${id}`));
    assert.equal(record.evidence.DROP_TEST.files[0].fileId, added.fileId);

    const download = await f.get(`${path}/${added.fileId}`, 'viewer');
    assert.equal(download.status, 200);
    assert.match(download.headers['content-disposition'], /^attachment; filename="?a\.txt/);
    assert.equal(download.headers['x-content-type-options'], 'nosniff');

    for (const file of [
      text('attachments', { name: 'page.html', content: '<html>' }),
      text('attachments', { name: 'fake.pdf' }),
      text('machine'),
      text('evidence'),
    ])
      refused(await f.upload(path, file), 400, 'VALIDATION_ERROR');
    refused(
      await f.upload(path, text('attachments', { content: 'x <?php echo 1' })),
      422,
      'MALWARE_DETECTED',
    );
    refused(await f.upload(path, text('processDocuments')), 409, 'SECTION_LOCKED');
    refused(await f.upload(path, text('attachments'), 'viewer'), 403);
    refused(
      await f.send('delete', `${path}/${added.fileId}`, {}, 'planner'),
      409,
      'SECTION_LOCKED',
    );
    ok(await f.send('delete', `${path}/${added.fileId}`));
    assert.equal(f.disk.size, 0);
    refused(await f.get(`${path}/${added.fileId}`), 404);
  });

  it('takes images only for quality images and at most 20 files per field', async () => {
    const { id } = ok(await f.send('post', '/tool-trials', TOOL), 201);
    const path = `/tool-trials/${id}/files`;
    const image = await f.upload(path, { field: 'qualityImages', name: 'a.txt', content: 'x' });
    refused(image, 400, 'VALIDATION_ERROR');
    assert.match(image.body.error.details[0].message, /images/);
    for (let i = 0; i < 20; i += 1)
      f.repository.state.files.push({
        form: 'tool-trial',
        id,
        uuid: `f${i}`,
        code: 'TTRNEW-ATTACH',
        fileName: 'a.txt',
      });
    const last = await f.upload(path, { field: 'attachments', name: 'b.txt', content: 'x' });
    refused(last, 400, 'VALIDATION_ERROR');
    assert.match(last.body.error.details[0].message, /20 files/);
    assert.equal(f.disk.size, 0);
  });

  it('shows records of the old application read-only', async () => {
    const old = f.repository.add(TRIAL, { creatorId: '7001', fields: { customerName: 'Old' } });
    const path = `/trials/${old.id}`;
    f.repository.state.files.push({
      form: 'trial',
      id: old.id,
      uuid: '',
      code: 'TTR-ATTACH',
      fileName: 'old.pdf',
    });
    const record = ok(await f.get(path));
    assert.deepEqual(
      [record.legacy, record.editable, record.canSubmit, record.canConsume],
      [true, [], false, false],
    );
    assert.deepEqual(record.attachments, [{ fileId: '', fileName: 'old.pdf', sizeBytes: 0 }]);
    refused(await f.send('put', path, { customerName: 'X' }), 409, 'LEGACY_READ_ONLY');
    refused(await f.send('post', `${path}/submit`), 409, 'LEGACY_READ_ONLY');
    refused(await f.get('/trials/99999'), 404);
    refused(await f.send('put', '/trials/99999'), 404);
  });

  it('lists rows with paging and offers only the option lists the form uses', async () => {
    for (let i = 0; i < 3; i += 1) f.repository.add(TRIAL);
    const page = ok(await f.get('/trials?page=2&pageSize=2'));
    assert.deepEqual([page.items.length, page.page, page.pageSize, page.total], [1, 2, 2, 3]);
    assert.equal('creatorId' in page.items[0], false);
    refused(await f.get('/trials?equipment=Mold'), 400);
    refused(await f.get('/trials?from=yesterday'), 400);
    assert.deepEqual(Object.keys(ok(await f.get('/trials/lookups'))), [
      'products',
      'machines',
      'jobOrders',
    ]);
    const { items } = ok(await f.get('/tool-trials/lookups'));
    assert.deepEqual(
      items.map((item) => `${item.type}:${item.value}`),
      ['RM:RM100', 'MB:MB100', 'Additive:MS100', 'Recycle:RG100', 'IL:IL100'],
    );
  });
});

describe('Quality & Technical workflow handlers', () => {
  it('copy the final approval of trials and validations to the configured mailbox', () => {
    const copyOf = (form, finalCopyEmail) =>
      createQualityWorkflowHandler(form, { finalCopyEmail }).approvedCopyTo;
    assert.deepEqual(copyOf(TRIAL, 'ops@example.com'), ['ops@example.com']);
    assert.deepEqual(copyOf(VALIDATION, 'ops@example.com'), ['ops@example.com']);
    assert.equal(copyOf(TOOL_TRIAL, 'ops@example.com'), undefined);
    assert.equal(copyOf(TRIAL, null), undefined);
  });

  it('show a request to viewers and to its approvers only', async () => {
    const repository = createQualityRepository();
    const record = repository.add(TRIAL, { legacy: false });
    const recordKey = { HEADER_ID: record.id };
    const timeline = async () => [{ requesterUserId: 1, tasks: [{ holderUserId: 2 }] }];
    const asked = [];
    const handler = createQualityWorkflowHandler(TRIAL, {
      repository,
      runtime: { timeline },
      holds: async (userId, permission, options) => {
        asked.push([permission, options.connection]);
        return userId === 9;
      },
    });
    const canView = (userId, key = recordKey) => handler.canView('c', { userId, recordKey: key });
    assert.deepEqual(
      [await canView(9), await canView(1), await canView(2), await canView(3)],
      [true, true, true, false],
    );
    assert.equal(await canView(9, { HEADER_ID: '5' }), false);
    assert.deepEqual(asked[0], [
      { moduleCode: 'QUALITY_TECHNICAL', resourceCode: 'TRIAL_REQUESTS', actionCode: 'VIEW' },
      'c',
    ]);
    await assert.rejects(handler.applyStatus('c', { recordKey, status: 'ODD' }));
    await assert.rejects(
      handler.applyStatus('c', { recordKey: { HEADER_ID: '5' }, status: 'APPROVED' }),
    );
  });
});
