/*
 * Workflow Manager V2 — M2 form data mapping: the pure validator and record assembler, and the
 * API (dictionary lookups, draft versions, preview, maker/checker publication) over the
 * in-memory repositories. Fixtures mirror the real Personnel Requisition shapes found on Oracle
 * TEST: a header without any enforced key, and REQUESTED_BY (NUMBER) linking to
 * XX_DIGI_EMP_MASTER.EMPLOYEE_NUMBER (VARCHAR2), which is not enforced unique either.
 */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  assembleRecord,
  plain,
  validateMapping,
} from '../src/modules/workflow-manager-v2/mapping/mappingModel.js';
import { mappingConfigSchema } from '../src/modules/workflow-manager-v2/mapping/mapping.validation.js';
import { setupWf2 } from './helpers/wf2Setup.js';

const HEADER = {
  objectType: 'TABLE',
  columns: [
    { name: 'REQUISITION_ID', dataType: 'NUMBER', nullable: false },
    { name: 'REQUISITION_NUMBER', dataType: 'VARCHAR2' },
    { name: 'REQUESTED_BY', dataType: 'NUMBER' },
    { name: 'DEPT_NAME', dataType: 'VARCHAR2' },
    { name: 'BUDGETED_SAL', dataType: 'NUMBER' },
    { name: 'REQUEST_DATE', dataType: 'DATE' },
    { name: 'REQUISITION_STATUS', dataType: 'VARCHAR2' },
    { name: 'ATTACHMENT', dataType: 'BLOB' },
  ],
  uniqueKeys: [],
  rows: [
    {
      REQUISITION_ID: 105637,
      REQUISITION_NUMBER: 'R-105637',
      REQUESTED_BY: 2172,
      DEPT_NAME: 'IT Section',
      BUDGETED_SAL: 9000,
      REQUISITION_STATUS: 'Draft',
    },
    {
      REQUISITION_ID: 105546,
      REQUISITION_NUMBER: 'R-105546',
      REQUESTED_BY: 9999,
      DEPT_NAME: 'HR',
      REQUISITION_STATUS: 'Approved',
    },
    {
      REQUISITION_ID: 105545,
      REQUISITION_NUMBER: 'R-105545',
      REQUESTED_BY: 3001,
      DEPT_NAME: 'HR',
      REQUISITION_STATUS: 'Inprocess',
    },
  ],
};
const EMPLOYEES = {
  objectType: 'TABLE',
  columns: [
    { name: 'USER_ID', dataType: 'NUMBER' },
    { name: 'PERSON_ID', dataType: 'NUMBER' },
    { name: 'EMPLOYEE_NUMBER', dataType: 'VARCHAR2' },
    { name: 'FULL_NAME', dataType: 'VARCHAR2' },
    { name: 'DIVISION', dataType: 'VARCHAR2' },
    { name: 'SUPERVISOR_ID', dataType: 'NUMBER' },
  ],
  uniqueKeys: [{ name: 'PK_XX_DIGI_EMP_MASTER', kind: 'PRIMARY', columns: ['USER_ID'] }],
  rows: [
    {
      USER_ID: 1,
      PERSON_ID: 501,
      EMPLOYEE_NUMBER: '2172',
      FULL_NAME: 'SAYYED, ZAID',
      DIVISION: 'IPP BU',
      SUPERVISOR_ID: 502,
    },
    {
      USER_ID: 2,
      PERSON_ID: 502,
      EMPLOYEE_NUMBER: '1190',
      FULL_NAME: 'MAHMOOD, MOHAMMAD',
      DIVISION: 'IPP BU',
      SUPERVISOR_ID: null,
    },
    // Two rows for 3001: a lookup must report ambiguity, never pick one.
    { USER_ID: 3, PERSON_ID: 503, EMPLOYEE_NUMBER: '3001', FULL_NAME: 'DUP ONE', DIVISION: 'HR' },
    { USER_ID: 4, PERSON_ID: 504, EMPLOYEE_NUMBER: '3001', FULL_NAME: 'DUP TWO', DIVISION: 'HR' },
  ],
};

