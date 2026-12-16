/*
 * Workflow Manager V2 — E6: a request returned for correction is submitted again as a new round
 * from level 1 (the returned round ends SUPERSEDED); the requester withdraws and an administrator
 * cancels (both with a reason); monitoring, filters, summary and a formula-safe CSV export.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { csvCell, toCsv } from '../src/modules/workflow-manager-v2/runtime/monitor.service.js';
import { defaultLevel } from '../src/modules/workflow-manager-v2/workflows/workflowModel.js';
import { setupLiveForm } from './helpers/wf2Live.js';

// Supervisor, then Supervisor (may return), then Supervisor again (skipped as the same approver).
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
  it('starts a new round from level 1 when the corrected record is submitted again', async () => {
    const { f, ok, submit, applied } = await setupLiveForm({ levels });
    const first = await submit(1);
    const step = async (instanceId, as, body) => {
      const { myTask } = ok(await f.get(`/requests/${instanceId}`, as));
      return ok(
        await f.send(
          'post',
          `/tasks/${myTask.taskId}/decision`,
          { rowVersion: myTask.rowVersion, ...body },
          as,
        ),
      );
    };
    await step(first.instanceId, 'mahmood', { action: 'APPROVE' });
    const returned = await step(first.instanceId, 'bader', {
      action: 'RETURN',
      comment: 'Attach the budget approval',
    });
    assert.equal(returned.status, 'RETURNED');
    assert.equal(applied.at(-1).status, 'RETURNED');

    const again = await submit(1);
    assert.equal(again.resumed, true, 'submitted again after a return');
    assert.notEqual(again.instanceId, first.instanceId, 'a new round');
    assert.equal(again.cycleNo, 2);
    assert.equal(applied.at(-1).status, 'IN_PROCESS');

    // The returned round is closed and points to its successor.
    const old = ok(await f.get(`/requests/${first.instanceId}`, 'zaid'));
    assert.equal(old.status, 'SUPERSEDED');
    assert.ok(old.actions.some((a) => a.actionCode === 'RESUBMITTED_AS_NEW_ROUND'));

    // Every level approves the corrected version again, starting with the supervisor.
    const fresh = ok(await f.get(`/requests/${again.instanceId}`, 'mahmood'));
    assert.equal(fresh.stages[0].status, 'ACTIVE');
    assert.equal(fresh.stages[0].levelName, 'Direct supervisor');
    assert.ok(fresh.myTask, 'the supervisor decides again');
    await step(again.instanceId, 'mahmood', { action: 'APPROVE' });
    const done = await step(again.instanceId, 'bader', { action: 'APPROVE' });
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
    // The requester's own cancel is a withdrawal; the form goes back to Draft like a cancel.
    assert.equal(cancelled.status, 'WITHDRAWN');
    assert.ok(cancelled.actions.some((a) => a.actionCode === 'REQUEST_WITHDRAWN'));
    // The form's handler is told WITHDRAWN, which always makes the record editable again.
    assert.equal(cancelled.canCancel, false);
    assert.ok(cancelled.tasks.every((t) => t.status !== 'OPEN'));
    assert.equal(applied.at(-1).status, 'WITHDRAWN');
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
    assert.equal(all[0].waitingFor, 'Manager User');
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
