import { formHandlerRegistry } from '../../../workflow-manager-v2/integration/formHandlers.js';
import { parsePermission } from '../../../access-control/authorization.service.js';
import * as defaultRepository from './orientationTraining.repository.js';

export const ORIENTATION_FORM_CODE = 'ORIENTATION_TRAININGS';

const ORIENTATION_VIEW = parsePermission('HR.ORIENTATION_TRAININGS', 'VIEW');

export const STATUS_BY_OUTCOME = Object.freeze({
  IN_PROCESS: 'INPROCESS',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  RETURNED: 'Draft',
  CANCELLED: 'Draft',
});

export async function isOrientationApprovalParticipant(runtime, connection, { userId, headerId }) {
  if (!runtime || userId === null || userId === undefined) return false;
  const cycles = await runtime.timeline(connection, {
    formCode: ORIENTATION_FORM_CODE,
    recordKey: { HEADER_ID: String(headerId) },
  });
  const actor = String(userId);
  return cycles.some(
    (cycle) =>
      String(cycle.requesterUserId) === actor ||
      (cycle.tasks ?? []).some((task) =>
        [task.holderUserId, task.originalUserId].some((id) => String(id) === actor),
      ),
  );
}

export function createOrientationTrainingWorkflowHandler({
  repository = defaultRepository,
  runtime = null,
  holds = async () => false,
} = {}) {
  const headerIdOf = (recordKey) => String(recordKey?.HEADER_ID ?? '');

  return {
    formCode: ORIENTATION_FORM_CODE,

    async canView(connection, { userId, recordKey }) {
      const headerId = headerIdOf(recordKey);
      if (!headerId) return false;
      const table = repository.TABLES.N;
      const header = await repository.findHeader(connection, table, headerId);
      if (!header) return false;
      if (!(await holds(userId, ORIENTATION_VIEW))) return false;
      if (await repository.isHrUser(connection, userId)) return true;

      const employeeNumber = await repository.findEmployeeNumberForUser(connection, userId);
      if (
        [userId, employeeNumber].some(
          (value) => value && String(value) === String(header.createdBy),
        )
      ) {
        return true;
      }

      if (
        employeeNumber &&
        header.empNo &&
        (await repository.isSameDepartment(connection, {
          actorEmployeeNumber: employeeNumber,
          subjectEmployeeNumber: header.empNo,
        })) &&
        (await holds(userId, ORIENTATION_VIEW))
      ) {
        return true;
      }

      return isOrientationApprovalParticipant(runtime, connection, { userId, headerId });
    },

    async applyStatus(connection, { recordKey, status }) {
      const stored = STATUS_BY_OUTCOME[status];
      if (!stored) throw new Error(`Orientation Training does not support the status ${status}.`);
      const updated = await repository.setWorkflowStatus(
        connection,
        repository.TABLES.N,
        headerIdOf(recordKey),
        stored,
      );
      if (!updated) throw new Error('The Production orientation training was not found.');
    },
  };
}

export function registerOrientationTrainingWorkflow({
  registry = formHandlerRegistry,
  repository = defaultRepository,
  runtime = null,
  holds,
} = {}) {
  if (!registry.has(ORIENTATION_FORM_CODE)) {
    registry.register(createOrientationTrainingWorkflowHandler({ repository, runtime, holds }));
  }
  return registry;
}
