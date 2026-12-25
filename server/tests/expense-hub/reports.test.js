// A claim from draft to its last approval: the checks at submit, the route of the published workflow
// (scripts/expense-hub-workflow-setup.js) in the real approval engine, and what each outcome does to
// the claim. Every change of status is in its history.
import { describe, expect, it } from './support/spec.js';
import { WORKFLOW_ADMIN } from './support/claim-approvals.js';
import { H } from './support/test-utils.js';
import { journey } from './support/workflow.js';

/** A report over flights of these amounts, without receipts. */
async function draftOf(j, who, amounts = ['1000']) {
  const ids = [];
  for (const amount of amounts) ids.push(await j.expense(who, amount));
  return j.draft(who, ids);
}

const submitted = async (j, who, amounts) => j.submit(who, await draftOf(j, who, amounts));

const correct = async (j, who, report) =>
  (
    await (
      await j.as(who)
    )
      .post(`/api/v1/reports/${report.reportId}/correct`)
      .set(H)
      .send({ version: report.version })
      .expect(200)
  ).body;

/** Approves level by level: [level, who decided] of the whole route. */
async function routeOf(j, report) {
  const route = [];
  let current = report;
  while (current.waitingOn) {
    route.push([current.waitingOn.levelName, ...current.waitingOn.approvers]);
    current = await j.decide(current);
  }
  expect(current.status).toBe('READY_FOR_PAYMENT');
  return route;
}

/** Everything a refused step must leave alone. */
const stateOf = async (j) => ({
  claims: await j.data.read(async (r) => ({
    reports: await r.reports.listByStatus(['DRAFT', 'PENDING_APPROVAL', 'PENDING_AUDIT']),
    mail: (await r.notifications.listRecent(100)).length,
  })),
  engine: structuredClone(j.approvals.wf2.state()),
});

describe('approval route', () => {
  it('SAR 6,000 goes to the managers, the Finance Manager and the Accountant, who audits it', async () => {
    const j = await journey();
    let report = await draftOf(j, '1011', ['4000', '2000']);
    expect(report).toMatchObject({
      status: 'DRAFT',
      reportNumber: null,
      totalSar: '6000.00',
      lineCount: 2,
      waitingOn: null,
      workflow: { live: true, cycles: [], current: null, myTask: null },
    });

    report = await j.submit('1011', report);
    expect(report).toMatchObject({
      status: 'PENDING_APPROVAL',
      reportNumber: 'EH-AAP-2026-000001',
      waitingOn: {
        levelName: 'Line manager',
        approvers: ['Majed Al-Anazi'],
        since: '2026-10-18T06:00:00.000Z',
      },
      workflow: { myTask: null, current: { status: 'IN_PROCESS' } },
    });

    for (const approver of ['1010', '1001', '1002']) {
      j.time.advance(3_600_000);
      report = await j.decide(
        report,
        'APPROVE',
        approver === '1001' ? 'OK for the plant' : null,
        approver,
      );
    }
    // Above SAR 3,000 the last level is a full audit (FR-AUD-01).
    expect(report).toMatchObject({
      status: 'PENDING_AUDIT',
      waitingOn: { levelName: 'Accountant', approvers: ['Omar Al-Shehri'] },
    });
    j.time.advance(3_600_000);
    report = await j.decide(report, 'APPROVE', 'Receipts checked', '1005');
    expect(report).toMatchObject({
      status: 'READY_FOR_PAYMENT',
      approvedAt: '2026-10-18T10:00:00.000Z',
      waitingOn: null,
      workflow: { current: null },
    });

    const [cycle] = report.workflow.cycles;
    expect(cycle).toMatchObject({ cycleNo: 1, status: 'APPROVED' });
    const decided = cycle.stages.filter((s) => s.status !== 'SKIPPED');
    expect(decided.map((s) => [s.levelName, s.decisions[0].name, s.decisions[0].outcome])).toEqual([
      ['Line manager', 'Majed Al-Anazi', 'APPROVED'],
      ['Line manager, level 2', 'Khalid Al-Harbi', 'APPROVED'],
      ['Finance Manager', 'Faisal Al-Qahtani', 'APPROVED'],
      ['Accountant', 'Omar Al-Shehri', 'APPROVED'],
    ]);
    expect(decided[1].decisions[0]).toMatchObject({
      at: '2026-10-18T08:00:00.000Z',
      comment: 'OK for the plant',
    });

    // The claim's own history: every change of its status, newest first.
    expect(report.history.map((h) => [h.action, h.actorName]).reverse()).toEqual([
      ['CREATED', 'Ahmed Al-Subaie'],
      ['SUBMITTED', 'Ahmed Al-Subaie'],
      ['AUDIT_SELECTED', 'Faisal Al-Qahtani'],
      ['AUDIT_RELEASED', 'Omar Al-Shehri'],
    ]);
    // Workflow Manager V2 tells people about approvals, not ExpenseHub.
    expect(await j.mail()).toEqual([]);
  });

  it('nobody approves their own claim, on any level', async () => {
    const j = await journey();
    const small = async (who) =>
      routeOf(
        j,
        await j.submit(who, await j.draft(who, [await j.expense(who, '500', { receipt: true })])),
      );
    // The CEO has nobody above them.
    expect(await small('1001')).toEqual([
      ['Finance Manager', 'Faisal Al-Qahtani'],
      ['Accountant', 'Omar Al-Shehri'],
    ]);
    // The Finance Manager's manager decides on that level.
    expect(await small('1002')).toEqual([
      ['Line manager', 'Khalid Al-Harbi'],
      ['Finance Manager', 'Khalid Al-Harbi'],
      ['Accountant', 'Omar Al-Shehri'],
    ]);
    expect((await small('1005')).at(-1)).toEqual(['Accountant', 'Faisal Al-Qahtani']);
  });

  it('goes to the Accountant of the claim’s business unit', async () => {
    const j = await journey();
    expect((await routeOf(j, await submitted(j, '1013', ['500']))).at(-1)).toEqual([
      'Accountant',
      'Reem Al-Ghamdi',
    ]);
  });

  it('the page and the lists name who has the claim, and the approver’s own task', async () => {
    const j = await journey();
    const { reportId } = await submitted(j, '1011');
    const list = (await (await j.as('1011')).get('/api/v1/reports').expect(200)).body.items;
    expect(list).toHaveLength(1);
    expect(list[0].waitingOn).toEqual({
      levelName: 'Line manager',
      approvers: ['Majed Al-Anazi'],
      since: '2026-10-18T06:00:00.000Z',
    });
    const mine = await j.detail(reportId, '1010');
    const { instanceId } = mine.workflow.current;
    expect(mine.workflow.myTask).toEqual({
      taskId: expect.any(String),
      rowVersion: expect.any(Number),
      instanceId,
      levelName: 'Line manager',
      isLast: false,
    });
    expect((await j.detail(reportId, '1007')).workflow.myTask).toBeNull();
    // Names, never user ids.
    expect(JSON.stringify(mine.workflow)).not.toContain('1010');
  });
});

