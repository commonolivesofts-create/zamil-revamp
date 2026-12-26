import { AppError } from '../../shared/errors/AppError.js';
import { formHandlerRegistry } from '../workflow-manager-v2/integration/formHandlers.js';
import { TECHNICAL_FORMS, fieldsOf } from './technical.forms.js';
import * as defaultRepository from './technical.repository.js';

/*
 * Technical forms ↔ Workflow Manager V2 (guide 08-FORM-INTEGRATION). V2 owns the
 * approval route; this module owns STATUS. V2 calls these handlers inside its own transaction.
 */
export const TECHNICAL_MODULE = 'TECHNICAL';
export const STATUS_BY_OUTCOME = Object.freeze({
  IN_PROCESS: 'INPROCESS',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  RETURNED: 'DRAFT',
  CANCELLED: 'DRAFT',
  WITHDRAWN: 'DRAFT',
});
export const recordKey = (id) => ({ HEADER_ID: String(id) });

/** The approval cycles of a record; none when the form is not set up in V2. */
export async function approvalCycles(runtime, connection, form, id) {
  if (!runtime) return [];
  try {
    return await runtime.timeline(connection, {
      formCode: form.formCode,
      recordKey: recordKey(id),
    });
  } catch (error) {
    if (error instanceof AppError && error.statusCode === 404) return [];
    throw error;
  }
}

/** Material lines the approver must still complete (actual KG and comments). */
export const consumptionComplete = (lines) => {
  const used = lines.filter((line) => line.item);
  return used.length > 0 && used.every((line) => line.actualKg !== '' && line.comments !== '');
};

export function createTechnicalWorkflowHandler(
  form,
  {
    repository = defaultRepository,
    runtime = null,
    holds = async () => false,
    finalCopyEmail = null,
  } = {},
) {
  const idOf = (key) => String(key?.HEADER_ID ?? '');
  const linesField = Object.values(fieldsOf(form)).find((field) => field.kind === 'lines');
  return {
    formCode: form.formCode,
    // Everyone with the form's VIEW permission sees every request; its approvers always do.
    async canView(connection, { userId, recordKey: key }) {
      const id = idOf(key);
      if (!id || !(await repository.findRecord(connection, form, id))) return false;
      const view = {
        moduleCode: TECHNICAL_MODULE,
        resourceCode: form.resource,
        actionCode: 'VIEW',
      };
      // On the engine's connection: a second pooled one could exhaust the pool.
      if (await holds(userId, view, { connection })) return true;
      const me = String(userId);
      return (await approvalCycles(runtime, connection, form, id)).some(
        (cycle) =>
          String(cycle.requesterUserId) === me ||
          (cycle.tasks ?? []).some((task) =>
            [task.holderUserId, task.originalUserId].some((user) => String(user) === me),
          ),
      );
    },
    async applyStatus(connection, { recordKey: key, status }) {
      const stored = STATUS_BY_OUTCOME[status];
      if (!stored) throw new Error(`${form.noun}s do not support the status ${status}.`);
      if (!(await repository.setStatus(connection, form, { id: idOf(key), status: stored })))
        throw new Error(`The ${form.noun.toLowerCase()} was not found.`);
    },
    // The CI3 rule: the operations leaders' mailbox gets a copy of the final approval.
    ...(form.finalCopy && finalCopyEmail && { approvedCopyTo: [finalCopyEmail] }),
    // The CI3 rule: Production approves only after the consumption report is complete.
    ...(form.consumptionLevel && {
      async beforeDecision(connection, { recordKey: key, stageNo, action }) {
        if (action !== 'APPROVE' || Number(stageNo) !== form.consumptionLevel) return;
        const lines = await repository.listLines(connection, linesField, idOf(key));
        if (!consumptionComplete(lines))
          throw new AppError(
            409,
            'CONSUMPTION_REQUIRED',
            'Enter the actual KG and comments of every material in the consumption report, then approve.',
          );
      },
    }),
  };
}

export function registerTechnicalWorkflows({ registry = formHandlerRegistry, ...deps } = {}) {
  for (const form of TECHNICAL_FORMS) {
    if (!registry.has(form.formCode)) registry.register(createTechnicalWorkflowHandler(form, deps));
  }
  return registry;
}
