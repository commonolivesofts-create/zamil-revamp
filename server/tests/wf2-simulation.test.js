/*
 * Workflow Manager V2 — M6 simulation: delegations applied to resolved levels, timings, email
 * recipients and context (pure), and the read-only simulate endpoint over a real record of a
 * bound form with a published email template and a live delegation. Nothing is written or sent.
 */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  contextRecipients,
  holdersOf,
  linesTables,
  slaOf,
  withDelegations,
} from '../src/modules/workflow-manager-v2/simulation/simulationModel.js';
import { defaultLevel } from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { setupWf2 } from './helpers/wf2Setup.js';

const HOUR = 3600000;
const iso = (hours) => new Date(Date.now() + hours * HOUR).toISOString();
const delegation = (overrides) => ({
  delegationId: 'd1',
  delegatorUserId: '12',
  delegatorName: 'MAHMOOD, MOHAMMAD',
  delegateUserId: '13',
  delegateName: 'AlSulaim, Bader',
  scopeType: 'ALL',
  formId: null,
  workflowId: null,
  allowedActions: ['APPROVE', 'REJECT', 'FORWARD'],
  startAt: iso(-1),
  endAt: iso(48),
  status: 'ACTIVE',
  ...overrides,
});

describe('V2 simulation model', () => {
  const resolved = [
    {
      levelName: 'Direct supervisor',
      skipped: false,
      approvers: [{ employeeNumber: '1653', fullName: 'MAHMOOD, MOHAMMAD', userId: '12' }],
      fyi: [{ employeeNumber: '2172', fullName: 'SAYYED, ZAID' }],
      issues: [],
    },
    {
      levelName: 'Skipped',
      skipped: true,
      approvers: [{ employeeNumber: '1653', fullName: 'MAHMOOD, MOHAMMAD', userId: '12' }],
      fyi: [],
      issues: [],
    },
  ];
  const designs = [
    { ...defaultLevel('l1', 'Direct supervisor'), actions: ['APPROVE', 'REJECT', 'RFI'] },
    defaultLevel('l2', 'Skipped'),
  ];

  it('applies active delegations, narrows actions and leaves skipped levels alone', () => {
    const levels = withDelegations(resolved, designs, [delegation({})], {
      workflowId: '9',
      at: new Date(),
    });
    const d = levels[0].approvers[0].delegation;
    assert.equal(d.holderUserId, '13');
    assert.equal(d.holderName, 'AlSulaim, Bader');
    assert.deepEqual(
      d.allowedActions,
      ['APPROVE', 'REJECT'],
      'FORWARD is not allowed on the level',
    );
    assert.deepEqual(levels[0].actions, ['APPROVE', 'REJECT', 'RFI']);
    assert.equal(levels[1].approvers[0].delegation, null);
    assert.deepEqual(holdersOf(levels[0]), ['AlSulaim, Bader']);
    // A later moment outside the window, or a form rule without a known form, does not apply.
    const later = withDelegations(resolved, designs, [delegation({})], {
      workflowId: '9',
      at: new Date(Date.now() + 72 * HOUR),
    });
    assert.equal(later[0].approvers[0].delegation, null);
    const formOnly = withDelegations(
      resolved,
      designs,
      [delegation({ scopeType: 'FORM', formId: '5' })],
      { workflowId: '9', at: new Date() },
    );
    assert.equal(formOnly[0].approvers[0].delegation, null);
  });

  it('gives absolute times only to the first level', () => {
    const at = new Date('2026-12-01T08:00:00.000Z');
    const sla = { dueHours: 48, reminderEveryHours: 24, escalateAfterHours: 72 };
    assert.deepEqual(slaOf(sla, { first: true, at }), {
      dueHours: 48,
      reminderEveryHours: 24,
      escalateAfterHours: 72,
      dueAt: '2026-12-03 08:00 UTC',
      firstReminderAt: '2026-12-02 08:00 UTC',
      escalationAt: '2026-12-04 08:00 UTC',
    });
    assert.equal(slaOf(sla, { first: false, at }).dueAt, null);
    assert.equal(slaOf(null, { first: true, at }).dueAt, null);
  });

  it('describes context recipients and builds line tables', () => {
    const firstLevel = {
      approvers: [{ fullName: 'A', employeeNumber: '1', delegation: null }],
      fyi: [],
    };
    assert.deepEqual(contextRecipients('TASK_ASSIGNEES', { firstLevel }).people, ['A']);
    assert.deepEqual(contextRecipients('REQUESTER', { requester: { fullName: 'R' } }).people, [
      'R',
    ]);
    assert.equal(contextRecipients('ACTOR', {}).decidedLater, true);
    const mapping = {
      lines: [{ id: 'items', label: 'Positions' }],
      fields: [
        { key: 'title', label: 'Title', source: 'items' },
        { key: 'qty', label: 'Count', source: 'items' },
      ],
    };
    assert.deepEqual(linesTables(mapping, { items: [{ title: 'Engineer', qty: 2 }] }), [
      { label: 'Positions', columns: ['Title', 'Count'], rows: [['Engineer', 2]] },
    ]);
    assert.deepEqual(linesTables(null, {}), []);
  });
});

