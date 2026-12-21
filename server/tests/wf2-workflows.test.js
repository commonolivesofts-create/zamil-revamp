/*
 * Workflow Manager V2 — M3 workflow designer: pure design rules (validation, conditions, route
 * selection, bindings) and the API (workflows, versions, bindings to several forms, lookups,
 * maker/checker publication, cross-workflow route conflicts and mapping compatibility).
 */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import Joi from 'joi';
import { validate } from '../src/middleware/validate.js';
import {
  defaultDesign,
  defaultLevel,
  evaluateCondition,
  selectRoute,
  scopesOverlap,
  suggestFieldMap,
  typesCompatible,
  validateBinding,
  validateDesign,
  windowsOverlap,
} from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { designSchema } from '../src/modules/workflow-manager-v2/workflows/workflows.validation.js';
import { setupWf2 } from './helpers/wf2Setup.js';

const codes = (findings, severity = 'ERROR') =>
  findings.filter((f) => f.severity === severity).map((f) => f.code);

it('reports the complete nested field path for V2 save errors', () => {
  const config = defaultDesign();
  config.routes[0].levels[0].approvers[0].depth = 9;
  let failure;
  validate({ body: Joi.object({ config: designSchema }) }, { fullPaths: true })(
    { body: { config } },
    {},
    (error) => {
      failure = error;
    },
  );
  assert.equal(failure?.details[0]?.field, 'config.routes[0].levels[0].approvers[0].depth');
});

/** The legacy Personnel Requisition route (REQF), expressed as configuration. */
const LEGACY_PR_LEVELS = [
  {
    ...defaultLevel('supervisor', 'Direct supervisor'),
    approvers: [{ type: 'SUPERVISOR', depth: 1, field: 'requester' }],
  },
  {
    ...defaultLevel('secondLine', "Supervisor's supervisor"),
    approvers: [{ type: 'SUPERVISOR', depth: 2, field: 'requester' }],
  },
  {
    ...defaultLevel('hr', 'HR'),
    approvers: [{ type: 'EMPLOYEE', employeeNumber: '2280', displayName: 'HR approver' }],
  },
  {
    ...defaultLevel('hrManager', 'HR manager'),
    approvers: [{ type: 'EMPLOYEE', employeeNumber: '1190', displayName: 'TEST, APPROVER' }],
    fyi: [{ type: 'REQUESTER' }],
  },
];

const design = (overrides = {}) =>
  designSchema.validate({
    fields: [
      { key: 'requester', label: 'Requester', type: 'STRING', role: 'REQUESTER' },
      { key: 'division', label: 'Division', type: 'STRING', role: 'DIVISION' },
      { key: 'amount', label: 'Amount', type: 'NUMBER', role: 'AMOUNT' },
    ],
    routes: [{ id: 'main', name: 'Main route', condition: null, levels: LEGACY_PR_LEVELS }],
    ...overrides,
  }).value;

