// Expense claims on Workflow Manager V2: the only place ExpenseHub calls the approval engine.
// Every call runs on the connection of the read or transaction it is given, so a submitted claim
// and its approval request commit or roll back together. Without a runtime (demo data in memory)
// no claim can be submitted and none has an approval history.
import { EhError } from '../expenseHub.errors.js';

export const CLAIM_FORM_CODE = 'EXPENSE_CLAIM';

const recordKeyOf = (reportId) => ({ REPORT_ID: String(reportId) });

/** The claim a workflow record key names, or null. */
export function reportIdOf(recordKey) {
  const reportId = Number(recordKey?.REPORT_ID);
  return Number.isSafeInteger(reportId) && reportId > 0 ? reportId : null;
}

/** @param {object|null} runtime workflowRuntime of Workflow Manager V2 */
export function createClaimWorkflow(runtime = null) {
  const form = { formCode: CLAIM_FORM_CODE };

  return {
    /** Whether claims can be submitted now: the form is registered, connected and switched on. */
    async isLive(r) {
      return runtime !== null && r.onConnection((c) => runtime.isLive(c, CLAIM_FORM_CODE));
    },

    /**
     * Starts the approval in the caller's transaction. Give the result to sendQueued() after the
     * commit. A refusal (no approver, no workflow…) is thrown with the engine's own message.
     */
    async submit(r, reportId, actorUserId) {
      const recordKey = recordKeyOf(reportId);
      const result = await r.onConnection(async (c) => {
        const latest = await runtime.latest(c, { ...form, recordKey });
        const eventCode = latest?.status === 'REJECTED' ? 'RESUBMIT' : 'SUBMIT';
        return runtime.submit(c, { ...form, eventCode, recordKey, actorUserId });
      });
      if (result.alreadySubmitted) {
        throw new EhError('INVALID_STATE', 'This report is already in approval.');
      }
      return result;
    },

    /** The e-mails of a submission; call it after the commit. Never fails the submission. */
    async sendQueued(submission) {
      await runtime.sendQueued(submission);
    },

    /** Every approval request of a claim, oldest first, with levels, tasks and actions. */
    async history(r, reportId) {
      if (runtime === null) return [];
      try {
        return await r.onConnection((c) =>
          runtime.timeline(c, { ...form, recordKey: recordKeyOf(reportId) }),
        );
      } catch (error) {
        // The form is not registered yet, so no claim was ever submitted through it.
        if (error?.code === 'RESOURCE_NOT_FOUND') return [];
        throw error;
      }
    },

    /** reportId → its latest request, for the claims that have one; one round trip. */
    async latestMany(r, reportIds) {
      if (runtime === null || reportIds.length === 0) return new Map();
      const found = await r.onConnection((c) =>
        runtime.latestMany(c, { ...form, recordKeys: reportIds.map(recordKeyOf) }),
      );
      return new Map([...found].map(([key, latest]) => [reportIdOf(JSON.parse(key)), latest]));
    },

    /** The claims waiting for this user's decision. */
    async openTasks(r, userId) {
      if (runtime === null) return [];
      const tasks = await r.onConnection((c) => runtime.openTasks(c, { ...form, userId }));
      return tasks.map((task) => ({ ...task, reportId: reportIdOf(task.recordKey) }));
    },

    /** Whether the user decides, or decided, on the claim. */
    async isParticipant(r, reportId, userId) {
      if (runtime === null) return false;
      return r.onConnection((c) =>
        runtime.isParticipant(c, { ...form, recordKey: recordKeyOf(reportId), userId }),
      );
    },
  };
}
