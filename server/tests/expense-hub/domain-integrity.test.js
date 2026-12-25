// Service-layer integrity (D-33): the rules the DB triggers repeat.
import { parseSar } from '../../src/modules/expense-hub/shared/index.js';

import { beforeEach, describe, expect, it } from './support/spec.js';
import { SYSTEM, basics, expense, report } from './support/builders.js';
import { MemoryDataLayer } from '../../src/modules/expense-hub/data/memory/store.js';
import {
  adjustLineAmount,
  assertAdvanceActor,
  assertNotOwnClaim,
  recordAuditOutcome,
  transitionReport,
} from '../../src/modules/expense-hub/domain/integrity.js';

let data;
let ids;

async function setReportStatus(status) {
  await data.withTransaction((r) => r.reports.update(ids.reportId, { status }, SYSTEM));
}

beforeEach(async () => {
  data = new MemoryDataLayer();
  ids = await data.withTransaction(async (r) => {
    const { claimant, approver, typeId } = await basics(r);
    const rep = await r.reports.insert(report(claimant), SYSTEM);
    const line = await r.expenses.insert(
      expense(claimant, typeId, '500.00', { reportId: rep.reportId, lineNo: 1 }),
      SYSTEM,
    );
    return {
      claimant,
      approver,
      reportId: rep.reportId,
      lineId: line.expenseId,
    };
  });
});

const history = () => data.read((r) => r.reportHistory.listFor('REPORT', ids.reportId));

describe('report status transitions (TRD §4.3)', () => {
  it('moves along an allowed path and writes one history row per move', async () => {
    await data.withTransaction((r) =>
      transitionReport(r, ids.reportId, 'PENDING_APPROVAL', ids.claimant, { action: 'SUBMITTED' }),
    );
    const rows = await history();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: 'SUBMITTED',
      fromStatus: 'DRAFT',
      toStatus: 'PENDING_APPROVAL',
      actorId: ids.claimant,
    });
    expect((await data.read((r) => r.reports.get(ids.reportId)))?.status).toBe('PENDING_APPROVAL');
  });

  it('refuses an illegal jump and changes nothing', async () => {
    await expect(
      data.withTransaction((r) => transitionReport(r, ids.reportId, 'PAID', null)),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect((await data.read((r) => r.reports.get(ids.reportId)))?.status).toBe('DRAFT');
    expect(await history()).toHaveLength(0);
  });

  it('rolls the history row back with a failed transaction', async () => {
    await expect(
      data.withTransaction(async (r) => {
        await transitionReport(r, ids.reportId, 'PENDING_APPROVAL', ids.claimant);
        throw new Error('later step failed');
      }),
    ).rejects.toThrow();
    expect(await history()).toHaveLength(0);
  });
});

describe('DB-01 — no self-approval', () => {
  const check = (employeeNumber) =>
    data.read(async (r) => assertNotOwnClaim(r, await r.reports.get(ids.reportId), employeeNumber));

  it('refuses the claimant, and someone who is no known employee', async () => {
    for (const number of [String(ids.claimant), null]) {
      await expect(check(number)).rejects.toMatchObject({
        code: 'SOD_VIOLATION',
        details: { rule: 'DB-01' },
      });
    }
  });

  it('lets another employee decide, with or without an ExpenseHub profile', async () => {
    await check(String(ids.approver));
    await check('9999');
  });
});

describe('DB-02 — no self-audit', () => {
  const at = '2026-10-18T06:00:00.000Z';
  const record = (auditorId, notes = null) =>
    data.withTransaction((r) =>
      recordAuditOutcome(r, ids.reportId, auditorId, 'RELEASED', { notes, at }),
    );

  it('rejects the claimant as auditor', async () => {
    await expect(record(ids.claimant)).rejects.toMatchObject({
      code: 'SOD_VIOLATION',
      details: { rule: 'DB-02' },
    });
  });

  it('records the outcome of someone else, and of an auditor without a profile', async () => {
    expect(await record(ids.approver, ' Checked ')).toMatchObject({
      auditorId: ids.approver,
      outcome: 'RELEASED',
      notes: 'Checked',
      actedAt: at,
    });
    // EH_AUDIT.NOTES holds 1,000 characters; a comment in Workflow Manager V2 may be longer.
    const long = await record(null, 'x'.repeat(4000));
    expect(long.auditorId).toBeNull();
    expect(long.notes).toHaveLength(1000);
  });
});

describe('DB-03 / DB-06 — line adjustments', () => {
  it('rejects the claimant adjusting their own line', async () => {
    await setReportStatus('PENDING_AUDIT');
    await expect(
      data.withTransaction((r) =>
        adjustLineAmount(r, ids.lineId, parseSar('100'), 'no receipt', ids.claimant),
      ),
    ).rejects.toMatchObject({ code: 'SOD_VIOLATION', details: { rule: 'DB-03' } });
  });

  it('allows adjustments only during audit', async () => {
    await expect(
      data.withTransaction((r) =>
        adjustLineAmount(r, ids.lineId, parseSar('100'), 'no receipt', ids.approver),
      ),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });

  it('reduces a line, keeps the original amount and logs it (FR-AUD-04)', async () => {
    await setReportStatus('PENDING_AUDIT');
    const line = await data.withTransaction((r) =>
      adjustLineAmount(r, ids.lineId, parseSar('350.00'), 'Over hotel cap', ids.approver),
    );
    expect(line).toMatchObject({
      amountSar: parseSar('500.00'),
      approvedAmountSar: parseSar('350.00'),
      adjustmentReason: 'Over hotel cap',
    });
    const rows = await data.read((r) => r.reportHistory.listFor('EXPENSE', ids.lineId));
    expect(rows[0]?.action).toBe('LINE_ADJUSTED');
  });

  it('never raises a line above the claimed amount', async () => {
    await setReportStatus('PENDING_AUDIT');
    await expect(
      data.withTransaction((r) =>
        adjustLineAmount(r, ids.lineId, parseSar('600'), 'typo', ids.approver),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });
});

describe('DB-04 — advances', () => {
  it('rejects the owner approving or paying out their own advance', () => {
    const advance = { personId: 7 };
    expect(() => assertAdvanceActor(advance, 7)).toThrow(/own advance/);
    expect(() => assertAdvanceActor(advance, 8)).not.toThrow();
  });
});