describe('V2 workflow design rules', () => {
  it('accepts the legacy requisition route as a standard design', () => {
    assert.deepEqual(codes(validateDesign(design(), 'STANDARD')), []);
    assert.deepEqual(codes(validateDesign(defaultDesign(), 'STANDARD')), []);
  });

  it('enforces standard mode, reachable routes, a defined no-match outcome and unique routes', () => {
    const conditioned = {
      op: 'AND',
      rules: [{ field: 'division', operator: 'EQUALS', value: 'AAP BU' }],
    };
    const config = design({
      routes: [
        { id: 'a', name: 'Default', condition: null, levels: LEGACY_PR_LEVELS },
        { id: 'b', name: 'IPP', condition: conditioned, levels: LEGACY_PR_LEVELS },
        { id: 'c', name: 'IPP again', condition: conditioned, levels: LEGACY_PR_LEVELS },
      ],
    });
    assert.ok(codes(validateDesign(config, 'STANDARD')).includes('STANDARD_SINGLE_ROUTE'));
    const errors = codes(validateDesign(config, 'ADVANCED'));
    assert.ok(errors.includes('ROUTE_UNREACHABLE_AFTER_DEFAULT'));
    assert.ok(errors.includes('ROUTE_DUPLICATE_CONDITION'));
  });

  it('checks condition fields, operators and typed values', () => {
    const config = design({
      routes: [
        {
          id: 'big',
          name: 'Big amounts',
          condition: {
            op: 'AND',
            rules: [
              { field: 'amount', operator: 'CONTAINS', value: '5' },
              { field: 'amount', operator: 'GREATER_THAN', value: 'lots' },
              { field: 'unknown', operator: 'EQUALS', value: 'x' },
              { op: 'OR', rules: [{ field: 'division', operator: 'IN', values: [] }] },
            ],
          },
          levels: LEGACY_PR_LEVELS,
        },
        { id: 'other', name: 'Others', condition: null, levels: LEGACY_PR_LEVELS },
      ],
    });
    const errors = codes(validateDesign(config, 'ADVANCED'));
    for (const code of [
      'OPERATOR_NOT_FOR_TYPE',
      'VALUE_TYPE_MISMATCH',
      'FIELD_UNKNOWN',
      'VALUE_MISSING',
    ]) {
      assert.ok(errors.includes(code), code);
    }
  });

  it('checks levels: approvers, quorum, approve action, escalation and requester role', () => {
    const level = {
      ...defaultLevel('l1', 'Committee'),
      mode: 'QUORUM',
      quorum: 3,
      approvers: [
        { type: 'EMPLOYEE', employeeNumber: '1' },
        { type: 'EMPLOYEE', employeeNumber: '2' },
      ],
      actions: ['REJECT'],
      sla: { dueHours: 48, reminderEveryHours: null, escalateAfterHours: 72, escalateTo: null },
    };
    const empty = {
      ...defaultLevel('l2', 'Nobody'),
      approvers: [{ type: 'SUPERVISOR', depth: 1, field: 'nope' }],
    };
    const config = design({
      routes: [
        {
          id: 'main',
          name: 'Main',
          condition: null,
          levels: [level, { ...empty, approvers: [] }, empty],
        },
      ],
    });
    const errors = codes(validateDesign(config, 'STANDARD'));
    for (const code of [
      'QUORUM_TOO_HIGH',
      'APPROVE_REQUIRED',
      'ESCALATION_TARGET_MISSING',
      'APPROVERS_MISSING',
      'FIELD_UNKNOWN',
    ]) {
      assert.ok(errors.includes(code), code);
    }
    const noRequester = design({
      fields: [{ key: 'division', label: 'Division', type: 'STRING', role: null }],
    });
    assert.ok(codes(validateDesign(noRequester, 'STANDARD')).includes('ROLE_MISSING_REQUESTER'));
    // A role may resolve to several people, so a quorum above the rule count is allowed.
    const roleQuorum = design({
      routes: [
        {
          id: 'main',
          name: 'Main',
          condition: null,
          levels: [
            {
              ...level,
              actions: ['APPROVE'],
              sla: defaultLevel('x', 'x').sla,
              approvers: [{ type: 'ROLE', roleCode: 'FIN_MGR' }],
            },
          ],
        },
      ],
    });
    assert.deepEqual(codes(validateDesign(roleQuorum, 'STANDARD')), []);
  });

  it('evaluates typed AND/OR conditions and selects the first matching route', () => {
    const fields = design().fields;
    const big = {
      op: 'AND',
      rules: [{ field: 'amount', operator: 'GREATER_OR_EQUAL', value: '50000' }],
    };
    const aap = {
      op: 'OR',
      rules: [
        { field: 'division', operator: 'IN', values: ['AAP BU', 'Shared Services'] },
        { field: 'division', operator: 'IS_EMPTY' },
      ],
    };
    assert.equal(evaluateCondition(big, { amount: 60000 }, fields), true);
    assert.equal(evaluateCondition(big, { amount: null }, fields), false);
    assert.equal(
      evaluateCondition(aap, { division: ' ipp bu ' }, fields),
      true,
      'trimmed, case-insensitive text',
    );
    const pkg = {
      op: 'AND',
      rules: [{ field: 'division', operator: 'EQUALS', value: 'PKG BU' }],
    };
    assert.equal(evaluateCondition(pkg, { division: 'FPP BU' }, fields), true);
    assert.equal(evaluateCondition(pkg, { division: 'PKG' }, fields), true);
    assert.equal(evaluateCondition(aap, { division: null }, fields), true);
    const config = design({
      routes: [
        { id: 'big', name: 'Big', condition: big, levels: LEGACY_PR_LEVELS },
        { id: 'aap', name: 'AAP', condition: aap, levels: LEGACY_PR_LEVELS },
      ],
    });
    assert.equal(selectRoute(config, { amount: 90000, division: 'AAP BU' }).id, 'big');
    assert.equal(selectRoute(config, { amount: 10, division: 'AAP BU' }).id, 'aap');
    assert.equal(
      selectRoute(config, { amount: 10, division: 'Production' }),
      null,
      'no match → exception',
    );
  });

  it('treats old and renamed BU scopes as overlapping during publication', () => {
    assert.equal(scopesOverlap('IPP BU', 'AAP BU'), true);
    assert.equal(scopesOverlap('FPP', 'PKG'), true);
    assert.equal(scopesOverlap('AAP BU', 'APP BU'), false);
    assert.equal(scopesOverlap('Head Office', 'Head Office'), true);
  });

  it('checks bindings against the form mapping and suggests a field map', () => {
    const mapping = {
      config: {
        lines: [],
        fields: [
          {
            key: 'requesterNumber',
            label: 'Requested by',
            type: 'NUMBER',
            role: 'REQUESTER',
            source: 'main',
          },
          {
            key: 'division',
            label: 'Division',
            type: 'STRING',
            role: 'DIVISION',
            source: 'requester',
          },
          { key: 'budget', label: 'Budget', type: 'NUMBER', role: 'AMOUNT', source: 'main' },
        ],
      },
    };
    const config = design();
    const fieldMap = suggestFieldMap(config, mapping.config);
    assert.deepEqual(fieldMap, {
      requester: 'requesterNumber',
      division: 'division',
      amount: 'budget',
    });
    assert.equal(typesCompatible('STRING', 'NUMBER'), true);
    assert.equal(typesCompatible('NUMBER', 'STRING'), false);
    const form = { formName: 'PR', isActive: true, triggerEvents: ['SUBMIT'] };
    assert.deepEqual(
      validateBinding(config, { eventCode: 'SUBMIT', fieldMap }, { form, mapping }, 'b'),
      [],
    );
    const bad = validateBinding(
      config,
      { eventCode: 'RESUBMIT', fieldMap: { requester: 'requesterNumber', amount: 'division' } },
      { form, mapping },
      'b',
    );
    assert.deepEqual(codes(bad).sort(), [
      'EVENT_NOT_SUPPORTED',
      'FIELD_NOT_MAPPED',
      'FIELD_TYPE_MISMATCH',
    ]);
    assert.deepEqual(
      codes(
        validateBinding(config, { eventCode: 'SUBMIT', fieldMap }, { form, mapping: null }, 'b'),
      ),
      ['MAPPING_NOT_PUBLISHED'],
    );
  });

  it('compares effective windows', () => {
    assert.equal(windowsOverlap({}, {}), true);
    assert.equal(
      windowsOverlap(
        { effectiveTo: '2026-12-01T00:00:00Z' },
        { effectiveFrom: '2026-12-01T00:00:00Z' },
      ),
      false,
    );
    assert.equal(
      windowsOverlap(
        { effectiveFrom: '2026-11-01T00:00:00Z' },
        { effectiveTo: '2026-11-15T00:00:00Z' },
      ),
      true,
    );
  });
});