const CONFIG = () =>
  mappingConfigSchema.validate({
    mode: 'ADVANCED',
    main: { object: 'XXZPI_PER_REQUISITIONS_ALL', key: ['REQUISITION_ID'], keyAttested: true },
    lookups: [
      {
        id: 'requester',
        label: 'Requester',
        parent: 'main',
        object: 'XX_DIGI_EMP_MASTER',
        join: [{ parentColumn: 'REQUESTED_BY', column: 'EMPLOYEE_NUMBER' }],
        required: true,
      },
      {
        id: 'supervisor',
        label: 'Supervisor',
        parent: 'requester',
        object: 'XX_DIGI_EMP_MASTER',
        join: [{ parentColumn: 'SUPERVISOR_ID', column: 'PERSON_ID' }],
      },
    ],
    fields: [
      {
        key: 'requisitionNumber',
        label: 'Requisition number',
        source: 'main',
        column: 'REQUISITION_NUMBER',
        type: 'STRING',
        role: 'RECORD_REFERENCE',
      },
      {
        key: 'requesterNumber',
        label: 'Requester',
        source: 'main',
        column: 'REQUESTED_BY',
        type: 'NUMBER',
        role: 'REQUESTER',
      },
      {
        key: 'department',
        label: 'Department',
        source: 'main',
        column: 'DEPT_NAME',
        type: 'STRING',
        role: 'DEPARTMENT',
      },
      {
        key: 'budget',
        label: 'Budgeted salary',
        source: 'main',
        column: 'BUDGETED_SAL',
        type: 'NUMBER',
        role: 'AMOUNT',
      },
      {
        key: 'division',
        label: 'Division',
        source: 'requester',
        column: 'DIVISION',
        type: 'STRING',
        role: 'DIVISION',
      },
      {
        key: 'supervisorName',
        label: 'Supervisor',
        source: 'supervisor',
        column: 'FULL_NAME',
        type: 'STRING',
      },
    ],
    status: {
      column: 'REQUISITION_STATUS',
      values: {
        DRAFT: 'Draft',
        IN_PROCESS: 'Inprocess',
        APPROVED: 'Approved',
        REJECTED: 'Rejected',
      },
    },
    scope: { type: 'FIELD', field: 'division' },
  }).value;

const snapshot = () => {
  const describe = (name, o) => ({
    objectName: name,
    objectType: o.objectType,
    valid: true,
    columns: o.columns.map((c) => ({ nullable: true, ...c })),
    uniqueKeys: o.uniqueKeys,
  });
  return new Map([
    ['XXZPI_PER_REQUISITIONS_ALL', describe('XXZPI_PER_REQUISITIONS_ALL', HEADER)],
    ['XX_DIGI_EMP_MASTER', describe('XX_DIGI_EMP_MASTER', EMPLOYEES)],
  ]);
};
const codes = (findings, severity) =>
  findings.filter((f) => !severity || f.severity === severity).map((f) => f.code);

