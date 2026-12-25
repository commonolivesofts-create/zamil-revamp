// The integrity triggers DB-01…DB-06 as the services meet them. Only on stores that have them: the
// Oracle repositories on SQLite (rewritten triggers) and on the TEST database (the real ones).
import { describe, expect, it } from './spec.js';
import { SYSTEM, SYNCED_AT, basics, expense, report } from './builders.js';

const step = (reportId, assignedTo) => ({
  reportId,
  seq: 1,
  stepName: 'Line manager',
  ruleId: null,
  isAuditStep: 'N',
  assignedTo,
  originalAssignee: null,
  status: 'PENDING',
  actedBy: null,
  actedAt: null,
  commentText: null,
  pendingSince: SYNCED_AT,
  remindedAt: null,
  escalatedAt: null,
  cycleNo: 1,
});

/** @param {(data: object, sql: string) => Promise<unknown>} execute runs raw SQL in a transaction */
export function describeTriggerContract(name, makeDataLayer, execute) {
  /** A claim of person 1 with one line, submitted unless `status` says otherwise. */
  const claim = async (data, status = 'PENDING_APPROVAL') =>
    data.withTransaction(async (r) => {
      const { claimant, approver, typeId } = await basics(r);
      const { reportId } = await r.reports.insert(report(claimant), SYSTEM);
      const line = await r.expenses.insert(
        expense(claimant, typeId, '100.00', { reportId }),
        SYSTEM,
      );
      if (status !== 'DRAFT') await r.reports.update(reportId, { status }, SYSTEM);
      return { claimant, approver, reportId, expenseId: line.expenseId };
    });

  describe(`integrity triggers — ${name}`, () => {
    it('DB-01: the claimant cannot approve, someone else can', async () => {
      const data = await makeDataLayer();
      const c = await claim(data);
      const { stepId } = await data.withTransaction((r) =>
        r.approvalSteps.insert(step(c.reportId, c.claimant), SYSTEM),
      );
      const approve = (actedBy) =>
        data.withTransaction((r) =>
          r.approvalSteps.update(stepId, { status: 'APPROVED', actedBy }, { actorId: actedBy }),
        );
      await expect(approve(c.claimant)).rejects.toMatchObject({ code: 'SOD_VIOLATION' });
      expect((await approve(c.approver)).status).toBe('APPROVED');
    });

    it('DB-02: the claimant cannot audit', async () => {
      const data = await makeDataLayer();
      const c = await claim(data, 'PENDING_AUDIT');
      const audit = {
        reportId: c.reportId,
        reasons: ['ANY_WARNING'],
        auditorId: c.claimant,
        outcome: null,
        notes: null,
        actedAt: null,
      };
      await expect(
        data.withTransaction((r) => r.audits.insert(audit, SYSTEM)),
      ).rejects.toMatchObject({ code: 'SOD_VIOLATION' });
      const row = await data.withTransaction((r) =>
        r.audits.insert({ ...audit, auditorId: c.approver }, SYSTEM),
      );
      expect(row.reasons).toEqual(['ANY_WARNING']);
    });

    it('DB-03: only someone else adjusts the approved amount of a submitted line', async () => {
      const data = await makeDataLayer();
      const c = await claim(data, 'PENDING_AUDIT');
      const adjust = (actorId) =>
        data.withTransaction((r) =>
          r.expenses.update(c.expenseId, { approvedAmountSar: 5000 }, { actorId }),
        );
      await expect(adjust(c.claimant)).rejects.toMatchObject({ code: 'SOD_VIOLATION' });
      expect((await adjust(c.approver)).approvedAmountSar).toBe(5000);
    });

    it('DB-03 / DB-06: a claimant edits the amount of a draft line', async () => {
      const data = await makeDataLayer();
      const c = await claim(data, 'DRAFT');
      const saved = await data.withTransaction((r) =>
        r.expenses.update(
          c.expenseId,
          { amount: 9000, amountSar: 9000, netSar: 9000, approvedAmountSar: 9000 },
          { actorId: c.claimant },
        ),
      );
      expect(saved).toMatchObject({ amountSar: 9000, approvedAmountSar: 9000, version: 2 });
    });

    it('DB-04: an advance is not approved by its owner', async () => {
      const data = await makeDataLayer();
      const { claimant } = await claim(data);
      await expect(
        data.withTransaction((r) =>
          r.advances.insert(
            {
              advanceNumber: null,
              personId: claimant,
              businessUnit: 'AAP',
              purpose: 'Trip',
              amountSar: 100000,
              appliedSar: 0,
              refundedSar: 0,
              status: 'APPROVED',
              approverId: claimant,
              approvedAt: null,
              disbursedBy: null,
              disbursedAt: null,
              voucherNo: null,
              fusionRef: null,
            },
            SYSTEM,
          ),
        ),
      ).rejects.toMatchObject({ code: 'SOD_VIOLATION' });
    });

    it('DB-05: history can only be added to', async () => {
      const data = await makeDataLayer();
      await data.withTransaction((r) =>
        r.reportHistory.append({
          entityType: 'REPORT',
          entityId: 1,
          actorId: null,
          action: 'CREATED',
          fromStatus: null,
          toStatus: null,
          detail: null,
        }),
      );
      for (const sql of [
        `UPDATE {owner}eh_report_history SET action = 'X'`,
        'DELETE FROM {owner}eh_report_history',
      ]) {
        await expect(execute(data, sql)).rejects.toThrow(/ORA-20005/);
      }
    });

    it('DB-06: a submitted line keeps its amount; unchanged values may be written again', async () => {
      const data = await makeDataLayer();
      const c = await claim(data);
      const update = (patch) =>
        data.withTransaction((r) => r.expenses.update(c.expenseId, patch, { actorId: c.claimant }));
      await expect(update({ amount: 1, amountSar: 1 })).rejects.toMatchObject({
        code: 'INVALID_STATE',
      });
      await expect(update({ reportId: null })).rejects.toMatchObject({ code: 'INVALID_STATE' });
      expect(await update({ amount: 10000, amountSar: 10000, description: 'New' })).toMatchObject({
        description: 'New',
        amountSar: 10000,
      });
    });
  });
}
