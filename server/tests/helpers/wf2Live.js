/*
 * A live Workflow Manager V2 form for runtime tests: published mapping and workflow, runtime
 * switched on, a fake form handler, and signed-in people who are also employees in the directory
 * (requester → manager → supervisor; a colleague also reports to the supervisor).
 */
import assert from 'node:assert/strict';
import { POOLS } from '../../src/database/oracle.js';
import { createResolverEngine } from '../../src/modules/workflow-manager-v2/resolvers/resolverEngine.js';
import { createSubmissionService } from '../../src/modules/workflow-manager-v2/runtime/submission.service.js';
import { defaultLevel } from '../../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { setupWf2 } from './wf2Setup.js';

const WORKLIST = ['WORKLIST:VIEW'];

// The fixture keys are short role handles; these are the synthetic names they display as.
const PERSON_DISPLAY_NAMES = {
  zaid: 'Requester User',
  mahmood: 'Manager User',
  bader: 'Supervisor User',
  carol: 'Colleague User',
};

/** The legacy requisition route: direct supervisor, supervisor's supervisor, then the HR approver (skipped). */
export const legacyLevels = (numbers) => [
  { ...defaultLevel('l1', 'Direct supervisor'), fyi: [{ type: 'REQUESTER' }] },
  {
    ...defaultLevel('l2', "Supervisor's supervisor"),
    approvers: [{ type: 'SUPERVISOR', depth: 2, field: 'requester' }],
  },
  { ...defaultLevel('l3', 'HR'), approvers: [{ type: 'EMPLOYEE', employeeNumber: numbers.bader }] },
];

/**
 * A fake mail server: `sent` lists delivered messages; set `fail = true` to make delivery fail.
 */
export function fakeDelivery() {
  const delivery = {
    configured: true,
    fail: false,
    sent: [],
    resolveRecipient: () => null,
    async deliver() {},
    async deliverWorkflowMessage(message) {
      if (delivery.fail) throw Object.assign(new Error('down'), { reason: 'DELIVERY_FAILED' });
      delivery.sent.push(message);
      return { address: message.to, redirected: false };
    },
  };
  return delivery;
}

/**
 * @param {object} [options]
 * @param {Record<string, {to: string[], cc?: string[], subject?: string, body?: string, fixed?: object[]}>} [options.emails]
 *   templates to create, publish and choose per event (recipients are context "who" codes)
 */
