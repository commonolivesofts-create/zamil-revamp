// The claim's form handler, as Workflow Manager V2 calls it: who may open a claim, what each
// workflow outcome does to its status, and that a failure undoes the whole decision.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  findAccount,
  registerClaimHandler,
} from '../../src/modules/expense-hub/approvals/claimHandler.js';
import { CLAIM_FORM_CODE } from '../../src/modules/expense-hub/approvals/claimWorkflow.js';
import { PERMISSIONS as P } from '../../src/modules/expense-hub/shared/index.js';
import { createFormHandlerRegistry } from '../../src/modules/workflow-manager-v2/integration/formHandlers.js';
import { demoAuthorization, grantRows, grantsOf } from './support/access.js';
import { WORKFLOW_ADMIN } from './support/claim-approvals.js';
import { journey } from './support/workflow.js';

const keyOf = (reportId) => ({ REPORT_ID: String(reportId) });

/** A submitted claim of 1011 (AAP) and the handler's calls on a transaction of the store. */
async function claim(options) {
  const j = await journey(undefined, options);
  const report = await j.submit(
    '1011',
    await j.draft('1011', [await j.expense('1011', '500', { receipt: true })]),
  );
  const handler = j.approvals.handlers.get(CLAIM_FORM_CODE);
  const call = (method) => (change) =>
    j.data.withTransaction((r) =>
      r.onConnection((c) =>
        handler[method](c, {
          recordKey: keyOf(report.reportId),
          actorUserId: '1005',
          comment: null,
          ...change,
        }),
      ),
    );
  return {
    ...j,
    report,
    canView: (userId, recordKey = keyOf(report.reportId)) =>
      j.data.read((r) => r.onConnection((c) => handler.canView(c, { userId, recordKey }))),
    applyStatus: call('applyStatus'),
    levelStarted: call('onLevelStarted'),
    stored: () =>
      j.data.read(async (r) => ({
        report: await r.reports.get(report.reportId),
        audit: (await r.audits.getByReport(report.reportId)) ?? null,
        history: await r.reportHistory.listFor('REPORT', report.reportId),
      })),
  };
}

const refusedWith = (code) => (error) => {
  assert.equal(error.code, code, error.message);
  return true;
};

describe('canView', () => {
  it('is the rule of the claim page', async () => {
    const j = await claim();
    const expected = {
      1011: true, // the claimant
      1010: true, // decides on it now
      1005: true, // Accountant of the claim's business unit
      1007: true, // Finance AP, every business unit
      1006: false, // Accountant of another business unit
      1012: false, // a colleague
      1009: false, // the ExpenseHub administrator does not see claims
      9999: false, // nobody
    };
    for (const [userId, allowed] of Object.entries(expected)) {
      assert.equal(await j.canView(userId), allowed, userId);
    }
  });

  it('is false for a key that names no claim', async () => {
    const j = await claim();
    for (const key of [keyOf(987654), keyOf('x'), keyOf(-1), {}, null]) {
      assert.equal(await j.canView('1007', key), false, JSON.stringify(key));
    }
  });

  it('needs the ExpenseHub permission itself', async () => {
    const grants = (n) => (n === '1007' ? grantRows([P.CLAIMS_VIEW]) : grantsOf(n));
    const j = await claim({ grants });
    assert.equal(await j.canView('1007'), false);
  });
});

describe('applyStatus', () => {
  it('leaves a claim alone that already has the status', async () => {
    const j = await claim();
    const before = await j.stored();
    await j.applyStatus({ status: 'IN_PROCESS', actorUserId: '1011' });
    assert.deepEqual(await j.stored(), before);

    await j.applyStatus({ status: 'APPROVED' });
    const approved = await j.stored();
    assert.equal(approved.report.status, 'READY_FOR_PAYMENT');
    await j.applyStatus({ status: 'APPROVED' });
    assert.deepEqual(await j.stored(), approved);
  });

  it('refuses an outcome the claim cannot take', async () => {
    const j = await claim();
    await assert.rejects(j.applyStatus({ status: 'PAID' }), refusedWith('INVALID_STATE'));
    await j.applyStatus({ status: 'APPROVED' });
    for (const status of ['REJECTED', 'RETURNED', 'WITHDRAWN', 'CANCELLED', 'IN_PROCESS']) {
      await assert.rejects(j.applyStatus({ status }), refusedWith('INVALID_STATE'), status);
    }
    assert.equal((await j.stored()).report.status, 'READY_FOR_PAYMENT');
  });

  it('never lets the claimant, or someone who cannot be identified, decide', async () => {
    const j = await claim();
    const before = await j.stored();
    for (const status of ['APPROVED', 'REJECTED']) {
      for (const actorUserId of ['1011', WORKFLOW_ADMIN, null]) {
        await assert.rejects(
          j.applyStatus({ status, actorUserId }),
          refusedWith('SOD_VIOLATION'),
          `${status} by ${actorUserId}`,
        );
      }
    }
    assert.deepEqual(await j.stored(), before);
  });

  it('names a person without an ExpenseHub profile in the history', async () => {
    const j = await claim();
    await j.applyStatus({
      status: 'CANCELLED',
      actorUserId: WORKFLOW_ADMIN,
      comment: 'Sent twice',
    });
    const { report, history } = await j.stored();
    assert.equal(report.status, 'DRAFT');
    const entry = history.find((h) => h.action === 'CANCELLED');
    assert.equal(entry.actorId, null);
    assert.deepEqual(entry.detail, { comment: 'Sent twice', actorName: 'Workflow administrator' });
  });
});