// --- API --------------------------------------------------------------------------------------------
const TABLE = {
  columns: [
    { name: 'ID', dataType: 'NUMBER' },
    { name: 'REQUESTED_BY', dataType: 'NUMBER' },
    { name: 'DIVISION', dataType: 'VARCHAR2' },
    { name: 'AMOUNT', dataType: 'NUMBER' },
    { name: 'STATUS', dataType: 'VARCHAR2' },
  ],
  uniqueKeys: [{ name: 'PK', kind: 'PRIMARY', columns: ['ID'] }],
};
const MAPPING = (object, { withDivision = true } = {}) => ({
  mode: 'SIMPLE',
  main: { object, key: ['ID'] },
  fields: [
    {
      key: 'requesterNumber',
      label: 'Requested by',
      source: 'main',
      column: 'REQUESTED_BY',
      type: 'NUMBER',
      role: 'REQUESTER',
    },
    ...(withDivision
      ? [
          {
            key: 'division',
            label: 'Division',
            source: 'main',
            column: 'DIVISION',
            type: 'STRING',
            role: 'DIVISION',
          },
        ]
      : []),
    {
      key: 'amount',
      label: 'Amount',
      source: 'main',
      column: 'AMOUNT',
      type: 'NUMBER',
      role: 'AMOUNT',
    },
  ],
  status: {
    column: 'STATUS',
    values: { IN_PROCESS: 'Inprocess', APPROVED: 'Approved', REJECTED: 'Rejected' },
  },
});

