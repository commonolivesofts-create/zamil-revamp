/*
 * Workflow Manager V2 — M5 delegations: the pure rules (phases, overlap, cycles, chains at task
 * activation) and the My Delegations / administration API (ownership, eligibility, locked fields
 * of a started rule, revoke, reasons for admin changes, permissions).
 */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  applyDelegation,
  checkRule,
  findCycle,
  phaseOf,
  scopesOverlap,
} from '../src/modules/workflow-manager-v2/delegations/delegationModel.js';
import { setupWf2 } from './helpers/wf2Setup.js';

const HOUR = 3600000;
const at = (hours) => new Date(Date.now() + hours * HOUR).toISOString();
const rule = (overrides) => ({
  delegationId: overrides.delegationId ?? 'x',
  delegatorUserId: 'A',
  delegateUserId: 'B',
  scopeType: 'ALL',
  formId: null,
  workflowId: null,
  allowedActions: ['APPROVE', 'REJECT'],
  startAt: at(-1),
  endAt: at(48),
  status: 'ACTIVE',
  ...overrides,
});
const codes = (problems) => problems.map((p) => p.code).sort();

describe('V2 delegation rules', () => {
  it('derives the phase from status and window', () => {
    assert.equal(phaseOf(rule({})), 'ACTIVE');
    assert.equal(phaseOf(rule({ startAt: at(1) })), 'UPCOMING');
    assert.equal(phaseOf(rule({ startAt: at(-5), endAt: at(-1) })), 'EXPIRED');
    assert.equal(phaseOf(rule({ status: 'REVOKED' })), 'REVOKED');
  });

  it('treats a form and a workflow as overlapping only when they are bound', () => {
    const form = { scopeType: 'FORM', formId: '1' };
    const wf = { scopeType: 'WORKFLOW', workflowId: '9' };
    assert.equal(scopesOverlap(form, wf, []), false);
    assert.equal(scopesOverlap(form, wf, [{ formId: '1', workflowId: '9' }]), true);
    assert.equal(scopesOverlap({ scopeType: 'ALL' }, wf), true);
    assert.equal(scopesOverlap(form, { scopeType: 'FORM', formId: '2' }), false);
  });

  it('checks self-delegation, dates, approve and overlaps', () => {
    assert.deepEqual(
      codes(
        checkRule(
          rule({
            delegationId: null,
            delegateUserId: 'A',
            startAt: at(-3),
            endAt: at(-2),
            allowedActions: ['RFI'],
          }),
          [],
        ),
      ),
      ['APPROVE_REQUIRED', 'END_IN_PAST', 'SELF_DELEGATION', 'START_IN_PAST'],
    );
    assert.deepEqual(
      codes(checkRule(rule({ delegationId: null, startAt: at(0), endAt: at(24 * 400) }), [])),
      ['TOO_LONG'],
    );
    const existing = rule({
      delegationId: '1',
      delegateUserId: 'C',
      scopeType: 'FORM',
      formId: '5',
    });
    // Same form, overlapping time → ambiguous; a different form or a later window is fine.
    const candidate = rule({ delegationId: null, startAt: at(0), scopeType: 'FORM', formId: '5' });
    assert.deepEqual(codes(checkRule(candidate, [existing])), ['OVERLAPPING_RULE']);
    assert.deepEqual(codes(checkRule({ ...candidate, formId: '6' }, [existing])), []);
    assert.deepEqual(
      codes(checkRule({ ...candidate, startAt: at(48), endAt: at(60) }, [existing])),
      [],
    );
    // Editing a rule never conflicts with itself, and its unchanged past start is allowed.
    const started = rule({ delegationId: '1', startAt: at(-3) });
    assert.deepEqual(
      codes(checkRule({ ...started, endAt: at(72) }, [started], { editing: started })),
      [],
    );
  });

  it('finds cycles through other people in the same period and scope', () => {
    const live = [
      rule({ delegationId: '1', delegatorUserId: 'B', delegateUserId: 'C' }),
      rule({ delegationId: '2', delegatorUserId: 'C', delegateUserId: 'A' }),
    ];
    assert.deepEqual(findCycle(rule({ delegationId: null }), live), ['A', 'B', 'C', 'A']);
    assert.deepEqual(codes(checkRule(rule({ delegationId: null, startAt: at(0) }), live)), [
      'DELEGATION_CYCLE',
    ]);
    // C → A only for another form: no cycle for a form-limited rule of A.
    const scoped = [live[0], { ...live[1], scopeType: 'FORM', formId: '7' }];
    assert.equal(
      findCycle(rule({ delegationId: null, scopeType: 'FORM', formId: '8' }), scoped),
      null,
    );
  });

  it('applies chains at task activation and narrows the allowed actions', () => {
    const rules = [
      rule({ delegationId: '1', allowedActions: ['APPROVE', 'REJECT', 'RFI'] }),
      rule({
        delegationId: '2',
        delegatorUserId: 'B',
        delegateUserId: 'C',
        allowedActions: ['APPROVE', 'RFI'],
      }),
      rule({ delegationId: '3', delegatorUserId: 'C', delegateUserId: 'D', startAt: at(5) }),
    ];
    const result = applyDelegation(rules, 'A', { formId: '1', workflowId: '2', at: new Date() });
    assert.equal(result.holderUserId, 'C');
    assert.equal(result.onBehalfOfUserId, 'A');
    assert.deepEqual(result.allowedActions, ['APPROVE', 'RFI']);
    assert.deepEqual(
      result.chain.map((c) => c.delegationId),
      ['1', '2'],
    );
    assert.equal(applyDelegation(rules, 'Z', { at: new Date() }), null);
    // A form-limited rule wins over an all-forms rule if both exist.
    const specific = [
      rule({ delegationId: '1' }),
      rule({ delegationId: '4', delegateUserId: 'E', scopeType: 'FORM', formId: '1' }),
    ];
    assert.equal(applyDelegation(specific, 'A', { formId: '1', at: new Date() }).holderUserId, 'E');
  });
});

