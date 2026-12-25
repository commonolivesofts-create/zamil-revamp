import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../database/oracle.js';
import { logger as defaultLogger } from '../../../shared/logger/index.js';
import { createUnconfiguredDelivery } from '../../notifications/delivery.js';
import { createResolverEngine } from '../resolvers/resolverEngine.js';
import * as defaultTemplates from '../templates/templates.repository.js';
import { conflict, notFound, stale, withBusyMapping } from '../wf2.errors.js';
import * as defaultWorkflows from '../workflows/workflows.repository.js';
import {
  createMailer,
  MAX_EMAIL_ATTEMPTS,
  PERMANENT_FAILURES,
  RETRY_AFTER_MINUTES,
  requesterPeople,
} from './mail.js';
import * as defaultRepository from './runtime.repository.js';

/*
 * Recovery and timing (E5), for administrators (RECOVERY:MANAGE):
 *   - e-mails: list, retry one failed e-mail, cancel one, send everything still waiting (and the
 *     failed ones whose automatic retry is due);
 *   - reminders and escalation: runSla() finds open tasks whose reminder or escalation moment has
 *     passed, records it, queues the REMINDER / ESCALATED e-mails and sends them. Escalation only
 *     informs (the escalation recipient and the holder); it never approves or moves the task.
 *     Nothing is sent for a task while a request for information is open (it waits). Each task
 *     is handled in its own short transaction under the request lock, so two runs at the same
 *     time cannot remind twice (ROW_VERSION, and a dedupe key per reminder moment);
 *   - runtime problems: resolve or dismiss with a note.
 * runSla() is exposed as an administrator action and as scripts/wf2-sla-sweep.js for scheduling.
 */
const HOUR = 3600000;

// An e-mail attempt still SENDING this long after it started is treated as cut off and queued again.
export const OUTBOX_STALE_SENDING_MS = 10 * 60 * 1000;

const notRetryable = (status) =>
  status === 'SENDING'
    ? 'This e-mail is being sent right now.'
    : `This e-mail is already ${status.toLowerCase()}.`;

/** An outbox row without its message bodies. */
const brief = (row) => {
  const copy = { ...row };
  delete copy.text;
  delete copy.html;
  return copy;
};