describe('submit is refused, and nothing changes', () => {
  it('while claims are not switched on in Workflow Manager V2', async () => {
    const j = await journey();
    const report = await draftOf(j, '1011');
    j.approvals.setLive(false);
    const before = await stateOf(j);
    const res = await j.submit('1011', report, 409);
    expect(res.error).toMatchObject({
      code: 'APPROVAL_NOT_LIVE',
      message: expect.stringContaining('not switched on'),
    });
    expect(await stateOf(j)).toEqual(before);
    expect((await j.detail(report.reportId)).workflow.live).toBe(false);
  });

  it('when the workflow finds no approver, with its reasons; the number stays free', async () => {
    const j = await journey();
    const orphan = await draftOf(j, '1016');
    const before = await stateOf(j);
    const res = await j.submit('1016', orphan, 409);
    expect(res.error).toMatchObject({
      code: 'WORKFLOW_CANNOT_START',
      message: 'Not every approval level has someone who can act.',
    });
    expect(JSON.stringify(res.error.details)).toContain('Line manager');
    expect(await stateOf(j)).toEqual(before);
    // The next claim of that business unit takes the number the refused one did not use.
    expect((await submitted(j, '1015')).reportNumber).toBe('EH-APP-2026-000001');
  });

  it('when the approval engine fails halfway', async () => {
    const j = await journey();
    const report = await draftOf(j, '1011');
    const before = await stateOf(j);
    j.approvals.wf2.failNext('insertStage');
    await j.submit('1011', report, 500);
    expect(await stateOf(j)).toEqual(before);
    expect((await j.submit('1011', report)).status).toBe('PENDING_APPROVAL');
  });

  it('without reimbursement set-up (FR-SET-02)', async () => {
    const j = await journey();
    const res = await j.submit('1014', await draftOf(j, '1014', ['100']), 422);
    expect(res.error.code).toBe('PREREQUISITE_MISSING');
    expect(res.error.details.checks).toEqual([
      expect.objectContaining({ code: 'PAYEE', contact: 'FINANCE' }),
    ]);
  });

  it('when a line now breaks a blocking rule (re-checked at submit)', async () => {
    const j = await journey();
    const report = await draftOf(j, '1011', ['500']);
    // Fusion disabled the employee's cost centre after the line was saved (FR-POL-05).
    await j.data.withTransaction(async (r) => {
      const cc = await r.coaValues.get({ segment: 'COST_CENTER', value: '127' });
      await r.coaValues.upsert({ ...cc, enabled: 'N' });
    });
    const res = await j.submit('1011', report, 422);
    expect(res.error.code).toBe('POLICY_BLOCK');
    expect(res.error.details.lines[0].results[0].rule).toBe('ACCOUNT');
    expect(await j.detail(report.reportId)).toMatchObject({ status: 'DRAFT', reportNumber: null });
  });

  it('while it is already in approval', async () => {
    const j = await journey();
    const report = await submitted(j, '1011');
    const again = await j.submit('1011', report, 409);
    expect(again.error.code).toBe('INVALID_STATE');
    expect((await j.detail(report.reportId)).workflow.cycles).toHaveLength(1);
  });
});