const PEOPLE = [
  {
    employeeNumber: '2172',
    fullName: 'SAYYED, ZAID',
    personId: 501,
    supervisorPersonId: 502,
    userId: '11',
  },
  {
    employeeNumber: '1653',
    fullName: 'MAHMOOD, MOHAMMAD',
    personId: 502,
    supervisorPersonId: 503,
    userId: '12',
  },
  {
    employeeNumber: '2280',
    fullName: 'AlSulaim, Bader',
    personId: 503,
    supervisorPersonId: null,
    userId: '13',
  },
];
const FIELDS = [{ key: 'requester', label: 'Requester', type: 'STRING', role: 'REQUESTER' }];

describe('V2 simulate endpoint (M6)', () => {
  let f;
  let accounts;
  const ok = (res, status = 200) => {
    assert.equal(res.status, status, JSON.stringify(res.body));
    return res.body.data;
  };

  beforeEach(async () => {
    f = await setupWf2({
      roles: {
        reviewer: ['MAPPINGS:VIEW', 'TEMPLATES:VIEW', 'PUBLICATION:APPROVE', 'PUBLICATION:RELEASE'],
        designerOnly: ['WORKFLOWS:VIEW'],
      },
    });
    // Approvers with real application accounts (as on TEST), so names come from the account.
    accounts = {};
    for (const p of PEOPLE) {
      f.store.addEmployee({ employeeNumber: p.employeeNumber, fullName: p.fullName });
      accounts[p.employeeNumber] = f.store.addUser(p.employeeNumber).userId;
      f.wf2.addPerson({ ...p, userId: accounts[p.employeeNumber] });
    }
    f.wf2.addObject('XXZP_REQ', {
      columns: [
        { name: 'ID', dataType: 'NUMBER' },
        { name: 'REQUESTED_BY', dataType: 'NUMBER' },
        { name: 'STATUS', dataType: 'VARCHAR2' },
      ],
      uniqueKeys: [{ name: 'PK', kind: 'PRIMARY', columns: ['ID'] }],
      rows: [{ ID: 105637, REQUESTED_BY: 2172, STATUS: 'Draft' }],
    });
  });

  async function publish(path, version, idKey) {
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
  }

  it('simulates a real record: route, delegation, timing, actions and the rendered email', async () => {
    const form = ok(
      await f.send('post', '/forms', {
        formCode: 'PR',
        formName: 'Personnel Requisition',
        moduleCode: 'HR_FORMS',
        triggerEvents: ['SUBMIT'],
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
          ],
          status: {
            column: 'STATUS',
            values: { IN_PROCESS: 'Inprocess', APPROVED: 'Approved', REJECTED: 'Rejected' },
          },
        },
      }),
      201,
    );
    await publish(`/forms/${form.formId}/mappings`, mapping, 'mappingId');

    const template = ok(
      await f.send('post', '/templates', {
        templateCode: 'TASK_STD',
        templateName: 'Task',
        eventCode: 'TASK_ASSIGNED',
      }),
      201,
    );
    const tv = template.versions[0];
    const tBase = `/templates/${template.templateId}/versions`;
    const saved = ok(
      await f.send('put', `${tBase}/${tv.templateVersionId}`, {
        config: {
          subject: { en: '{{form.name}} {{request.reference}} for {{requester.name}}', ar: null },
          body: {
            en: 'Dear {{task.assignee}}, due {{task.dueAt}}. Requester {{field.requester}}.',
            ar: null,
          },
          recipients: {
            to: [{ type: 'CONTEXT', who: 'TASK_ASSIGNEES' }],
            cc: [
              { type: 'CONTEXT', who: 'REQUESTER' },
              { type: 'EMPLOYEE', employeeNumber: '2280' },
            ],
            bcc: [],
          },
        },
        rowVersion: tv.rowVersion,
      }),
    );
    await publish(tBase, saved, 'templateVersionId');

    const workflow = ok(
      await f.send('post', '/workflows', { workflowCode: 'HR_STD', workflowName: 'HR standard' }),
      201,
    );
    const draft = workflow.versions[0];
    const base = `/workflows/${workflow.workflowId}/versions/${draft.workflowVersionId}`;
    ok(
      await f.send('put', base, {
        designMode: 'STANDARD',
        config: {
          fields: FIELDS,
          routes: [
            {
              id: 'main',
              name: 'Main',
              condition: null,
              levels: [
                {
                  ...defaultLevel('l1', 'Direct supervisor'),
                  sla: {
                    dueHours: 48,
                    reminderEveryHours: 24,
                    escalateAfterHours: 72,
                    escalateTo: { type: 'EMPLOYEE', employeeNumber: '2280' },
                  },
                },
                {
                  ...defaultLevel('l2', 'HR'),
                  approvers: [{ type: 'EMPLOYEE', employeeNumber: '2280' }],
                },
              ],
            },
          ],
          emails: { TASK_ASSIGNED: 'TASK_STD', APPROVED: 'MISSING_TPL' },
        },
        bindings: [
          { formId: form.formId, eventCode: 'SUBMIT', fieldMap: { requester: 'requesterNumber' } },
        ],
        rowVersion: draft.rowVersion,
      }),
    );
    // 1653 (user 12) is away: an active rule to 2280 (user 13).
    f.wf2.state().delegations.push({
      ...delegation({
        delegationId: '900',
        delegatorUserId: accounts['1653'],
        delegateUserId: accounts['2280'],
      }),
      rowVersion: 1,
    });
    const before = JSON.stringify(f.wf2.state());

    const at = new Date(Date.now() + HOUR).toISOString();
    const sim = ok(
      await f.send('post', `${base}/simulate`, { formId: form.formId, key: { ID: '105637' }, at }),
    );
    assert.equal(sim.route.id, 'main');
    assert.equal(sim.at, at);
    const [l1, l2] = sim.levels;
    assert.equal(l1.approvers[0].fullName, 'MAHMOOD, MOHAMMAD');
    assert.equal(l1.approvers[0].delegation.holderUserId, accounts['2280']);
    assert.deepEqual(l1.approvers[0].delegation.allowedActions, ['APPROVE', 'REJECT', 'FORWARD']);
    assert.equal(l1.sla.dueHours, 48);
    assert.ok(l1.sla.dueAt.endsWith('UTC'));
    assert.equal(l1.sla.escalateTo[0].fullName, 'AlSulaim, Bader');
    assert.equal(l2.sla.dueAt, null, 'later levels have relative times only');
    assert.ok(l2.actions.includes('APPROVE'));

    const [task, missing] = sim.emails;
    assert.equal(task.event, 'TASK_ASSIGNED');
    assert.equal(task.subject, 'Personnel Requisition 105637 for SAYYED, ZAID');
    assert.match(task.text, /Dear AlSulaim, Bader, due .* UTC\. Requester 2172\./);
    assert.deepEqual(task.recipients.to[0].people, ['AlSulaim, Bader']);
    assert.deepEqual(
      task.recipients.cc.map((r) => r.people),
      [['SAYYED, ZAID'], ['AlSulaim, Bader']],
    );
    assert.equal(missing.templateCode, 'MISSING_TPL');
    assert.match(missing.problem, /no published version/);

    assert.equal(JSON.stringify(f.wf2.state()), before, 'simulation writes nothing');

    // Typed values: no form, so a FORM-limited rule would not apply; ALL still does.
    const typed = ok(await f.send('post', `${base}/simulate`, { values: { requester: '2172' } }));
    assert.equal(typed.source, 'VALUES');
    assert.equal(typed.levels[0].approvers[0].delegation.holderUserId, accounts['2280']);
    assert.equal(typed.emails[0].subject, 'Simulated request SIMULATION for SAYYED, ZAID');

    assert.equal(
      (await f.send('post', `${base}/simulate`, { values: {}, at: '2020-01-01T00:00:00Z' })).status,
      400,
      'the moment must be near',
    );
    assert.equal(
      (await f.send('post', `${base}/simulate`, { values: {} }, 'designerOnly')).status,
      403,
      'business data needs the mapping permission',
    );
  });
});
