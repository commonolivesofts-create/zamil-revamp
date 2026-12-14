import { formHandlerRegistry } from '../../../workflow-manager-v2/integration/formHandlers.js';
import * as defaultRepository from './requisition.repository.js';

/*
 * Personal Requisition ↔ Workflow Manager V2 (docs/workflow-manager-v2/guides/08-FORM-INTEGRATION.md).
 * V2 owns the approval route; this module owns REQUISITION_STATUS. The handler is registered once
 * at start-up and is called by V2 inside its own transaction.
 */
export const REQUISITION_FORM_CODE = 'REQUISITIONS';

/**
 * Workflow outcome → stored REQUISITION_STATUS. The legacy form has no "Returned" or "Cancelled"
 * value: both put the request back to Draft, so the requester can correct it and submit again
 * (a returned request then continues its approval cycle at the level that returned it).
 */
export const STATUS_BY_OUTCOME = Object.freeze({
  IN_PROCESS: 'Inprocess',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  RETURNED: 'Draft',
  CANCELLED: 'Draft',
  WITHDRAWN: 'Draft',
});

/**
 * Whether the user takes part in the requisition's approval: an approver who holds or held one
 * of its tasks (also through delegation), or its requester. Approvers must be able to open what
 * they decide on even when the legacy supervisor-name chain does not reach them.
 */
export async function isApprovalParticipant(runtime, connection, { userId, requisitionId }) {
  if (!runtime || userId === null || userId === undefined) return false;
  const cycles = await runtime.timeline(connection, {
    formCode: REQUISITION_FORM_CODE,
    recordKey: { REQUISITION_ID: String(requisitionId) },
  });
  const me = String(userId);
  return cycles.some(
    (cycle) =>
      String(cycle.requesterUserId) === me ||
      (cycle.tasks ?? []).some((task) =>
        [task.holderUserId, task.originalUserId].some((id) => String(id) === me),
      ),
  );
}

export function createRequisitionWorkflowHandler({
  repository = defaultRepository,
  runtime = null,
} = {}) {
  const idOf = (recordKey) => String(recordKey?.REQUISITION_ID ?? '');
  return {
    formCode: REQUISITION_FORM_CODE,
    // Same rule as opening the requisition page: HR, the creator's management chain, or a
    // participant in its approval.
    async canView(connection, { userId, recordKey }) {
      const header = await repository.findHeader(connection, idOf(recordKey));
      if (!header) return false;
      if (await repository.isHrUser(connection, userId)) return true;
      const inScope = await repository.createdByInScope(connection, {
        scopeUserId: userId,
        createdBy: header.createdBy,
      });
      return (
        inScope ||
        isApprovalParticipant(runtime, connection, { userId, requisitionId: idOf(recordKey) })
      );
    },
    async applyStatus(connection, { recordKey, status }) {
      const stored = STATUS_BY_OUTCOME[status];
      if (!stored) throw new Error(`Personal requisitions do not support the status ${status}.`);
      const updated = await repository.setRequisitionStatus(connection, {
        requisitionId: idOf(recordKey),
        status: stored,
      });
      if (!updated) throw new Error('The requisition was not found.');
    },
  };
}

/** Registers the handler once (start-up may compose the application more than once in tests). */
export function registerRequisitionWorkflow({
  registry = formHandlerRegistry,
  repository = defaultRepository,
  runtime = null,
} = {}) {
  if (!registry.has(REQUISITION_FORM_CODE)) {
    registry.register(createRequisitionWorkflowHandler({ repository, runtime }));
  }
  return registry;
}