const SELF = ['MY_DELEGATIONS:VIEW', 'MY_DELEGATIONS:CREATE', 'MY_DELEGATIONS:REVOKE'];

describe('V2 delegations API', () => {
  let ctx;
  let ids;
  const body = (overrides = {}) => ({
    delegateUserId: ids.bob,
    scopeType: 'ALL',
    allowedActions: ['APPROVE', 'REJECT'],
    startAt: at(0),
    endAt: at(72),
    reason: 'Annual leave',
    ...overrides,
  });

  beforeEach(async () => {
    ctx = await setupWf2({
      roles: { alice: SELF, bob: SELF, carol: SELF, reader: ['MY_DELEGATIONS:VIEW'] },
    });
    ids = Object.fromEntries(Object.entries(ctx.users).map(([name, u]) => [name, u.userId]));
    const s = ctx.wf2.state();
    s.forms.push({
      formId: '501',
      formCode: 'REQF',
      formName: 'Personnel Requisition',
      isActive: true,
    });
    s.workflows.push({
      workflowId: '601',
      workflowCode: 'HR_STD',
      workflowName: 'HR standard',
      isActive: true,
    });
    s.workflowVersions.push({
      workflowVersionId: '602',
      workflowId: '601',
      lifecycleState: 'PUBLISHED',
    });
    s.bindings.push({ bindingId: '603', workflowVersionId: '602', formId: '501' });
  });

  it('creates, lists and shows my delegation, and the substitute sees it', async () => {
    const created = await ctx.send('post', '/my/delegations', body(), 'alice');
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.data.delegatorUserId, ids.alice);
    assert.equal(created.body.data.delegateName, 'Bob User');
    assert.equal(created.body.data.phase, 'ACTIVE');
    const mine = await ctx.get('/my/delegations', 'alice');
    assert.equal(mine.body.data.length, 1);
    const covering = await ctx.get('/my/delegations?direction=TO_ME', 'bob');
    assert.equal(covering.body.data[0].delegatorName, 'Alice User');
    assert.equal((await ctx.get('/my/delegations', 'bob')).body.data.length, 0);
    // Another person's rule does not exist for the self-service routes.
    const id = created.body.data.delegationId;
    assert.equal((await ctx.get(`/my/delegations/${id}`, 'bob')).status, 404);
    assert.equal((await ctx.get(`/my/delegations/${id}`, 'alice')).status, 200);
  });

  it('rejects self-delegation, people without an account and unknown scopes', async () => {
    const self = await ctx.send(
      'post',
      '/my/delegations',
      body({ delegateUserId: ids.alice }),
      'alice',
    );
    assert.equal(self.status, 409);
    assert.equal(self.body.error.details[0].code, 'SELF_DELEGATION');
    ctx.store.user(ids.carol).accountStatus = 'DISABLED';
    const disabled = await ctx.send(
      'post',
      '/my/delegations',
      body({ delegateUserId: ids.carol }),
      'alice',
    );
    assert.equal(disabled.status, 400);
    const badForm = await ctx.send(
      'post',
      '/my/delegations',
      body({ scopeType: 'FORM', formId: '999' }),
      'alice',
    );
    assert.equal(badForm.status, 400);
    const stray = await ctx.send('post', '/my/delegations', body({ formId: '501' }), 'alice');
    assert.equal(stray.status, 400, 'a form id with scope ALL is refused');
  });

  it('rejects overlaps (including a form bound to a workflow) and cycles', async () => {
    const first = await ctx.send(
      'post',
      '/my/delegations',
      body({ scopeType: 'FORM', formId: '501' }),
      'alice',
    );
    assert.equal(first.status, 201);
    const overlap = await ctx.send(
      'post',
      '/my/delegations',
      body({ delegateUserId: ids.carol, scopeType: 'WORKFLOW', workflowId: '601' }),
      'alice',
    );
    assert.equal(overlap.status, 409);
    assert.equal(overlap.body.error.details[0].code, 'OVERLAPPING_RULE');
    const later = await ctx.send(
      'post',
      '/my/delegations',
      body({ delegateUserId: ids.carol, startAt: at(100), endAt: at(120) }),
      'alice',
    );
    assert.equal(later.status, 201);
    const cycle = await ctx.send(
      'post',
      '/my/delegations',
      body({ delegateUserId: ids.alice }),
      'bob',
    );
    assert.equal(cycle.status, 409);
    assert.equal(cycle.body.error.details[0].code, 'DELEGATION_CYCLE');
  });

  it('edits an upcoming rule freely but keeps the substitute, scope and start of a started one', async () => {
    const upcoming = (
      await ctx.send('post', '/my/delegations', body({ startAt: at(10), endAt: at(20) }), 'alice')
    ).body.data;
    const moved = await ctx.send(
      'put',
      `/my/delegations/${upcoming.delegationId}`,
      {
        ...body({ delegateUserId: ids.carol, startAt: at(11), endAt: at(30) }),
        rowVersion: upcoming.rowVersion,
      },
      'alice',
    );
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    assert.equal(moved.body.data.delegateUserId, ids.carol);
    const stale = await ctx.send(
      'put',
      `/my/delegations/${upcoming.delegationId}`,
      { ...body({ startAt: at(11), endAt: at(30) }), rowVersion: upcoming.rowVersion },
      'alice',
    );
    assert.equal(stale.status, 409);

    const active = (
      await ctx.send(
        'post',
        '/my/delegations',
        body({ delegateUserId: ids.bob, endAt: at(5) }),
        'carol',
      )
    ).body.data;
    const input = {
      delegateUserId: ids.bob,
      scopeType: 'ALL',
      allowedActions: ['APPROVE'],
      startAt: active.startAt,
      endAt: at(8),
      reason: 'Longer',
      rowVersion: active.rowVersion,
    };
    const extended = await ctx.send(
      'put',
      `/my/delegations/${active.delegationId}`,
      input,
      'carol',
    );
    assert.equal(extended.status, 200, JSON.stringify(extended.body));
    assert.deepEqual(extended.body.data.allowedActions, ['APPROVE']);
    const swap = await ctx.send(
      'put',
      `/my/delegations/${active.delegationId}`,
      { ...input, delegateUserId: ids.alice, rowVersion: 2 },
      'carol',
    );
    assert.equal(swap.status, 400);
    assert.equal(swap.body.error.details[0].field, 'delegateUserId');
  });

  it('revokes once and keeps the history; history cannot change', async () => {
    const rule1 = (await ctx.send('post', '/my/delegations', body(), 'alice')).body.data;
    const revoked = await ctx.send(
      'post',
      `/my/delegations/${rule1.delegationId}/revoke`,
      { rowVersion: rule1.rowVersion, reason: 'Back early' },
      'alice',
    );
    assert.equal(revoked.status, 200);
    assert.equal(revoked.body.data.phase, 'REVOKED');
    assert.equal(revoked.body.data.revokedBy, ids.alice);
    assert.equal(revoked.body.data.revokeReason, 'Back early');
    const again = await ctx.send(
      'post',
      `/my/delegations/${rule1.delegationId}/revoke`,
      { rowVersion: 2 },
      'alice',
    );
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, 'DELEGATION_CLOSED');
    // After revoking, a new rule for the same period is allowed.
    assert.equal((await ctx.send('post', '/my/delegations', body(), 'alice')).status, 201);
    assert.equal((await ctx.get('/my/delegations?phase=REVOKED', 'alice')).body.data.length, 1);
  });

  it('lets an administrator manage anyone’s rules, with a reason', async () => {
    const noReason = await ctx.send(
      'post',
      '/delegations',
      body({ delegatorUserId: ids.alice, reason: null }),
    );
    assert.equal(noReason.status, 400);
    const made = await ctx.send(
      'post',
      '/delegations',
      body({ delegatorUserId: ids.alice, reason: 'Urgent travel, requested by HR' }),
    );
    assert.equal(made.status, 201);
    assert.equal(made.body.data.createdBy, ids.admin);
    const listed = await ctx.get('/delegations?search=alice');
    assert.equal(listed.body.data.length, 1);
    const revoke = await ctx.send('post', `/delegations/${made.body.data.delegationId}/revoke`, {
      rowVersion: 1,
    });
    assert.equal(revoke.status, 400, 'a reason is needed for someone else’s rule');
    assert.equal(
      (
        await ctx.send('post', `/delegations/${made.body.data.delegationId}/revoke`, {
          rowVersion: 1,
          reason: 'Returned',
        })
      ).status,
      200,
    );
  });

  it('searches eligible people and offers scopes, within permissions', async () => {
    const people = await ctx.get('/my/delegations/people?search=user', 'alice');
    assert.equal(people.status, 200);
    assert.ok(people.body.data.some((p) => p.userId === ids.bob));
    assert.ok(!people.body.data.some((p) => p.userId === ids.alice), 'yourself is left out');
    const options = await ctx.get('/my/delegations/options', 'reader');
    assert.equal(options.body.data.forms[0].formCode, 'REQF');
    assert.ok(options.body.data.actions.includes('APPROVE'));
    assert.equal((await ctx.get('/my/delegations/people?search=user', 'reader')).status, 403);
    assert.equal((await ctx.send('post', '/my/delegations', body(), 'reader')).status, 403);
    assert.equal((await ctx.get('/my/delegations', 'viewer')).status, 403);
    assert.equal((await ctx.get('/delegations', 'alice')).status, 403);
  });
});
