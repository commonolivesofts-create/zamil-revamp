import { formHandlerRegistry } from '../../../workflow-manager-v2/integration/formHandlers.js';
import { parsePermission } from '../../../access-control/authorization.service.js';
import * as defaultRepository from './probationEvaluation.repository.js';

// Matches the registered Workflow V2 form code (xx_zrv_wf2_forms) and the
// HR.PROBATION_EVALUATIONS permission. The plural form is also what every other
// HR form uses (INTERVIEW_ASSESSMENTS, ORIENTATION_TRAININGS, ...).
export const PROBATION_FORM_CODE = 'PROBATION_EVALUATIONS';

const PROBATION_VIEW = parsePermission('HR.PROBATION_EVALUATIONS', 'VIEW');

export async function isProbationApprovalParticipant(runtime, connection, { userId, headerId }) {
  if (!runtime || userId === null || userId === undefined) return false;
  const cycles = await runtime.timeline(connection, {
    formCode: PROBATION_FORM_CODE,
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

export function createProbationEvaluationWorkflowHandler({
  repository = defaultRepository,
  runtime = null,
  holds = async () => false,
} = {}) {
  const headerIdOf = (recordKey) => String(recordKey?.HEADER_ID ?? '');

  return {
    formCode: PROBATION_FORM_CODE,

    async canView(connection, { userId, recordKey }) {
      const headerId = headerIdOf(recordKey);
      // On the engine's connection (see authorizationService.holds: never a second one).
      if (!headerId || !(await holds(userId, PROBATION_VIEW, { connection }))) return false;
      const facts = await repository.findAccessFacts(connection, headerId);
      if (!facts) return false;

      const employeeNumber = await repository.findEmployeeNumberForUser(connection, userId);
      if (
        [userId, employeeNumber].some((value) => value && String(value) === String(facts.createdBy))
      ) {
        return true;
      }
      if (employeeNumber && (await repository.isHrUser(connection, employeeNumber))) return true;
      if (
        employeeNumber &&
        facts.employeeNumber &&
        (await repository.isSameDepartment(connection, {
          actorEmployeeNumber: employeeNumber,
          subjectEmployeeNumber: facts.employeeNumber,
        }))
      ) {
        return true;
      }
      return isProbationApprovalParticipant(runtime, connection, { userId, headerId });
    },

    async applyStatus(connection, { recordKey, status }) {
      const stored = {
        IN_PROCESS: 'INPROCESS',
        APPROVED: 'APPROVED',
        REJECTED: 'REJECTED',
        RETURNED: 'DRAFT',
        CANCELLED: 'DRAFT',
        WITHDRAWN: 'DRAFT',
      }[status];
      if (!stored) throw new Error(`Probation Evaluation does not support the status ${status}.`);
      const updated = await repository.setWorkflowStatus(connection, headerIdOf(recordKey), stored);
      if (!updated) throw new Error('The probation evaluation was not found.');
    },
  };
}

export function registerProbationEvaluationWorkflow({
  registry = formHandlerRegistry,
  repository = defaultRepository,
  runtime = null,
  holds,
} = {}) {
  if (!registry.has(PROBATION_FORM_CODE)) {
    registry.register(createProbationEvaluationWorkflowHandler({ repository, runtime, holds }));
  }
  return registry;
}
