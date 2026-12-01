/*
 * Workflow Manager V2 — E6: a request returned for correction continues its cycle when submitted
 * again (new round from the returning level, earlier approvals kept, skipped levels stay
 * skipped); cancelling (requester or administrator, with a reason); monitoring, filters, summary
 * and a formula-safe CSV export.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { csvCell, toCsv } from '../src/modules/workflow-manager-v2/runtime/monitor.service.js';
import { resumePlan } from '../src/modules/workflow-manager-v2/runtime/submissionModel.js';
import { defaultLevel } from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { setupLiveForm } from './helpers/wf2Live.js';

// Supervisor, then Bader (may return), then Bader again (skipped as the same approver).
const levels = (n) => [
  { ...defaultLevel('l1', 'Direct supervisor'), actions: ['APPROVE', 'REJECT', 'RETURN'] },
  {
    ...defaultLevel('l2', 'HR'),
    approvers: [{ type: 'EMPLOYEE', employeeNumber: n.bader }],
    actions: ['APPROVE', 'REJECT', 'RETURN'],
  },
  { ...defaultLevel('l3', 'HR check'), approvers: [{ type: 'EMPLOYEE', employeeNumber: n.bader }] },
];

describe('V2 return-for-correction rounds', () => {
  it('plans a new round from the returning level', () => {
    const stage = (stageNo, iterationNo, status) => ({
      stageNo,
      iterationNo,
      status,
      levelId: `l${stageNo}`,
      levelName: `L${stageNo}`,
      mode: 'ANY',
    });
    const plan = resumePlan(
      [stage(1, 1, 'APPROVED'), stage(2, 1, 'RETURNED'), stage(3, 1, 'CANCELLED')],
      2,
      [{ skipped: false }, { skipped: false }, { skipped: true }],
    );
    assert.deepEqual(
      plan.map((s) => [s.stageNo, s.iterationNo, s.status]),
      [
        [2, 2, 'ACTIVE'],
        [3, 2, 'SKIPPED'],
      ],
    );
  });

  it('continues the same cycle after correction and keeps earlier approvals', async () => {
    const { f, ok, submit, applied } = await setupLiveForm({ levels });
    const first = await submit(1);
    const step = async (as, body) => {
      const { myTask } = ok(await f.get(`/requests/${first.instanceId}`, as));
      return ok(
        await f.send(
          'post',
          `/tasks/${myTask.taskId}/decision`,
          { rowVersion: myTask.rowVersion, ...body },
          as,
        ),
      );
    };
    await step('mahmood', { action: 'APPROVE' });
    const returned = await step('bader', {
      action: 'RETURN',
      comment: 'Attach the budget approval',
    });
    assert.equal(returned.status, 'RETURNED');
    assert.equal(applied.at(-1).status, 'RETURNED');

    const again = await submit(1);
    assert.equal(again.resumed, true);
    assert.equal(again.instanceId, first.instanceId, 'same cycle');
    assert.equal(again.cycleNo, 1);
    assert.equal(applied.at(-1).status, 'IN_PROCESS');
    const resumed = ok(await f.get(`/requests/${first.instanceId}`, 'bader'));
    assert.deepEqual(
      resumed.stages.map((s) => `${s.levelName}:${s.status}`),
      [
        'Direct supervisor:APPROVED',
        'HR:RETURNED',
        'HR:ACTIVE',
        'HR check:SKIPPED',
        'HR check:SKIPPED',
      ],
    );
    assert.ok(resumed.myTask, 'Bader decides again');
    assert.ok(resumed.actions.some((a) => a.actionCode === 'RESUBMITTED_AFTER_CORRECTION'));
    const done = await step('bader', { action: 'APPROVE' });
    assert.equal(done.status, 'APPROVED');
  });
});

describe('V2 cancelling a request (E6)', () => {
  it('lets the requester cancel with a reason; others cannot', async () => {
    const { f, ok, submit, applied } = await setupLiveForm({ levels });
    const { instanceId } = await submit(2);
    const detail = ok(await f.get(`/requests/${instanceId}`, 'zaid'));
    assert.equal(detail.canCancel, true);
    assert.equal(ok(await f.get(`/requests/${instanceId}`, 'mahmood')).canCancel, false);
    const cancel = (body, as) =>
      f.send(
        'post',
        `/requests/${instanceId}/cancel`,
        { rowVersion: detail.rowVersion, ...body },
        as,
      );
    assert.equal((await cancel({ comment: 'x' }, 'mahmood')).status, 403);
    assert.equal((await cancel({ comment: 'x' }, 'carol')).status, 404);
    assert.equal((await cancel({}, 'zaid')).body.error.code, 'COMMENT_REQUIRED');
    assert.equal(
      (await cancel({ comment: 'x', rowVersion: 99 }, 'zaid')).body.error.code,
      'STALE_RECORD',
    );
    const cancelled = ok(await cancel({ comment: 'Position no longer needed' }, 'zaid'));
    assert.equal(cancelled.status, 'CANCELLED');
    assert.equal(cancelled.canCancel, false);
    assert.ok(cancelled.tasks.every((t) => t.status !== 'OPEN'));
    assert.equal(applied.at(-1).status, 'CANCELLED');
    assert.equal(ok(await f.get('/worklist', 'mahmood')).length, 0, 'the task left the worklist');
    // A cancelled record may be submitted again as a new cycle.
    assert.equal((await submit(2)).cycleNo, 2);
  });

  it('lets an administrator cancel, and saves nothing when the form cannot be cancelled', async () => {
    const { f, ok, submit, handler } = await setupLiveForm({ levels });
    const { instanceId } = await submit(3);
    const { rowVersion } = ok(await f.get(`/requests/${instanceId}`, 'recovery'));
    handler.fail = true;
    const failed = await f.send(
      'post',
      `/requests/${instanceId}/cancel`,
      { comment: 'Duplicate', rowVersion },
      'recovery',
    );
    assert.equal(failed.body.error.code, 'STATUS_NOT_APPLIED');
    assert.equal(f.wf2.state().instances[0].status, 'IN_PROCESS');
    handler.fail = false;
    const cancelled = ok(
      await f.send(
        'post',
        `/requests/${instanceId}/cancel`,
        { comment: 'Duplicate', rowVersion },
        'recovery',
      ),
    );
    assert.equal(cancelled.status, 'CANCELLED');
    assert.deepEqual(cancelled.actions.find((a) => a.actionCode === 'REQUEST_CANCELLED').detail, {
      byAdministrator: true,
    });
  });
});

describe('V2 monitoring and export (E6)', () => {
  it('lists every request with filters, summarises and exports a safe CSV', async () => {
    const { f, ok, submit } = await setupLiveForm({ levels });
    const a = await submit(4);
    await submit(5);
    f.wf2.state().tasks.find((t) => t.instanceId === a.instanceId).dueAt = new Date(
      Date.now() - 3600000,
    ).toISOString();
    const all = ok(await f.get('/monitor/requests', 'monitor'));
    assert.equal(all.length, 2);
    assert.equal(all[0].waitingFor, 'Mahmood User');
    const overdue = ok(await f.get('/monitor/requests?overdue=true', 'monitor'));
    assert.deepEqual(
      overdue.map((r) => r.instanceId),
      [a.instanceId],
    );
    assert.equal(ok(await f.get('/monitor/requests?status=APPROVED', 'monitor')).length, 0);
    const summary = ok(await f.get('/monitor/summary', 'monitor'));
    assert.equal(summary.byStatus.IN_PROCESS, 2);
    assert.equal(summary.overdueTasks, 1);
    assert.equal(summary.forms[0].running, 2);
    const exported = ok(await f.get('/monitor/export?overdue=true', 'monitor'));
    assert.match(exported.filename, /^workflow-requests-\d{12}\.csv$/);
    assert.equal(exported.rows, 1);
    const lines = exported.csv
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    assert.equal(lines.length, 2);
    assert.match(lines[0], /^"Request","Form","Reference"/);
    assert.match(lines[1], /"Yes","No"$/);
    assert.equal((await f.get('/monitor/requests', 'zaid')).status, 403);
    assert.equal((await f.get('/monitor/export', 'mahmood')).status, 403);
  });

  it('neutralises spreadsheet formulas in exported cells', () => {
    assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
    assert.equal(csvCell('-5'), `"'-5"`);
    assert.equal(csvCell(null), '');
    assert.match(toCsv([]), /^\uFEFF"Request"/);
  });
});