describe('reject → correct → submit again (FR-REP-04)', () => {
  it('needs a reason and starts a new round from the first level, with the same number', async () => {
    const j = await journey();
    let report = await j.decide(await submitted(j, '1011'));

    await expect(j.decide(report, 'REJECT')).rejects.toMatchObject({ code: 'COMMENT_REQUIRED' });
    report = await j.decide(report, 'REJECT', 'Attach the boarding pass');
    expect(report).toMatchObject({
      status: 'REJECTED',
      waitingOn: null,
      permissions: { canCorrect: true, canSubmit: false, canWithdraw: false },
      workflow: { current: null, cycles: [{ status: 'REJECTED' }] },
    });
    expect(report.history[0]).toMatchObject({
      action: 'REJECTED',
      actorName: 'Khalid Al-Harbi',
      comment: 'Attach the boarding pass',
    });

    report = await correct(j, '1011', report);
    expect(report.status).toBe('DRAFT');
    report = await j.submit('1011', report);
    expect(report.reportNumber).toBe('EH-AAP-2026-000001');
    expect(report.waitingOn.levelName).toBe('Line manager');
    expect(report.workflow.cycles.map((c) => [c.cycleNo, c.status])).toEqual([
      [2, 'IN_PROCESS'],
      [1, 'REJECTED'],
    ]);
    expect((await j.approveAll(report)).status).toBe('READY_FOR_PAYMENT');
  });
});

describe('return, withdraw and cancel: the claim is a draft again', () => {
  it('returned: the claimant changes it and submits it as a new round', async () => {
    const j = await journey();
    let report = await submitted(j, '1011', ['1000', '200']);
    report = await j.decide(report, 'RETURN', 'Split the hotel from the flight');
    expect(report).toMatchObject({
      status: 'DRAFT',
      waitingOn: null,
      permissions: { canEdit: true, canSubmit: true, canDelete: false, canWithdraw: true },
      workflow: { current: { status: 'RETURNED' } },
    });
    expect(report.history[0]).toMatchObject({
      action: 'RETURNED',
      comment: 'Split the hotel from the flight',
    });

    const claimant = await j.as('1011');
    report = (
      await claimant
        .patch(`/api/v1/reports/${report.reportId}`)
        .set(H)
        .send({
          purpose: 'Flight only',
          expenseIds: [report.lines[0].expenseId],
          version: report.version,
        })
        .expect(200)
    ).body;
    report = await j.submit('1011', report);
    expect(report).toMatchObject({
      status: 'PENDING_APPROVAL',
      reportNumber: 'EH-AAP-2026-000001',
      totalSar: report.lines[0].amountSar,
    });
    expect(report.workflow.cycles.map((c) => [c.cycleNo, c.status])).toEqual([
      [2, 'IN_PROCESS'],
      [1, 'SUPERSEDED'],
    ]);
  });

  it('withdrawn by the claimant, also after an approval or in audit', async () => {
    const j = await journey();
    let report = await submitted(j, '1011', ['4000']);
    report = await j.toLastLevel(report);
    expect(report).toMatchObject({ status: 'PENDING_AUDIT', permissions: { canWithdraw: true } });
    await j.approvals.cancel('1011', report.reportId, 'Wrong trip');
    report = await j.detail(report.reportId);
    expect(report).toMatchObject({
      status: 'DRAFT',
      audit: null,
      permissions: { canWithdraw: false, canSubmit: true },
      workflow: { current: null, cycles: [{ status: 'WITHDRAWN' }] },
    });
    expect(report.history[0]).toMatchObject({
      action: 'WITHDRAWN',
      actorName: 'Ahmed Al-Subaie',
      comment: 'Wrong trip',
    });
    expect((await j.submit('1011', report)).workflow.cycles).toHaveLength(2);
  });

  it('cancelled by an administrator without an ExpenseHub profile', async () => {
    const j = await journey();
    let report = await submitted(j, '1011');
    await j.approvals.cancel(WORKFLOW_ADMIN, report.reportId, 'Submitted twice');
    report = await j.detail(report.reportId);
    expect(report.status).toBe('DRAFT');
    expect(report.history[0]).toMatchObject({
      action: 'CANCELLED',
      actorName: 'Workflow administrator',
      comment: 'Submitted twice',
    });
  });

  it('withdrawn after it was returned', async () => {
    const j = await journey();
    let report = await submitted(j, '1011');
    report = await j.decide(report, 'RETURN', 'Which customer?');
    const { history } = report;
    await j.approvals.cancel('1011', report.reportId);
    report = await j.detail(report.reportId);
    expect(report).toMatchObject({
      status: 'DRAFT',
      history,
      permissions: { canWithdraw: false },
      workflow: { current: null },
    });
  });
});