export async function setupLiveForm({
  levels = legacyLevels,
  detailRoute = '/hr/requisitions/:requisitionId',
  emails = null,
  delivery = fakeDelivery(),
  // true: no code handler — the form runs on the generic connection (its mapped status column).
  generic = false,
  // A value: every record has this business unit, and it is the form's organization scope.
  businessUnit = null,
  // Role codes the workflow names (their members are added with addPerson).
  roles = [],
  // Optional form check run before an approver's decision is saved.
  beforeDecision,
  // Optional mailboxes that also get the final approval e-mail.
  approvedCopyTo,
} = {}) {
  const applied = [];
  const started = [];
  const handler = {
    formCode: 'PR',
    fail: false,
    failLevel: null,
    hiddenFrom: [],
    canView: async (_c, { userId }) => !handler.hiddenFrom.includes(userId),
    applyStatus: async (_c, change) => {
      if (handler.fail) throw new Error('form table locked');
      applied.push(change);
    },
    onLevelStarted: async (_c, level) => {
      if (handler.failLevel === level.levelName) throw new Error('form table locked');
      started.push(level);
    },
    ...(beforeDecision ? { beforeDecision } : {}),
    ...(approvedCopyTo ? { approvedCopyTo } : {}),
  };
  const f = await setupWf2({
    roles: {
      reviewer: [
        'MAPPINGS:VIEW',
        'WORKFLOWS:VIEW',
        'TEMPLATES:VIEW',
        'PUBLICATION:APPROVE',
        'PUBLICATION:RELEASE',
      ],
      zaid: WORKLIST,
      mahmood: WORKLIST,
      bader: WORKLIST,
      carol: WORKLIST,
      monitor: ['WORKLIST:VIEW', 'MONITOR:VIEW', 'MONITOR:EXPORT'],
      recovery: ['WORKLIST:VIEW', 'RECOVERY:MANAGE'],
    },
    handlers: generic ? [] : [handler],
    delivery,
  });
  const numbers = Object.fromEntries(
    Object.entries(f.users).map(([name, u]) => [name, u.employeeNumber]),
  );
  const person = (name, personId, supervisorPersonId) => ({
    employeeNumber: numbers[name],
    fullName: PERSON_DISPLAY_NAMES[name] ?? `${name[0].toUpperCase()}${name.slice(1)} User`,
    personId,
    supervisorPersonId,
    userId: f.users[name].userId,
  });
  [
    person('zaid', 501, 502),
    person('mahmood', 502, 503),
    person('bader', 503, null),
    person('carol', 504, 503),
  ].forEach((p) => f.wf2.addPerson(p));
  roles.forEach((roleCode) => f.wf2.addRole({ roleCode, roleName: roleCode, memberCount: 1 }));
  f.wf2.addObject('XXZP_REQ', {
    columns: [
      { name: 'ID', dataType: 'NUMBER' },
      { name: 'REQUESTED_BY', dataType: 'NUMBER' },
      { name: 'STATUS', dataType: 'VARCHAR2' },
      { name: 'BU', dataType: 'VARCHAR2' },
    ],
    uniqueKeys: [{ name: 'PK', kind: 'PRIMARY', columns: ['ID'] }],
    rows: [1, 2, 3, 4, 5].map((n) => ({
      ID: n,
      REQUESTED_BY: Number(numbers.zaid),
      STATUS: 'Draft',
      BU: businessUnit,
    })),
  });

  const ok = (res, status = 200) => {
    assert.equal(res.status, status, JSON.stringify(res.body));
    return res.body.data;
  };
  const publish = async (path, version, idKey) => {
    let current = version;
    for (const [action, as] of [
      ['submit', 'admin'],
      ['approve', 'reviewer'],
      ['publish', 'reviewer'],
    ]) {
      current = ok(
        await f.send(
          'post',
          `${path}/${current[idKey]}/${action}`,
          { rowVersion: current.rowVersion },
          as,
        ),
      );
    }
    return current;
  };

  const form = ok(
    await f.send('post', '/forms', {
      formCode: 'PR',
      formName: 'Personnel Requisition',
      moduleCode: 'HR_FORMS',
      triggerEvents: ['SUBMIT', 'RESUBMIT'],
      detailRoute,
    }),
    201,
  );
  const mapping = ok(
    await f.send('post', `/forms/${form.formId}/mappings`, {
      config: {
        main: { object: 'XXZP_REQ', key: ['ID'] },
        fields: [
          {
            key: 'requesterNumber',
            label: 'Requested by',
            source: 'main',
            column: 'REQUESTED_BY',
            type: 'NUMBER',
            role: 'REQUESTER',
          },
          ...(businessUnit
            ? [
                {
                  key: 'businessUnit',
                  label: 'Business unit',
                  source: 'main',
                  column: 'BU',
                  type: 'STRING',
                },
              ]
            : []),
        ],
        ...(businessUnit ? { scope: { type: 'FIELD', field: 'businessUnit' } } : {}),
        status: {
          column: 'STATUS',
          values: {
            IN_PROCESS: 'Inprocess',
            APPROVED: 'Approved',
            REJECTED: 'Rejected',
            ...(generic ? { DRAFT: 'Draft' } : {}),
          },
        },
      },
    }),
    201,
  );
  await publish(`/forms/${form.formId}/mappings`, mapping, 'mappingId');
  // Email templates, published, one per event.
  const chosen = {};
  for (const [event, spec] of Object.entries(emails ?? {})) {
    const code = `TPL_${event}`;
    const template = ok(
      await f.send('post', '/templates', {
        templateCode: code,
        templateName: code,
        eventCode: event,
      }),
      201,
    );
    const v = template.versions[0];
    const tBase = `/templates/${template.templateId}/versions`;
    const savedTemplate = ok(
      await f.send('put', `${tBase}/${v.templateVersionId}`, {
        config: {
          subject: { en: spec.subject ?? `{{form.name}} {{request.reference}} ${event}`, ar: null },
          body: { en: spec.body ?? 'Hello. {{link.task}}', ar: null },
          recipients: {
            to: [...spec.to.map((who) => ({ type: 'CONTEXT', who })), ...(spec.fixed ?? [])],
            cc: (spec.cc ?? []).map((who) => ({ type: 'CONTEXT', who })),
            bcc: [],
          },
        },
        rowVersion: v.rowVersion,
      }),
    );
    await publish(tBase, savedTemplate, 'templateVersionId');
    chosen[event] = code;
  }
  const workflow = ok(
    await f.send('post', '/workflows', { workflowCode: 'HR_STD', workflowName: 'HR standard' }),
    201,
  );
  const draft = workflow.versions[0];
  const base = `/workflows/${workflow.workflowId}/versions`;
  const saved = ok(
    await f.send('put', `${base}/${draft.workflowVersionId}`, {
      designMode: 'STANDARD',
      config: {
        fields: [{ key: 'requester', label: 'Requester', type: 'STRING', role: 'REQUESTER' }],
        routes: [{ id: 'main', name: 'Main', condition: null, levels: levels(numbers) }],
        ...(emails ? { emails: chosen } : {}),
      },
      bindings: [
        { formId: form.formId, eventCode: 'SUBMIT', fieldMap: { requester: 'requesterNumber' } },
      ],
      rowVersion: draft.rowVersion,
    }),
  );
  await publish(base, saved, 'workflowVersionId');
  // A form page's permission is its RBAC resource MODULE.FORM_CODE (Go live checks it exists).
  const hrModule = f.store.state.rbac.modules.find((m) => m.moduleCode === 'HR_FORMS');
  const formResource = f.rbac.addResource(hrModule, 'PR');
  const formPermissions = {
    VIEW: f.rbac.addPermission(formResource, 'VIEW'),
    UPDATE: f.rbac.addPermission(formResource, 'UPDATE'),
  };
  const current = ok(await f.get(`/forms/${form.formId}`));
  ok(
    await f.send('post', `/forms/${form.formId}/runtime/enable`, {
      rowVersion: current.rowVersion,
      confirmation: true,
    }),
  );

  const r = f.wf2.repositories;
  const submission = createSubmissionService({
    repository: r.runtime,
    forms: r.forms,
    mappings: r.mappings,
    dictionary: r.dictionary,
    workflows: r.workflows,
    templates: r.templates,
    delegations: r.delegations,
    resolver: createResolverEngine({ repository: r.resolver }),
    handlers: f.formHandlers,
    withConnection: f.store.db.withConnection,
    withTransaction: f.store.db.withTransaction,
    recordException: async () => {},
    delivery,
    linkBase: 'https://zamil.example',
  });
  const submit = (id, as = 'zaid') =>
    f.store.db.withTransaction(POOLS.LOW, (c) =>
      submission.submit(c, {
        formCode: 'PR',
        recordKey: { ID: id },
        actorUserId: f.users[as].userId,
      }),
    );

  return {
    f,
    form,
    numbers,
    handler,
    applied,
    started,
    ok,
    submit,
    submission,
    delivery,
    formPermissions,
  };
}
