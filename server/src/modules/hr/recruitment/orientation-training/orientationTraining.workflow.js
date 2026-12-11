import { formHandlerRegistry } from '../../../workflow-manager-v2/integration/formHandlers.js';
import * as defaultNotificationStore from '../../../workflow-manager-v2/runtime/runtime.repository.js';
import { isUniqueViolation } from '../../../workflow-manager-v2/wf2.errors.js';
import { parsePermission } from '../../../access-control/authorization.service.js';
import { logger as defaultLogger } from '../../../../shared/logger/index.js';
import * as defaultRepository from './orientationTraining.repository.js';

/** In-app notification events of the activity sign-off (20261210_new_hire_journey/03). */
export const ACTIVITY_EVENTS = Object.freeze({
  ASSIGNED: 'ACTIVITY_ASSIGNED',
  DONE: 'ACTIVITIES_DONE',
});

/**
 * Writes one bell notification on the schedule's workflow request. A notification that cannot be
 * stored (duplicate, or the event not yet allowed by the table) never undoes the business change.
 */
export async function notifyOrientationUser(
  connection,
  {
    notificationStore = defaultNotificationStore,
    logger = defaultLogger,
    clock = () => new Date(),
  },
  { recipientUserId, instanceId, eventCode, dedupeKey },
) {
  if (!recipientUserId || !instanceId) return false;
  try {
    await notificationStore.insertNotification(connection, {
      recipientUserId,
      instanceId,
      eventCode,
      dedupeKey,
      createdAt: clock().toISOString(),
    });
    return true;
  } catch (error) {
    if (!isUniqueViolation(error)) {
      logger.error({ err: error, eventCode, instanceId }, 'Orientation notification not recorded');
    }
    return false;
  }
}

export const ORIENTATION_FORM_CODE = 'ORIENTATION_TRAININGS';

const ORIENTATION_VIEW = parsePermission('HR.ORIENTATION_TRAININGS', 'VIEW');

export const STATUS_BY_OUTCOME = Object.freeze({
  IN_PROCESS: 'INPROCESS',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  RETURNED: 'Draft',
  CANCELLED: 'Draft',
  WITHDRAWN: 'Draft',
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
  notificationStore = defaultNotificationStore,
  logger = defaultLogger,
  clock = () => new Date(),
} = {}) {
  const headerIdOf = (recordKey) => String(recordKey?.HEADER_ID ?? '');
  const notifyDeps = { notificationStore, logger, clock };

  /**
   * Final approval opens each assigned activity for its department head and tells each head once.
   * Runs in the approval's transaction, so the activities open only if the approval commits.
   */
  async function startActivitySignOff(connection, headerId, instanceId) {
    await repository.startActivities(connection, headerId);
    if (!instanceId) return;
    const heads = await repository.findHeadUsers(connection, headerId);
    for (const head of heads) {
      await notifyOrientationUser(connection, notifyDeps, {
        recipientUserId: head.userId,
        instanceId,
        eventCode: ACTIVITY_EVENTS.ASSIGNED,
        dedupeKey: `orient:${headerId}:assigned:${head.empNo}`,
      });
    }
  }

  return {
    formCode: ORIENTATION_FORM_CODE,

    async canView(connection, { userId, recordKey }) {
      const headerId = headerIdOf(recordKey);
      if (!headerId) return false;
      const table = repository.TABLES.N;
      const header = await repository.findHeader(connection, table, headerId);
      if (!header) return false;
      // On the engine's connection: a second pooled connection taken while this one is held lets
      // concurrent request pages exhaust the pool (see authorizationService.holds).
      if (!(await holds(userId, ORIENTATION_VIEW, { connection }))) return false;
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
        (await holds(userId, ORIENTATION_VIEW, { connection }))
      ) {
        return true;
      }

      return isOrientationApprovalParticipant(runtime, connection, { userId, headerId });
    },

    async applyStatus(connection, { recordKey, status, instanceId }) {
      const stored = STATUS_BY_OUTCOME[status];
      if (!stored) throw new Error(`Orientation Training does not support the status ${status}.`);
      const headerId = headerIdOf(recordKey);
      const updated = await repository.setWorkflowStatus(
        connection,
        repository.TABLES.N,
        headerId,
        stored,
      );
      if (!updated) throw new Error('The Production orientation training was not found.');
      if (status === 'APPROVED') await startActivitySignOff(connection, headerId, instanceId);
    },
  };
}

export function registerOrientationTrainingWorkflow({
  registry = formHandlerRegistry,
  repository = defaultRepository,
  runtime = null,
  holds,
  notificationStore,
} = {}) {
  if (!registry.has(ORIENTATION_FORM_CODE)) {
    registry.register(
      createOrientationTrainingWorkflowHandler({
        repository,
        runtime,
        holds,
        ...(notificationStore ? { notificationStore } : {}),
      }),
    );
  }
  return registry;
}