describe('V2 mapping model', () => {
  it('accepts the requisition mapping with explicit warnings only', () => {
    const findings = validateMapping(CONFIG(), snapshot());
    assert.deepEqual(codes(findings, 'ERROR'), []);
    assert.deepEqual(codes(findings, 'WARNING').sort(), [
      'JOIN_CONVERTS',
      'KEY_ATTESTED',
      'LOOKUP_NOT_ENFORCED_UNIQUE',
      'LOOKUP_NOT_ENFORCED_UNIQUE',
    ]);
  });

  it('never invents a key: an unenforced key needs the owner attestation', () => {
    const config = CONFIG();
    config.main.keyAttested = false;
    assert.ok(codes(validateMapping(config, snapshot()), 'ERROR').includes('KEY_NOT_ENFORCED'));
  });

  it('reports dictionary, type, role, status and mode problems', () => {
    const config = CONFIG();
    config.mode = 'SIMPLE'; // multi-hop lookup needs Advanced
    config.lookups.push({
      id: 'requester',
      label: 'Again',
      parent: 'main',
      object: 'MISSING_TABLE',
      join: [{ parentColumn: 'REQUEST_DATE', column: 'X' }],
      required: false,
    });
    config.fields.push(
      {
        key: 'department',
        label: 'Dup',
        source: 'main',
        column: 'DEPT_NAME',
        type: 'STRING',
        role: null,
      },
      {
        key: 'blob',
        label: 'Blob',
        source: 'main',
        column: 'ATTACHMENT',
        type: 'STRING',
        role: null,
      },
      {
        key: 'wrongType',
        label: 'Wrong',
        source: 'main',
        column: 'DEPT_NAME',
        type: 'NUMBER',
        role: 'DEPARTMENT',
      },
    );
    config.status.values.REJECTED = 'Approved';
    const errors = codes(validateMapping(config, snapshot()), 'ERROR');
    for (const code of [
      'ADVANCED_REQUIRED',
      'DUPLICATE_ID',
      'OBJECT_NOT_FOUND',
      'DUPLICATE_FIELD',
      'COLUMN_TYPE_UNSUPPORTED',
      'FIELD_TYPE_MISMATCH',
      'ROLE_DUPLICATE',
      'STATUS_VALUE_DUPLICATE',
    ]) {
      assert.ok(errors.includes(code), code);
    }
  });

  it('refuses protected application tables as sources', () => {
    const config = CONFIG();
    config.main.object = 'XX_ZRV_USERS';
    const findings = validateMapping(config, snapshot(), {
      isAllowedObject: (n) => !n.startsWith('XX_ZRV_'),
    });
    assert.ok(codes(findings, 'ERROR').includes('OBJECT_NOT_ALLOWED'));
  });

  it('requires a requester role and the core status values', () => {
    const config = CONFIG();
    config.fields = config.fields.map((f) => ({
      ...f,
      role: f.role === 'REQUESTER' ? null : f.role,
    }));
    config.status.values.IN_PROCESS = null;
    const errors = codes(validateMapping(config, snapshot()), 'ERROR');
    assert.ok(errors.includes('ROLE_MISSING_REQUESTER'));
    assert.ok(errors.includes('STATUS_VALUE_MISSING'));
  });

  const fetcher = () => {
    const tables = { XXZPI_PER_REQUISITIONS_ALL: HEADER, XX_DIGI_EMP_MASTER: EMPLOYEES };
    const calls = [];
    const fetchRows = async (spec) => {
      calls.push(spec);
      return tables[spec.object].rows
        .filter((row) =>
          spec.where.every((w) => w.value !== null && String(row[w.column]) === String(w.value)),
        )
        .slice(0, spec.limit)
        .map((row) => Object.fromEntries(spec.columns.map((c) => [c, row[c] ?? null])));
    };
    return { fetchRows, calls };
  };

  it('assembles a record through multi-hop lookups, binding numbers as text', async () => {
    const { fetchRows, calls } = fetcher();
    const record = await assembleRecord(fetchRows, CONFIG(), { REQUISITION_ID: '105637' });
    assert.equal(record.found, true);
    assert.deepEqual(record.values, {
      requisitionNumber: 'R-105637',
      requesterNumber: 2172,
      department: 'IT Section',
      budget: 9000,
      division: 'IPP BU',
      supervisorName: 'MAHMOOD, MOHAMMAD',
    });
    assert.deepEqual(record.status, { stored: 'Draft', outcome: 'DRAFT' });
    assert.deepEqual(record.issues, []);
    assert.equal(calls[1].where[0].value, '2172', 'NUMBER linking value bound as text');
  });

  it('reports a missing or ambiguous lookup instead of guessing', async () => {
    const { fetchRows } = fetcher();
    const missing = await assembleRecord(fetchRows, CONFIG(), { REQUISITION_ID: '105546' });
    assert.deepEqual(
      missing.issues.map((i) => [i.severity, i.code]),
      [['ERROR', 'LOOKUP_NOT_FOUND']],
    );
    assert.equal(missing.values.division, null);
    const ambiguous = await assembleRecord(fetchRows, CONFIG(), { REQUISITION_ID: '105545' });
    assert.ok(
      ambiguous.issues.some((i) => i.code === 'LOOKUP_AMBIGUOUS' && i.severity === 'ERROR'),
    );
    const none = await assembleRecord(fetchRows, CONFIG(), { REQUISITION_ID: '1' });
    assert.equal(none.found, false);
  });

  it('formats Oracle DATE values from their calendar fields (no time-zone shift)', () => {
    assert.equal(plain(new Date(2026, 10, 23)), '2026-11-23');
    assert.equal(plain(new Date(2026, 10, 23, 14, 5, 0)), '2026-11-23 14:05:00');
    assert.equal(plain(undefined), null);
  });
});