export function createRecoveryService({
  repository = defaultRepository,
  workflows = defaultWorkflows,
  templates = defaultTemplates,
  resolver = createResolverEngine(),
  delivery = createUnconfiguredDelivery(),
  linkBase = null,
  // Published template versions read once per process (publishedCache.js); null reads each time.
  publishedCache = null,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  logger = defaultLogger,
  clock = () => new Date(),
} = {}) {
  const read = (work) => withConnection(POOLS.LOW, work);
  const write = (work) => withBusyMapping(() => withTransaction(POOLS.LOW, work));
  const mailer = createMailer({
    repository,
    templates,
    resolver,
    delivery,
    linkBase,
    withTransaction,
    logger,
    clock,
    publishedCache,
  });

  async function sendPending({ limit = 200 } = {}) {
    // An attempt still SENDING long after it started was cut off (the process stopped mid-send):
    // put it back in the queue first. It may then be delivered twice; losing it would be worse.
    const olderThan = new Date(clock().getTime() - OUTBOX_STALE_SENDING_MS).toISOString();
    const requeued = await write((c) => repository.requeueStaleOutbox(c, { olderThan }));
    if (requeued)
      logger.warn({ requeued }, 'Workflow V2 e-mails cut off while sending were queued again');
    const ids = await read(async (c) => {
      const pending = await repository.pendingOutboxIds(c, { limit });
      // Failed e-mails come back on their own, with a growing wait, up to MAX_EMAIL_ATTEMPTS.
      const retry =
        pending.length < limit && typeof repository.retryableOutboxIds === 'function'
          ? await repository.retryableOutboxIds(c, {
              at: clock().toISOString(),
              limit: limit - pending.length,
              maxAttempts: MAX_EMAIL_ATTEMPTS,
              retryAfterMinutes: RETRY_AFTER_MINUTES,
              permanent: PERMANENT_FAILURES,
            })
          : [];
      return [...pending, ...retry];
    });
    return mailer.dispatch(ids);
  }

  /** One due task: reminder and/or escalation. Returns what happened and the queued e-mails. */
  async function handleDueTask(taskId, at) {
    return write(async (c) => {
      const peek = await repository.findTask(c, taskId);
      if (!peek || peek.status !== 'OPEN') return null;
      const instance = await repository.findRequest(c, peek.instanceId, { forUpdate: true });
      const task = await repository.findTask(c, taskId);
      if (task.status !== 'OPEN' || instance.status !== 'IN_PROCESS') return null;
      if ((await repository.countOpenRfis(c, instance.instanceId)) > 0) return { waiting: true };
      const version = await workflows.findVersion(c, instance.workflowVersionId);
      const stage = (await repository.listStages(c, instance.instanceId)).find(
        (s) => s.stageId === task.stageId,
      );
      const levels = version.config.routes.find((r) => r.id === instance.routeId)?.levels ?? [];
      const design = levels.find((l) => l.id === stage.levelId) ?? levels[stage.stageNo - 1] ?? {};
      const sla = design.sla ?? {};
      const now = at.getTime();
      const remind = task.nextReminderAt && Date.parse(task.nextReminderAt) <= now;
      const escalate = task.escalateAt && !task.escalatedAt && Date.parse(task.escalateAt) <= now;
      if (!remind && !escalate) return null;
      const stamp = at.toISOString();
      const nextReminderAt = remind
        ? sla.reminderEveryHours
          ? new Date(now + sla.reminderEveryHours * HOUR).toISOString()
          : null
        : task.nextReminderAt;
      if (
        !(await repository.updateTaskTiming(c, taskId, {
          nextReminderAt,
          escalatedAt: escalate ? stamp : null,
          rowVersion: task.rowVersion,
        }))
      ) {
        return null; // handled by a concurrent run
      }
      const holder = [{ userId: task.holderUserId }];
      const values = {
        levelName: stage.levelName,
        assignee: task.holderName ?? '',
        dueAt: task.dueAt,
      };
      const queued = [];
      const history = (entry) =>
        repository.insertAction(c, {
          instanceId: instance.instanceId,
          stageId: stage.stageId,
          taskId,
          at: stamp,
          ...entry,
        });
      if (remind) {
        await history({ actionCode: 'TASK_REMINDED', toUserId: task.holderUserId });
        queued.push(
          ...(await mailer.enqueue(c, {
            instance,
            event: 'REMINDER',
            key: `task:${taskId}:reminder:${task.nextReminderAt}`,
            people: { TASK_ASSIGNEES: holder, REQUESTER: requesterPeople(instance) },
            values,
          })),
        );
      }
      if (escalate) {
        const targets = sla.escalateTo
          ? (
              await resolver.resolvePeople(c, [sla.escalateTo], {
                values: instance.snapshot?.values ?? {},
                fields: version.config.fields,
                scopeValue: instance.snapshot?.scopeValue ?? null,
              })
            ).people
          : [];
        await history({
          actionCode: 'TASK_ESCALATED',
          toUserId: targets[0]?.userId ?? null,
          detail: { to: targets.map((p) => p.fullName ?? p.employeeNumber) },
        });
        queued.push(
          ...(await mailer.enqueue(c, {
            instance,
            event: 'ESCALATED',
            key: `task:${taskId}:escalated`,
            people: {
              ESCALATION_TARGET: targets,
              TASK_ASSIGNEES: holder,
              REQUESTER: requesterPeople(instance),
            },
            values,
          })),
        );
      }
      return { reminded: Boolean(remind), escalated: Boolean(escalate), queued };
    });
  }

  /** Reminders and escalations now (administrator action, or the scheduled script). */
  async function runSla({ limit = 500, maxTasks = 10000 } = {}) {
    const at = clock();
    const summary = {
      checked: 0,
      reminders: 0,
      escalations: 0,
      waitingForInformation: 0,
      problems: 0,
    };
    const queued = [];
    // Every page of due tasks, in task order: a task that stays due (waiting for information,
    // or failing) no longer hides the tasks after it from every later run.
    let afterTaskId = null;
    while (summary.checked < maxTasks) {
      const due = await read((c) =>
        repository.dueTasks(c, {
          at: at.toISOString(),
          limit: Math.min(limit, maxTasks - summary.checked),
          afterTaskId,
        }),
      );
      for (const { taskId } of due) {
        summary.checked += 1;
        try {
          const done = await handleDueTask(taskId, at);
          if (!done) continue;
          if (done.waiting) summary.waitingForInformation += 1;
          if (done.reminded) summary.reminders += 1;
          if (done.escalated) summary.escalations += 1;
          queued.push(...(done.queued ?? []));
        } catch (error) {
          summary.problems += 1;
          logger.error({ err: error, taskId }, 'Workflow V2 reminder/escalation not processed');
        }
      }
      if (due.length < limit) break;
      afterTaskId = due.at(-1).taskId;
    }
    const sent = await mailer.dispatch(queued);
    const waiting = await sendPending();
    logger.info({ event: 'WF2_SLA_RUN', ...summary }, 'Workflow V2 reminders and escalations');
    return {
      ...summary,
      emailsSent: sent.sent + waiting.sent,
      emailsFailed: sent.failed + waiting.failed,
    };
  }

  return {
    runSla,
    sendPending,
    listOutbox: ({ status, page, pageSize }) =>
      read((c) =>
        repository.listOutbox(c, { status, limit: pageSize, offset: (page - 1) * pageSize }),
      ),
    /** Number of e-mails per status. */
    outboxSummary: () => read((c) => repository.outboxCounts(c)),
    /** Sends one e-mail again (FAILED or still PENDING); returns the row afterwards. */
    async retryEmail(outboxId) {
      const row = await read((c) => repository.findOutbox(c, outboxId));
      if (!row) throw notFound('E-mail');
      if (!['PENDING', 'FAILED'].includes(row.status)) {
        throw conflict('EMAIL_NOT_RETRYABLE', notRetryable(row.status));
      }
      await mailer.dispatch([outboxId]);
      return brief(await read((c) => repository.findOutbox(c, outboxId)));
    },
    async cancelEmail(outboxId, { rowVersion }) {
      await write(async (c) => {
        const row = await repository.findOutbox(c, outboxId);
        if (!row) throw notFound('E-mail');
        if (!(await repository.cancelOutbox(c, outboxId, { rowVersion }))) {
          if (!['PENDING', 'FAILED'].includes(row.status)) {
            throw conflict('EMAIL_NOT_RETRYABLE', notRetryable(row.status));
          }
          throw stale('e-mail');
        }
      });
      return brief(await read((c) => repository.findOutbox(c, outboxId)));
    },
    /** Resolve or dismiss a runtime problem, with a note. */
    async closeException(actor, exceptionId, { status, note, rowVersion }) {
      await write(async (c) => {
        if (
          !(await repository.closeException(c, exceptionId, {
            status,
            note,
            actorUserId: actor.userId,
            rowVersion,
          }))
        ) {
          throw conflict(
            'PROBLEM_CHANGED',
            'This problem was already closed or changed. Reload the list.',
          );
        }
      });
      return { exceptionId, status };
    },
  };
}