describe('V2 workflow designer API (M3)', () => {
  let f;
  const reviewerKeys = [
    'MAPPINGS:VIEW',
    'WORKFLOWS:VIEW',
    'PUBLICATION:APPROVE',
    'PUBLICATION:REJECT',
    'PUBLICATION:RELEASE',
  ];

  beforeEach(async () => {
    f = await setupWf2({ roles: { reviewer: reviewerKeys } });
    f.wf2.addObject('XXZP_FORM_A', TABLE);
    f.wf2.addObject('XXZP_FORM_B', TABLE);
    f.wf2.addPerson({ employeeNumber: '2280', fullName: 'HR APPROVER', hasAccount: true });
    f.wf2.addPerson({ employeeNumber: '1190', fullName: 'ZZTEST, APPROVER', hasAccount: false });
    f.wf2.addRole({ roleCode: 'FIN_MGR', roleName: 'Finance Manager', memberCount: 2 });
  });

  const ok = (res, status = 200) => {
    assert.equal(res.status, status, JSON.stringify(res.body));
    return res.body.data;
  };
  const flow = async (base, item, steps) => {
    let current = item;
    for (const [action, as] of steps) {
      current = ok(
        await f.send('post', `${base}/${action}`, { rowVersion: current.rowVersion }, as),
      );
    }
    return current;
  };
  const formWithMapping = async (code, object, options) => {
    const form = ok(
      await f.send('post', '/forms', {
        formCode: code,
        formName: code,
        moduleCode: 'HR_FORMS',
        triggerEvents: ['SUBMIT', 'RESUBMIT'],
      }),
      201,
    );
    const mapping = ok(
      await f.send('post', `/forms/${form.formId}/mappings`, { config: MAPPING(object, options) }),
      201,
    );
    await flow(`/forms/${form.formId}/mappings/${mapping.mappingId}`, mapping, [
      ['submit', 'admin'],
      ['approve', 'reviewer'],
      ['publish', 'reviewer'],
    ]);
    return form;
  };
  const newWorkflow = async (code) => {
    const workflow = ok(
      await f.send('post', '/workflows', {
        workflowCode: code,
        workflowName: `Workflow ${code}`,
        designMode: 'STANDARD',
      }),
      201,
    );
    return { workflow, version: workflow.versions[0] };
  };
  const versionPath = (workflowId, versionId) => `/workflows/${workflowId}/versions/${versionId}`;
  const save = async (
    workflowId,
    version,
    { config = design(), bindings = [], designMode = 'STANDARD', as = 'admin' } = {},
  ) =>
    f.send(
      'put',
      versionPath(workflowId, version.workflowVersionId),
      { designMode, config, bindings, rowVersion: version.rowVersion },
      as,
    );

  it('creates a workflow with a default first draft and serves the designer lookups', async () => {
    const { workflow, version } = await newWorkflow('PERSONNEL_APPROVAL');
    assert.equal(version.versionNo, 1);
    assert.equal(version.lifecycleState, 'DRAFT');
    const detail = ok(await f.get(versionPath(workflow.workflowId, version.workflowVersionId)));
    assert.equal(detail.config.routes[0].levels[0].approvers[0].type, 'SUPERVISOR');
    assert.ok(codes(detail.findings, 'WARNING').includes('NO_BINDINGS'));

    assert.ok(
      ok(await f.get('/lookups/resolvers')).some(
        (r) => r.type === 'SUPERVISOR' && r.kind === 'DYNAMIC',
      ),
    );
    assert.deepEqual(
      ok(await f.get('/lookups/employees?search=zztest')).map((e) => [
        e.employeeNumber,
        e.hasAccount,
      ]),
      [['1190', false]],
    );
    assert.equal(
      (await f.get('/lookups/employees?search=a')).status,
      400,
      'at least two characters',
    );
    assert.equal(ok(await f.get('/lookups/roles'))[0].roleCode, 'FIN_MGR');
    assert.equal(
      (
        await f.send('post', '/workflows', {
          workflowCode: 'PERSONNEL_APPROVAL',
          workflowName: 'Dup',
        })
      ).status,
      409,
    );
    assert.equal((await f.get('/workflows', 'nobody')).status, 403);
  });

  it('runs the legacy requisition route for two forms with one shared workflow (inheritance)', async () => {
    const formA = await formWithMapping('PERSONNEL_REQUISITION', 'XXZP_FORM_A');
    const formB = await formWithMapping('TRANSFER_REQUEST', 'XXZP_FORM_B');
    const fields = ok(await f.get(`/lookups/form-fields/${formA.formId}`));
    assert.deepEqual(
      fields.fields.map((x) => x.key),
      ['requesterNumber', 'division', 'amount'],
    );

    const { workflow, version } = await newWorkflow('HR_STANDARD_APPROVAL');
    const fieldMap = { requester: 'requesterNumber', division: 'division', amount: 'amount' };
    let saved = ok(
      await save(workflow.workflowId, version, {
        bindings: [
          { formId: formA.formId, eventCode: 'SUBMIT', fieldMap },
          { formId: formA.formId, eventCode: 'RESUBMIT', fieldMap },
          { formId: formB.formId, eventCode: 'SUBMIT', fieldMap },
        ],
      }),
    );
    assert.equal(saved.bindings.length, 3);
    assert.deepEqual(codes(saved.findings), []);
    assert.deepEqual(
      codes(saved.findings, 'WARNING'),
      ['EMPLOYEE_NO_ACCOUNT', 'EVENT_NOT_BOUND', 'NO_EMAIL_FOR_EVENT'],
      'the legacy HR manager has no account yet; form B misses resubmit; no email templates chosen',
    );
    const unbound = saved.findings.find((x) => x.code === 'EVENT_NOT_BOUND');
    assert.equal(unbound.path, 'bindings[2]', 'only form B (bound to submit only) is flagged');
    assert.match(unbound.message, /resubmit after rejection/);

    const base = versionPath(workflow.workflowId, version.workflowVersionId);
    assert.equal(
      (await f.send('post', `${base}/approve`, { rowVersion: saved.rowVersion }, 'reviewer'))
        .status,
      409,
      'not submitted yet',
    );
    saved = await flow(base, saved, [['submit', 'admin']]);
    assert.equal(
      (await f.send('post', `${base}/approve`, { rowVersion: saved.rowVersion })).status,
      403,
      'maker cannot approve',
    );
    saved = await flow(base, saved, [
      ['approve', 'reviewer'],
      ['publish', 'reviewer'],
    ]);
    assert.equal(saved.lifecycleState, 'PUBLISHED');
    assert.ok(
      saved.bindings.every((b) => b.mappingId),
      'bindings pinned to the published mapping',
    );

    const formView = ok(await f.get(`/forms/${formB.formId}`));
    assert.equal(formView.publishedWorkflowCount, 1);
    const list = ok(await f.get('/workflows?search=hr_standard'));
    assert.equal(list[0].publishedFormCount, 2);

    // Published versions are immutable; a new version is a copy, including bindings.
    assert.equal((await save(workflow.workflowId, saved)).body.error.code, 'VERSION_NOT_EDITABLE');
    const next = ok(
      await f.send('post', `/workflows/${workflow.workflowId}/versions`, {
        cloneFromVersionId: saved.workflowVersionId,
      }),
      201,
    );
    assert.equal(next.versionNo, 2);
    assert.equal(next.bindings.length, 3);
  });

  it('lets the designer publish directly, without a review (one-time set-up)', async () => {
    const form = await formWithMapping('PERSONNEL_REQUISITION', 'XXZP_FORM_A');
    const { workflow, version } = await newWorkflow('PR_DIRECT');
    const base = versionPath(workflow.workflowId, version.workflowVersionId);
    const fieldMap = { requester: 'requesterNumber', division: 'division', amount: 'amount' };

    const empty = await f.send('post', `${base}/publish-now`, { rowVersion: version.rowVersion });
    assert.equal(empty.status, 409, 'a workflow without a form cannot be published');
    assert.equal(empty.body.error.code, 'VERSION_NOT_PUBLISHABLE');

    const saved = ok(
      await save(workflow.workflowId, version, {
        bindings: [{ formId: form.formId, eventCode: 'SUBMIT', fieldMap }],
      }),
    );
    assert.equal(
      (await f.send('post', `${base}/publish-now`, { rowVersion: saved.rowVersion }, 'viewer'))
        .status,
      403,
      'publishing needs WORKFLOWS:UPDATE',
    );
    const published = ok(
      await f.send('post', `${base}/publish-now`, { rowVersion: saved.rowVersion }),
    );
    assert.equal(published.lifecycleState, 'PUBLISHED', 'the designer alone publishes it');
    const history = ok(await f.get(`${base}/history`));
    assert.deepEqual(
      history.map((h) => h.action),
      ['PUBLISH'],
    );
  });

  it('refuses to publish a version whose end date has passed', async () => {
    const form = await formWithMapping('PERSONNEL_REQUISITION', 'XXZP_FORM_A');
    const { workflow, version } = await newWorkflow('PR_ENDED');
    const base = versionPath(workflow.workflowId, version.workflowVersionId);
    const fieldMap = { requester: 'requesterNumber', division: 'division', amount: 'amount' };
    const saved = ok(
      await f.send('put', base, {
        designMode: 'STANDARD',
        config: design(),
        bindings: [
          { formId: form.formId, eventCode: 'SUBMIT', fieldMap },
          { formId: form.formId, eventCode: 'RESUBMIT', fieldMap },
        ],
        effectiveFrom: '2020-01-01T00:00:00Z',
        effectiveTo: '2020-02-01T00:00:00Z',
        rowVersion: version.rowVersion,
      }),
    );
    const ended = saved.findings.find((x) => x.code === 'EFFECTIVE_ENDED');
    assert.equal(ended?.severity, 'ERROR');
    assert.match(ended.message, /stopped applying on 2020-02-01/);
    const res = await f.send('post', `${base}/publish-now`, { rowVersion: saved.rowVersion });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'VERSION_NOT_PUBLISHABLE');
  });

  it('refuses a second workflow for the same form, event and scope', async () => {
    const formA = await formWithMapping('PERSONNEL_REQUISITION', 'XXZP_FORM_A');
    const fieldMap = { requester: 'requesterNumber', division: 'division', amount: 'amount' };
    const first = await newWorkflow('FIRST');
    const v1 = ok(
      await save(first.workflow.workflowId, first.version, {
        bindings: [{ formId: formA.formId, eventCode: 'SUBMIT', fieldMap }],
      }),
    );
    await flow(versionPath(first.workflow.workflowId, v1.workflowVersionId), v1, [
      ['submit', 'admin'],
      ['approve', 'reviewer'],
      ['publish', 'reviewer'],
    ]);

    const second = await newWorkflow('SECOND');
    const scoped = ok(
      await save(second.workflow.workflowId, second.version, {
        bindings: [{ formId: formA.formId, eventCode: 'SUBMIT', scopeKey: 'AAP BU', fieldMap }],
      }),
    );
    assert.ok(
      codes(scoped.findings).includes('ROUTE_CONFLICT'),
      'a scoped binding overlaps the whole-company one',
    );
    const res = await f.send(
      'post',
      `${versionPath(second.workflow.workflowId, scoped.workflowVersionId)}/submit`,
      { rowVersion: scoped.rowVersion },
    );
    assert.equal(res.body.error.code, 'VERSION_NOT_VALID');

    const duplicate = ok(
      await save(second.workflow.workflowId, scoped, {
        bindings: [
          { formId: formA.formId, eventCode: 'RESUBMIT', fieldMap },
          { formId: formA.formId, eventCode: 'RESUBMIT', scopeKey: 'AAP BU', fieldMap },
        ],
      }),
    );
    assert.ok(codes(duplicate.findings).includes('BINDING_DUPLICATE'));
  });

  it('blocks a new mapping version that would break a published workflow', async () => {
    const formA = await formWithMapping('PERSONNEL_REQUISITION', 'XXZP_FORM_A');
    const { workflow, version } = await newWorkflow('HR');
    const v1 = ok(
      await save(workflow.workflowId, version, {
        bindings: [
          {
            formId: formA.formId,
            eventCode: 'SUBMIT',
            fieldMap: { requester: 'requesterNumber', division: 'division', amount: 'amount' },
          },
        ],
      }),
    );
    await flow(versionPath(workflow.workflowId, v1.workflowVersionId), v1, [
      ['submit', 'admin'],
      ['approve', 'reviewer'],
      ['publish', 'reviewer'],
    ]);

    const [published] = ok(await f.get(`/forms/${formA.formId}/mappings`));
    const draft = ok(
      await f.send('post', `/forms/${formA.formId}/mappings`, {
        cloneFromMappingId: published.mappingId,
      }),
      201,
    );
    const without = ok(
      await f.send('put', `/forms/${formA.formId}/mappings/${draft.mappingId}`, {
        config: MAPPING('XXZP_FORM_A', { withDivision: false }),
        rowVersion: draft.rowVersion,
      }),
    );
    const base = `/forms/${formA.formId}/mappings/${without.mappingId}`;
    const approved = await flow(base, without, [
      ['submit', 'admin'],
      ['approve', 'reviewer'],
    ]);
    const res = await f.send(
      'post',
      `${base}/publish`,
      { rowVersion: approved.rowVersion },
      'reviewer',
    );
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'VERSION_NOT_PUBLISHABLE');
    assert.equal(res.body.error.details[0].message, 'BREAKS_PUBLISHED_WORKFLOW');
    // ...and the form's mapping cannot be retired while the workflow is published.
    const retire = await f.send(
      'post',
      `/forms/${formA.formId}/mappings/${published.mappingId}/retire`,
      { rowVersion: published.rowVersion },
    );
    assert.equal(retire.body.error.code, 'MAPPING_IN_USE');
  });

  it('checks named approvers, roles and lists against the directory', async () => {
    const { workflow, version } = await newWorkflow('CHECKS');
    const level = {
      ...defaultLevel('l1', 'Checks'),
      approvers: [
        { type: 'EMPLOYEE', employeeNumber: '9999' },
        { type: 'ROLE', roleCode: 'NO_SUCH_ROLE' },
        { type: 'LOOKUP_LIST', lookupType: 'XX_MISSING_LIST' },
      ],
    };
    const saved = ok(
      await save(workflow.workflowId, version, {
        config: design({
          routes: [{ id: 'main', name: 'Main', condition: null, levels: [level] }],
        }),
      }),
    );
    assert.deepEqual(codes(saved.findings).sort(), [
      'EMPLOYEE_NOT_CURRENT',
      'LOOKUP_UNKNOWN',
      'ROLE_UNKNOWN',
    ]);
    const invalidShape = await save(workflow.workflowId, saved, {
      config: design({
        routes: [
          {
            id: 'main',
            name: 'Main',
            condition: null,
            levels: [{ ...level, approvers: [{ type: 'EMPLOYEE' }] }],
          },
        ],
      }),
    });
    assert.equal(invalidShape.status, 400);
  });

  it('clones a workflow without its bindings and deletes drafts', async () => {
    const { workflow, version } = await newWorkflow('SOURCE');
    const clone = ok(
      await f.send('post', `/workflows/${workflow.workflowId}/clone`, {
        workflowCode: 'COPY',
        workflowName: 'Copy',
        fromVersionId: version.workflowVersionId,
      }),
      201,
    );
    assert.equal(clone.versions.length, 1);
    const draft = clone.versions[0];
    const res = await f.send(
      'delete',
      `${versionPath(clone.workflowId, draft.workflowVersionId)}?rowVersion=${draft.rowVersion}`,
    );
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(ok(await f.get(`/workflows/${clone.workflowId}`)).versions.length, 0);
  });
});