describe('segregation of duties and access (D-24, API §1)', () => {
  it('approvers, Finance and auditors of the business unit see a claim; others do not', async () => {
    const j = await journey();
    const { reportId } = await submitted(j, '1011');
    const status = async (who) =>
      (await (await j.as(who)).get(`/api/v1/reports/${reportId}`)).status;
    expect(await status('1010')).toBe(200); // has the claim now
    expect(await status('1005')).toBe(200); // audits AAP
    expect(await status('1007')).toBe(200); // Finance, every unit
    expect(await status('1012')).toBe(404);
    expect(await status('1013')).toBe(404); // manager in another unit
    expect(await status('1006')).toBe(404); // audits PKG only
    expect(await status('1002')).toBe(404); // Finance Manager: not yet
    await j.decide(await j.detail(reportId));
    await j.decide(await j.detail(reportId));
    expect(await status('1002')).toBe(200);
    expect(await status('1010')).toBe(200); // decided earlier
  });

  it('the engine refuses anyone but the holder of the task', async () => {
    const j = await journey();
    const report = await submitted(j, '1011');
    const before = await stateOf(j);
    for (const who of ['1002', '1011']) {
      await expect(j.decide(report, 'APPROVE', null, who)).rejects.toMatchObject({
        statusCode: 403,
      });
    }
    expect(await stateOf(j)).toEqual(before);
  });
});

describe('drafts (FR-REP-01)', () => {
  it('edits lines and purpose, and deletes a draft that was never submitted', async () => {
    const j = await journey();
    const claimant = await j.as('1011');
    const report = await draftOf(j, '1011', ['100', '200']);
    const keep = report.lines[0].expenseId;
    const res = await claimant
      .patch(`/api/v1/reports/${report.reportId}`)
      .set(H)
      .send({ purpose: 'Jubail visit', expenseIds: [keep], version: report.version })
      .expect(200);
    expect(res.body).toMatchObject({ purpose: 'Jubail visit', totalSar: '100.00', lineCount: 1 });
    expect((await claimant.get('/api/v1/expenses?unreported=true')).body.items).toHaveLength(1);

    await claimant
      .patch(`/api/v1/reports/${report.reportId}`)
      .set(H)
      .send({ purpose: 'Stale', version: report.version })
      .expect(409);

    await claimant.delete(`/api/v1/reports/${report.reportId}`).set(H).expect(204);
    expect((await claimant.get('/api/v1/expenses?unreported=true')).body.items).toHaveLength(2);
    expect((await claimant.get('/api/v1/reports')).body.items).toEqual([]);
  });

  it('refuses someone else’s expense and keeps submitted reports', async () => {
    const j = await journey();
    const theirs = await j.expense('1012', '100');
    const res = await (
      await j.as('1011')
    )
      .post('/api/v1/reports')
      .set(H)
      .send({ purpose: 'Mine', expenseIds: [theirs] })
      .expect(400);
    expect(res.body.error.details.issues[0].path).toBe('expenseIds');

    const { reportId } = await submitted(j, '1011');
    await (await j.as('1011')).delete(`/api/v1/reports/${reportId}`).set(H).expect(409);
  });
});
