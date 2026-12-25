import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../database/oracle.js';
import { AppError } from '../../../shared/errors/AppError.js';
import { logger as defaultLogger } from '../../../shared/logger/index.js';
import { isUniqueViolation } from '../wf2.errors.js';
import * as defaultRepository from './runtime.repository.js';

const INFORMATION_EVENTS = new Set(['INFO_REQUESTED', 'INFO_ANSWERED']);
const OUTCOME_EVENTS = new Set(['APPROVED', 'REJECTED', 'RETURNED']);

export function createNotificationsService({
  repository = defaultRepository,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  logger = defaultLogger,
  clock = () => new Date(),
} = {}) {
  function isMissingNotificationTable(error) {
    let current = error;
    for (let depth = 0; current && depth < 5; depth += 1) {
      if (current.code === 'ORA-00942' || current.errorNum === 942) return true;
      current = current.cause;
    }
    return false;
  }

  function reportStorageError(error, operation) {
    if (!isMissingNotificationTable(error)) return error;
    logger.error({ err: error, operation }, 'Workflow V2 notification table is not installed');
    return new AppError(
      503,
      'WF2_NOTIFICATION_SCHEMA_MISSING',
      'Workflow notifications are not configured on this server. Contact your administrator.',
      undefined,
      { cause: error },
    );
  }

  async function enqueue(c, notification) {
    try {
      return await repository.insertNotification(c, {
        ...notification,
        createdAt: clock().toISOString(),
      });
    } catch (error) {
      if (isUniqueViolation(error)) return null;
      const storageError = reportStorageError(error, 'enqueue');
      if (storageError !== error) throw storageError;
      logger.error(
        { err: error, eventCode: notification.eventCode, instanceId: notification.instanceId },
        'Workflow V2 notification not recorded',
      );
      throw error;
    }
  }

  async function taskAssigned(c, { instance, stageId, taskId, recipientUserId }) {
    if (!recipientUserId) return null;
    return enqueue(c, {
      instanceId: instance.instanceId,
      stageId,
      taskId: taskId ?? null,
      recipientUserId,
      eventCode: 'TASK_ASSIGNED',
      dedupeKey: `task:${taskId}:assigned`,
    });
  }

  async function levelStarted(c, { instance, stage, tasks }) {
    const queued = await Promise.all(
      tasks.map((task) =>
        taskAssigned(c, {
          instance,
          stageId: stage.stageId,
          taskId: task.taskId,
          recipientUserId: task.holderUserId,
        }),
      ),
    );
    return queued.filter(Boolean);
  }

  async function outcome(c, { instance, stageId = null, eventCode }) {
    if (!OUTCOME_EVENTS.has(eventCode)) {
      throw new AppError(500, 'INTERNAL_ERROR', 'Unsupported workflow notification event.');
    }
    const recipientUserId = instance.requesterUserId ?? instance.submittedBy;
    if (!recipientUserId) return null;
    return enqueue(c, {
      instanceId: instance.instanceId,
      stageId,
      recipientUserId,
      eventCode,
      dedupeKey: `request:${instance.instanceId}:${eventCode}:${recipientUserId}`,
    });
  }

  /**
   * A question for the recipient, or its answer. The database may not know these two events yet
   * (database-changes/20261225_wf2_information_events): the question itself must still be saved.
   */
  async function information(c, { instance, stageId = null, rfiId, recipientUserId, eventCode }) {
    if (!INFORMATION_EVENTS.has(eventCode)) {
      throw new AppError(500, 'INTERNAL_ERROR', 'Unsupported workflow notification event.');
    }
    if (!recipientUserId) return null;
    try {
      return await enqueue(c, {
        instanceId: instance.instanceId,
        stageId,
        recipientUserId,
        eventCode,
        dedupeKey: `rfi:${rfiId}:${eventCode}`,
      });
    } catch (error) {
      if (error?.errorNum === 2290 || error?.code === 'ORA-02290') return null;
      throw error;
    }
  }

  async function cancelled(c, { instance, stageId = null, tasks, actorUserId }) {
    const recipients = new Set([
      instance.requesterUserId ?? instance.submittedBy,
      actorUserId,
      ...tasks.filter((task) => task.status === 'OPEN').map((task) => task.holderUserId),
    ]);
    const queued = [];
    for (const recipientUserId of recipients) {
      if (!recipientUserId) continue;
      queued.push(
        await enqueue(c, {
          instanceId: instance.instanceId,
          stageId,
          recipientUserId,
          eventCode: 'CANCELLED',
          dedupeKey: `request:${instance.instanceId}:CANCELLED:${recipientUserId}`,
        }),
      );
    }
    return queued.filter(Boolean);
  }

  async function list(userId, { limit, offset, readStatus = 'ALL', category }) {
    try {
      return await withConnection(POOLS.LOW, (c) =>
        repository.listNotificationsFor(c, userId, { limit, offset, readStatus, category }),
      );
    } catch (error) {
      throw reportStorageError(error, 'list');
    }
  }

  async function unreadCount(userId) {
    try {
      return await withConnection(POOLS.LOW, (c) => repository.unreadNotificationsCount(c, userId));
    } catch (error) {
      throw reportStorageError(error, 'unread-count');
    }
  }

  async function markRead(userId, notificationId) {
    const readAt = clock().toISOString();
    let updated;
    try {
      updated = await withTransaction(POOLS.LOW, (c) =>
        repository.markNotificationRead(c, notificationId, { userId, readAt }),
      );
    } catch (error) {
      throw reportStorageError(error, 'mark-read');
    }
    if (!updated) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Notification not found.');
    return { notificationId, readAt };
  }

  async function markAllRead(userId) {
    const readAt = clock().toISOString();
    try {
      const updatedCount = await withTransaction(POOLS.LOW, (c) =>
        repository.markAllNotificationsRead(c, userId, readAt),
      );
      return { updatedCount };
    } catch (error) {
      throw reportStorageError(error, 'mark-all-read');
    }
  }

  return {
    levelStarted,
    information,
    taskAssigned,
    outcome,
    cancelled,
    list,
    unreadCount,
    markRead,
    markAllRead,
  };
}
