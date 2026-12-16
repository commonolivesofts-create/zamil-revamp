import Joi from 'joi';
import { createHubEntryLoader } from './hubContext.js';

const positiveId = Joi.number().integer().positive().required();

/** TrainingHub's compiled Workflow Manager V2 entry (traininghub/apps/api/src/domain/workflow-v2.ts). */
export const loadTrainingHub = createHubEntryLoader({
  hubDir: 'traininghub',
  entry: 'workflow-v2',
  source: 'apps/api/src/domain/workflow-v2.ts',
});

/**
 * TRAINING_REQUEST: TrainingHub creates the request and Workflow Manager V2 approves it
 * (docs/workflow-manager-v2/guides/22-TRAINING-REQUEST-WORKFLOW.md). The hub keeps its rules —
 * who may request for whom, seats, the session lock, notifications — in its own code.
 */
export function createTrainingRequestAdapter({ load = loadTrainingHub } = {}) {
  return Object.freeze({
    formCode: 'TRAINING_REQUEST',
    moduleCode: 'TRAINING_HUB',
    bodySchema: Joi.object({
      personId: positiveId,
      sessionId: positiveId,
      reason: Joi.string().trim().min(1).max(1000).required(),
    }),
    keyOf: (id) => ({ ID: id }),
    recordIdOf(recordKey) {
      const id = Number(recordKey?.ID);
      if (!Number.isSafeInteger(id) || id <= 0)
        throw new Error('Invalid Training Hub request key.');
      return id;
    },
    async submit(connection, { employeeNumber, body, startApproval, permissions }) {
      const hub = await load();
      return hub.submitV2TrainingRequest(
        connection,
        employeeNumber,
        body,
        startApproval,
        permissions,
      );
    },
    async canView(connection, { employeeNumber, recordId, permissions }) {
      const hub = await load();
      return hub.canViewV2TrainingRequest(connection, employeeNumber, recordId, permissions);
    },
    async applyStatus(connection, { employeeNumber, recordId, status, permissions }) {
      const hub = await load();
      await hub.applyV2TrainingOutcome(connection, employeeNumber, recordId, status, permissions);
    },
  });
}