describe('onLevelStarted', () => {
  const AUDIT_ALL = async (j) =>
    j.data.withTransaction((r) =>
      r.auditRules.update('RANDOM_PCT', { active: 'Y', paramNumber: 100 }, { actorId: null }),
    );
  const LAST = { levelName: 'Accountant', isLast: true, approverUserIds: ['1005'] };

  it('starts the audit only at the last level, for an auditor of the business unit', async () => {
    const j = await claim();
    await AUDIT_ALL(j);
    for (const level of [
      { ...LAST, isLast: false },
      { ...LAST, approverUserIds: ['1006'] }, // audits another business unit
      { ...LAST, approverUserIds: ['1010'] }, // approves, but is no auditor
    ]) {
      await j.levelStarted(level);
      assert.equal((await j.stored()).report.status, 'PENDING_APPROVAL', JSON.stringify(level));
    }
    await j.levelStarted(LAST);
    const selected = await j.stored();
    assert.equal(selected.report.status, 'PENDING_AUDIT');
    assert.equal(selected.report.auditSelected, 'Y');
    assert.ok(selected.audit);
    await j.levelStarted(LAST);
    assert.deepEqual(await j.stored(), selected, 'a second call changes nothing');
  });

  it('undoes the whole decision when it fails, and works again afterwards', async () => {
    const j = await claim();
    let { report } = j;
    while (report.waitingOn.levelName !== 'Finance Manager') report = await j.decide(report);
    const before = await j.stored();
    const tasks = await j.approvals.holders(report.reportId);

    const auditRules = {
      list: async () => {
        throw new Error('The audit rules could not be read.');
      },
    };
    const failing = (fn) => (r) =>
      fn(
        new Proxy(r, { get: (repos, name) => (name === 'auditRules' ? auditRules : repos[name]) }),
      );
    const { on } = j.data;
    j.data.on = (connection, fn, options) => on.call(j.data, connection, failing(fn), options);
    await assert.rejects(j.decide(report), refusedWith('STATUS_NOT_APPLIED'));
    assert.deepEqual(await j.stored(), before);
    assert.deepEqual(await j.approvals.holders(report.reportId), tasks);

    j.data.on = on;
    assert.equal((await j.decide(report)).waitingOn.levelName, 'Accountant');
  });
});

describe('registration', () => {
  it('happens once, however often the application is composed', () => {
    const registry = createFormHandlerRegistry();
    const deps = { registry, data: {}, workflow: {}, authorizationService: demoAuthorization() };
    registerClaimHandler(deps);
    const first = registry.get(CLAIM_FORM_CODE);
    registerClaimHandler(deps);
    assert.equal(registry.get(CLAIM_FORM_CODE), first);
  });

  it('reads the account behind a user id with a bound id', async () => {
    const calls = [];
    const connection = (rows) => ({
      execute: async (sql, binds) => {
        calls.push({ sql, binds });
        return { rows };
      },
    });
    assert.deepEqual(
      await findAccount(connection([{ EMPLOYEE_NUMBER: 1005, FULL_NAME: 'An Accountant' }]), '77'),
      { employeeNumber: '1005', name: 'An Accountant' },
    );
    assert.deepEqual(await findAccount(connection([]), '78'), { employeeNumber: null, name: null });
    assert.deepEqual(
      calls.map((c) => c.binds),
      [{ userId: '77' }, { userId: '78' }],
    );
    assert.doesNotMatch(calls[0].sql, /77/);
    // The name lookup has its own `u`: an outer `u` would make it match every user.
    assert.match(calls[0].sql, /WHERE u\.user_id = account\.user_id/);
  });
});

describe('without Workflow Manager V2', () => {
  it('shows claims without approvals and submits none', async () => {
    const j = await journey(undefined, { withoutApprovals: true });
    const draft = await j.draft('1011', [await j.expense('1011', '500', { receipt: true })]);
    const refused = await j.submit('1011', draft, 409);
    assert.equal(refused.error.code, 'APPROVAL_NOT_LIVE');
    const { status, waitingOn, workflow } = await j.detail(draft.reportId);
    assert.deepEqual(
      { status, waitingOn, workflow },
      {
        status: 'DRAFT',
        waitingOn: null,
        workflow: { live: false, cycles: [], current: null, myTask: null, question: null },
      },
    );
  });
});