describe('V2 mapping API (M2)', () => {
  let f;
  let formId;
  beforeEach(async () => {
    f = await setupWf2({
      roles: {
        reviewer: [
          'MAPPINGS:VIEW',
          'PUBLICATION:APPROVE',
          'PUBLICATION:REJECT',
          'PUBLICATION:RELEASE',
        ],
      },
    });
    f.wf2.addObject('XXZPI_PER_REQUISITIONS_ALL', HEADER);
    f.wf2.addObject('XX_DIGI_EMP_MASTER', EMPLOYEES);
    f.wf2.addObject('XX_ZRV_USERS', { columns: [{ name: 'USER_ID', dataType: 'NUMBER' }] });
    const res = await f.send('post', '/forms', {
      formCode: 'PERSONNEL_REQUISITION',
      formName: 'Personnel Requisition',
      moduleCode: 'HR_FORMS',
      triggerEvents: ['SUBMIT'],
    });
    formId = res.body.data.formId;
  });

  const draft = async (config = CONFIG()) => {
    const res = await f.send('post', `/forms/${formId}/mappings`, { config });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.data;
  };
  const act = (mapping, action, as = 'admin', body = {}) =>
    f.send(
      'post',
      `/forms/${formId}/mappings/${mapping.mappingId}/${action}`,
      { rowVersion: mapping.rowVersion, ...body },
      as,
    );

  it('lists and describes source objects, never protected tables', async () => {
    const list = await f.get('/lookups/source-objects?search=req');
    assert.equal(list.status, 200);
    assert.deepEqual(
      list.body.data.map((o) => o.objectName),
      ['XXZPI_PER_REQUISITIONS_ALL'],
    );
    const all = await f.get('/lookups/source-objects');
    assert.ok(!all.body.data.some((o) => o.objectName.startsWith('XX_ZRV_')));
    const described = await f.get('/lookups/source-objects/XXZPI_PER_REQUISITIONS_ALL');
    assert.equal(described.body.data.columns[0].label, 'Requisition id');
    assert.equal(described.body.data.columns.find((c) => c.name === 'ATTACHMENT').type, null);
    assert.equal((await f.get('/lookups/source-objects/XX_ZRV_USERS')).status, 400);
    const values = await f.get(
      '/lookups/source-objects/XXZPI_PER_REQUISITIONS_ALL/columns/REQUISITION_STATUS/values',
    );
    assert.deepEqual(values.body.data.map((v) => v.value).sort(), [
      'Approved',
      'Draft',
      'Inprocess',
    ]);
    assert.equal((await f.get('/lookups/source-objects', 'nobody')).status, 403);
  });

  it('creates one open draft at a time, saves work in progress and validates live', async () => {
    const mapping = await draft();
    assert.equal(mapping.versionNo, 1);
    assert.equal(mapping.lifecycleState, 'DRAFT');
    assert.deepEqual(codes(mapping.findings, 'ERROR'), []);
    const second = await f.send('post', `/forms/${formId}/mappings`, { config: CONFIG() });
    assert.equal(second.status, 409);
    assert.equal(second.body.error.code, 'OPEN_VERSION_EXISTS');

    const broken = CONFIG();
    broken.fields = [];
    const saved = await f.send('put', `/forms/${formId}/mappings/${mapping.mappingId}`, {
      config: broken,
      rowVersion: 1,
    });
    assert.equal(saved.status, 200);
    assert.ok(codes(saved.body.data.findings, 'ERROR').includes('FIELDS_MISSING'));
    const staleRes = await f.send('put', `/forms/${formId}/mappings/${mapping.mappingId}`, {
      config: CONFIG(),
      rowVersion: 1,
    });
    assert.equal(staleRes.status, 409);

    const badShape = await f.send('put', `/forms/${formId}/mappings/${mapping.mappingId}`, {
      config: { ...CONFIG(), main: { object: 'x; drop', key: [] } },
      rowVersion: 2,
    });
    assert.equal(badShape.status, 400);
  });

  it('reports a link that finds no match in the latest records (wrong matching column)', async () => {
    const mapping = await draft();
    assert.ok(!codes(mapping.findings, 'ERROR').includes('LOOKUP_NEVER_MATCHES'));
    const wrong = CONFIG();
    // An employee *number* matched to the person id: valid columns, but nothing ever matches.
    wrong.lookups[0].join = [{ parentColumn: 'REQUESTED_BY', column: 'PERSON_ID' }];
    const saved = await f.send('put', `/forms/${formId}/mappings/${mapping.mappingId}`, {
      config: wrong,
      rowVersion: 1,
    });
    assert.equal(saved.status, 200);
    const problem = saved.body.data.findings.find((x) => x.code === 'LOOKUP_NEVER_MATCHES');
    assert.ok(problem, JSON.stringify(saved.body.data.findings));
    assert.equal(problem.severity, 'ERROR');
    assert.equal(problem.path, 'lookups[0].join');
    assert.match(
      problem.message,
      /^Requester: none of the \d+ latest records finds a match \(REQUESTED_BY = PERSON_ID\)/,
    );
  });

  it('previews a real record and lists sample keys', async () => {
    const mapping = await draft();
    const samples = await f.get(`/forms/${formId}/mappings/${mapping.mappingId}/sample-keys`);
    assert.equal(samples.status, 200);
    assert.deepEqual(samples.body.data[0], {
      key: { REQUISITION_ID: 105637 },
      reference: 'R-105637',
    });
    const preview = await f.send('post', `/forms/${formId}/mappings/${mapping.mappingId}/preview`, {
      key: { REQUISITION_ID: '105637' },
    });
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    assert.equal(preview.body.data.values.supervisorName, 'MAHMOOD, MOHAMMAD');
    const missingKey = await f.send(
      'post',
      `/forms/${formId}/mappings/${mapping.mappingId}/preview`,
      { key: { OTHER: '1' } },
    );
    assert.equal(missingKey.status, 400);
  });

  it('runs maker/checker review and publication, retiring the previous version', async () => {
    let mapping = await draft();
    let res = await act(mapping, 'submit');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    mapping = res.body.data;
    assert.equal(mapping.lifecycleState, 'REVIEW');

    // The maker cannot approve their own version (CFG-11); content is frozen while in review.
    res = await act(mapping, 'approve');
    assert.equal(res.status, 403);
    res = await f.send('put', `/forms/${formId}/mappings/${mapping.mappingId}`, {
      config: CONFIG(),
      rowVersion: mapping.rowVersion,
    });
    assert.equal(res.body.error.code, 'VERSION_NOT_EDITABLE');

    res = await act(mapping, 'request-changes', 'reviewer');
    assert.equal(res.status, 400, 'a comment is required to request changes');
    res = await act(mapping, 'approve', 'reviewer');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    mapping = res.body.data;
    assert.equal(mapping.lifecycleState, 'APPROVED');
    res = await act(mapping, 'publish', 'reviewer');
    assert.equal(res.status, 200);
    mapping = res.body.data;
    assert.equal(mapping.lifecycleState, 'PUBLISHED');

    const form = await f.get(`/forms/${formId}`);
    assert.equal(form.body.data.publishedMappingNo, 1);

    // A new version is cloned, published and supersedes version 1 (immutable, CFG-12).
    res = await f.send('post', `/forms/${formId}/mappings`, {
      cloneFromMappingId: mapping.mappingId,
    });
    let next = res.body.data;
    assert.equal(next.versionNo, 2);
    res = await act(mapping, 'submit');
    assert.equal(res.body.error.code, 'INVALID_LIFECYCLE_STATE');
    next = (await act(next, 'submit')).body.data;
    next = (await act(next, 'approve', 'reviewer')).body.data;
    next = (await act(next, 'publish', 'reviewer')).body.data;
    const versions = await f.get(`/forms/${formId}/mappings`);
    assert.deepEqual(
      versions.body.data.map((v) => [v.versionNo, v.lifecycleState]),
      [
        [2, 'PUBLISHED'],
        [1, 'RETIRED'],
      ],
    );
    const history = await f.get(`/forms/${formId}/mappings/${next.mappingId}/history`);
    assert.deepEqual(
      history.body.data.map((h) => h.action),
      ['SUBMIT', 'APPROVE', 'PUBLISH'],
    );
  });

  it('blocks submission of a version with errors and lets the submitter withdraw', async () => {
    const config = CONFIG();
    config.main.keyAttested = false;
    let mapping = await draft(config);
    let res = await act(mapping, 'submit');
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'VERSION_NOT_VALID');
    assert.equal(res.body.error.details[0].message, 'KEY_NOT_ENFORCED');

    res = await f.send('put', `/forms/${formId}/mappings/${mapping.mappingId}`, {
      config: CONFIG(),
      rowVersion: 1,
    });
    mapping = res.body.data;
    mapping = (await act(mapping, 'submit')).body.data;
    res = await act(mapping, 'withdraw');
    assert.equal(res.body.data.lifecycleState, 'DRAFT');
    res = await f.send(
      'delete',
      `/forms/${formId}/mappings/${mapping.mappingId}?rowVersion=${res.body.data.rowVersion}`,
    );
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(f.wf2.state().mappings.length, 0);
  });

  it('publishes a mapping directly — no review — and checks it first', async () => {
    // A draft with a problem is refused with the problems listed.
    const config = CONFIG();
    config.main.keyAttested = false;
    let mapping = await draft(config);
    let res = await act(mapping, 'publish-now');
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'VERSION_NOT_PUBLISHABLE');
    assert.equal(res.body.error.details[0].message, 'KEY_NOT_ENFORCED');

    // Fixed: the person who mapped it publishes it straight away.
    res = await f.send('put', `/forms/${formId}/mappings/${mapping.mappingId}`, {
      config: CONFIG(),
      rowVersion: 1,
    });
    mapping = res.body.data;
    res = await act(mapping, 'publish-now');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.lifecycleState, 'PUBLISHED');
    const history = await f.get(`/forms/${formId}/mappings/${mapping.mappingId}/history`);
    assert.deepEqual(
      history.body.data.map((h) => h.action),
      ['PUBLISH'],
    );

    // A newer version replaces it the same way; the old one is retired.
    res = await f.send('post', `/forms/${formId}/mappings`, {
      cloneFromMappingId: mapping.mappingId,
    });
    const next = (await act(res.body.data, 'publish-now')).body.data;
    assert.equal(next.lifecycleState, 'PUBLISHED');
    const versions = await f.get(`/forms/${formId}/mappings`);
    assert.deepEqual(
      versions.body.data.map((v) => [v.versionNo, v.lifecycleState]),
      [
        [2, 'PUBLISHED'],
        [1, 'RETIRED'],
      ],
    );
    // Only someone who may edit mappings may publish them.
    res = await f.send('post', `/forms/${formId}/mappings`, { cloneFromMappingId: next.mappingId });
    assert.equal((await act(res.body.data, 'publish-now', 'viewer')).status, 403);
  });

  it('publishes a mapping that was sent for review before reviews were dropped', async () => {
    let mapping = (await act(await draft(), 'submit')).body.data;
    assert.equal(mapping.lifecycleState, 'REVIEW');
    const res = await act(mapping, 'publish-now');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    mapping = res.body.data;
    assert.equal(mapping.lifecycleState, 'PUBLISHED');
  });

  it('requires the publication permissions for each step', async () => {
    const mapping = await draft();
    assert.equal((await act(mapping, 'submit', 'viewer')).status, 403);
    assert.equal((await f.get(`/forms/${formId}/mappings`, 'nobody')).status, 403);
  });
});
