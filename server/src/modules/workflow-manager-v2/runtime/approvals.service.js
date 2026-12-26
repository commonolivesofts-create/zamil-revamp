import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../database/oracle.js';
import { batchWrites } from '../../../database/writeBatch.js';
import { AppError } from '../../../shared/errors/AppError.js';
import { logger as defaultLogger } from '../../../shared/logger/index.js';
import { formHandlerRegistry, levelStarted, resolveHandler } from '../integration/formHandlers.js';
import { createGenericHandlers } from '../integration/genericHandler.js';
import { conflict, isUniqueViolation, notFound, stale, withBusyMapping } from '../wf2.errors.js';
import * as defaultWorkflows from '../workflows/workflows.repository.js';
import {
  DECISIONS,
  OUTCOME_OF,
  TRANSFERS,
  TRANSFER_OUTCOME,
  rfiAnswerRefusal,
  rfiCancelRefusal,
  rfiRefusal,
  transferRefusal,
  activation,
  decisionRefusal,
  isExcludedRequester,
  nextStage,
  recordLink,
  stageOutcome,
} from './decisionModel.js';
import * as defaultRepository from './runtime.repository.js';
import * as defaultDelegations from '../delegations/delegations.repository.js';
import { assignTasks, liveRules } from './assignment.js';
import { createHistoryWriter } from './historyWriter.js';
import { createPublishedCache, publishedVersion } from './publishedCache.js';
import { createMailer, notifyFinished, notifyLevelStarted, requesterPeople } from './mail.js';
import { createNotificationsService } from './notifications.service.js';
import { createUnconfiguredDelivery } from '../../notifications/delivery.js';
import * as defaultTemplates from '../templates/templates.repository.js';
import { createResolverEngine } from '../resolvers/resolverEngine.js';

/*
 * Approvals portal (E2): the worklist, request details and decisions.
 *   - Lists show only the signed-in user's own items; a request's details are shown to its
 *     participants (requester, submitter, approvers, FYI) and to holders of MONITOR:VIEW.
 *   - A decision locks the request row first, so decisions on one request run one at a time
 *     (parallel approvers on the same level cannot both "complete" it). Only the current holder of
 *     an OPEN task may act, with an action both the task and its level allow, a comment where the
 *     level requires one, never while a request for information is open, and only on the task
 *     version they saw (ROW_VERSION).
 *   - Level outcome: ANY / ALL / QUORUM with the level's rejection policy. An approved level
 *     activates the next level from the hierarchy resolved at submission (people do not change
 *     mid-request); the last approval approves the request. A rejection rejects it; Return sends
 *     it back for correction (continuation in E6). Final statuses go to the form's own handler in
 *     the same transaction — if the form cannot apply it, nothing is saved.
 */
export function createApprovalsService({
  repository = defaultRepository,
  workflows = defaultWorkflows,
  templates = defaultTemplates,
  resolver = createResolverEngine(),
  delivery = createUnconfiguredDelivery(),
  linkBase = null,
  // Published template versions and workflow designs read once per process (publishedCache.js).
  publishedCache = createPublishedCache(),
  delegations = defaultDelegations,
  handlers = formHandlerRegistry,
  // Forms without their own handler run on the generic connection (their mapped status column).
  genericHandlers = createGenericHandlers({ runtime: repository }),
  canMonitor = async () => false,
  // Administrators (RECOVERY:MANAGE) may reassign any open task, e.g. when an approver left.
  canRecover = async () => false,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  recordException = null,
  logger = defaultLogger,
  clock = () => new Date(),
  // E-mails go out after the response (the application); tests wait for them.
  emailsInBackground = false,
} = {}) {
  const read = (work) => withConnection(POOLS.LOW, work);
  const mailer = createMailer({
    repository,
    templates,
    resolver,
    delivery,
    linkBase,
    withTransaction,
    logger,
    clock,
    background: emailsInBackground,
    publishedCache,
  });
  const notifications = createNotificationsService({ repository, withConnection, logger, clock });
  const nameOf = async (c, userId) => (await delegations.findAccount(c, userId))?.fullName ?? '';
  // Writes issued together go to the database in one round trip (writeBatch.js).
  const write = (work) =>
    withBusyMapping(() => withTransaction(POOLS.LOW, (c) => work(batchWrites(c))));
  const record =
    recordException ??
    (async (exception) => {
      try {
        await withTransaction(POOLS.LOW, (c) => repository.insertException(c, exception));
      } catch (error) {
        logger.error(
          { err: error, code: exception.errorCode },
          'Workflow V2 exception not recorded',
        );
      }
    });

  // The design (routes and levels) of a published workflow version never changes, so it is read
  // from the database once (every decision and request page needs it; the cloud database is far
  // from the server). Only its e-mail choices may be updated later, and they are not read here.
  const designOfVersion = async (c, versionId) =>
    (
      await publishedVersion(publishedCache, `workflow:${versionId}`, () =>
        workflows.findVersion(c, versionId),
      )
    )?.config ?? null;
  const levelDesigns = async (c, instance) => {
    const config = await designOfVersion(c, instance.workflowVersionId);
    const route = config?.routes.find((r) => r.id === instance.routeId);
    if (!route)
      throw new AppError(500, 'INTERNAL_ERROR', 'The workflow of this request is missing.');
    return { config, levels: route.levels };
  };
  const designOf = (levels, stage) =>
    levels.find((l) => l.id === stage.levelId) ?? levels[stage.stageNo - 1];

  /** The form handler's own access rule for the record (no handler or an error: no link). */
  async function formAllows(c, instance, actor) {
    const handler = resolveHandler(handlers, genericHandlers, instance.formCode);
    if (!handler) return false;
    try {
      return (
        (await handler.canView(c, {
          userId: actor.userId,
          employeeNumber: actor.employeeNumber ?? null,
          recordKey: instance.recordKey,
        })) === true
      );
    } catch (error) {
      logger.warn(
        { err: error, formCode: instance.formCode },
        'Workflow V2 form access check failed',
      );
      return false;
    }
  }

  /** Where the form wants this step decided, or null for the request page (also after an error). */
  async function decisionPageOf(c, instance, actor) {
    const handler = resolveHandler(handlers, genericHandlers, instance.formCode);
    if (!handler?.decisionPage) return null;
    try {
      const path = await handler.decisionPage(c, {
        userId: actor.userId,
        employeeNumber: actor.employeeNumber ?? null,
        recordKey: instance.recordKey,
      });
      return typeof path === 'string' && /^\/(?![/\\])/.test(path) ? path : null;
    } catch (error) {
      logger.warn(
        { err: error, formCode: instance.formCode },
        'Workflow V2 decision page not resolved',
      );
      return null;
    }
  }

  /**
   * The viewer's monitoring and recovery rights. canMonitor/canRecover each take their own pooled
   * connection, so they are resolved BEFORE the caller takes one: acquiring a second connection
   * while holding the first lets concurrent request pages exhaust the pool and wait on each other
   * until the queue times out. The two run in parallel (neither waits while holding the other).
   */
  async function rightsOf(actor) {
    const [monitor, recover] = await Promise.all([canMonitor(actor), canRecover(actor)]);
    return { monitor: monitor === true, recover: recover === true };
  }

  /** Refuses someone who is neither part of the request nor an administrator. */
  async function requireVisible(c, actor, instanceId, rights) {
    if (
      !(await repository.isParticipant(c, instanceId, actor.userId)) &&
      !((rights.monitor || rights.recover) && (await repository.findRequest(c, instanceId)))
    ) {
      throw notFound('Request'); // no existence oracle for other people's requests
    }
  }

  /**
   * The request page for `actor`. Its parts are read side by side, each on its own connection for
   * one or two round trips (a connection runs one statement at a time). None of them waits for
   * another while it holds a connection, so concurrent pages cannot block each other. Nothing is
   * returned before the viewer's right to see the request is known.
   */
  async function viewDetail(actor, instanceId) {
    const [rights, page, isParticipant, { stages, tasks }, actions, [rfis, unreadFyiIds]] =
      await Promise.all([
        rightsOf(actor),
        read(async (c) => {
          const instance = await repository.findRequest(c, instanceId);
          if (!instance) return null;
          // A broken workflow is reported below, only to those who may see the request.
          const design = await levelDesigns(c, instance).catch((error) => ({ error }));
          const formAllowed = await formAllows(c, instance, actor);
          const running = formAllowed && instance.status === 'IN_PROCESS';
          return {
            instance,
            design,
            formAllowed,
            decideOn: running ? await decisionPageOf(c, instance, actor) : null,
          };
        }),
        read((c) => repository.isParticipant(c, instanceId, actor.userId)),
        read((c) => repository.findProgress(c, instanceId)),
        read((c) => repository.listActions(c, instanceId)),
        read(async (c) => [
          await repository.listRfis(c, instanceId),
          await repository.unreadFyisOf(c, instanceId, actor.userId),
        ]),
      ]);
    // No existence oracle for other people's requests: both cases are "not found".
    if (!page || (!isParticipant && !rights.monitor && !rights.recover)) throw notFound('Request');
    if (page.design.error) throw page.design.error;
    const {
      instance,
      design: { config, levels },
      formAllowed,
      decideOn,
    } = page;
    const openRfi = rfis.find((r) => r.status === 'OPEN') ?? null;
    const admin = rights.recover;
    const mine = tasks.find((t) => t.status === 'OPEN' && t.holderUserId === actor.userId) ?? null;
    let myTask = null;
    if (mine) {
      const stage = stages.find((s) => s.stageId === mine.stageId);
      const design = designOf(levels, stage);
      const decisions = isExcludedRequester(design, instance, actor)
        ? []
        : DECISIONS.filter((a) => mine.allowedActions.includes(a) && design.actions.includes(a));
      const transfers = TRANSFERS.filter(
        (a) => mine.allowedActions.includes(a) && design.actions.includes(a),
      );
      myTask = {
        taskId: mine.taskId,
        rowVersion: mine.rowVersion,
        levelName: stage.levelName,
        decisions,
        transfers,
        commentRequired: (design.commentRequired ?? []).filter(
          (a) => decisions.includes(a) || transfers.includes(a),
        ),
        onBehalfOfUserId: mine.onBehalfOfUserId,
        decideOn,
        waitingForInformation: Boolean(openRfi),
        canRequestInfo:
          !openRfi && mine.allowedActions.includes('RFI') && design.actions.includes('RFI'),
      };
    }
    const { snapshot, recordKey, detailRoute, ...summary } = instance;
    return {
      ...summary,
      // The form decides who may open its record (its own record and organization rules).
      recordLink: formAllowed ? recordLink(detailRoute, recordKey) : null,
      fields: config.fields.map((f) => ({
        key: f.key,
        label: f.label,
        value: snapshot.values?.[f.key] ?? null,
      })),
      route: snapshot.route ?? null,
      originalHierarchy: snapshot.levels ?? [],
      stages,
      tasks: tasks.map(({ allowedActions: _a, ...t }) => t),
      actions,
      myTask,
      // Administrators may reassign any open task of a request in approval.
      canReassignAny: instance.status === 'IN_PROCESS' && admin,
      rfis: rfis.map(({ rowVersion: _r, ...r }) => r),
      // The open question, with what the signed-in user may do with it.
      openRfi: openRfi && {
        rfiId: openRfi.rfiId,
        rowVersion: openRfi.rowVersion,
        canAnswer: openRfi.askedToUserId === actor.userId,
        canWithdraw: openRfi.askedByUserId === actor.userId || admin,
      },
      requesterUserId: instance.requesterUserId,
      unreadFyiIds,
      // The requester / submitter, or an administrator, may cancel a request still running.
      canCancel:
        ['IN_PROCESS', 'RETURNED'].includes(instance.status) &&
        (instance.requesterUserId === actor.userId ||
          instance.submittedBy === actor.userId ||
          admin),
      // What that does for this viewer: the requester / submitter withdraws their own request
      // (WITHDRAWN); an administrator cancels someone else's (CANCELLED). See cancelRequest().
      cancelAs:
        instance.requesterUserId === actor.userId || instance.submittedBy === actor.userId
          ? 'WITHDRAW'
          : 'CANCEL',
    };
  }

  /** Runs a step of the form's handler; when the form cannot do it, nothing is saved. */
  async function formStep(instance, { status, actorUserId, failure }, step) {
    const handler = resolveHandler(handlers, genericHandlers, instance.formCode);
    // The exception is recorded once this transaction has rolled back (see decide()).
    const fail = (code, message) => {
      throw Object.assign(conflict(code, `${message} Nothing was saved; try again later.`), {
        wf2Exception: {
          formId: instance.formId,
          instanceId: instance.instanceId,
          eventCode: instance.eventCode,
          errorCode: code,
          message,
          detail: { status },
          createdBy: actorUserId,
        },
      });
    };
    if (!handler) return fail('FORM_NOT_INTEGRATED', 'The form is not connected to V2 any more.');
    try {
      await step(handler);
    } catch (error) {
      logger.error(
        { err: error, formCode: instance.formCode },
        'Workflow V2 form status not applied',
      );
      return fail('STATUS_NOT_APPLIED', failure);
    }
  }

  const applyStatus = (c, instance, status, actor, comment) =>
    formStep(
      instance,
      {
        status,
        actorUserId: actor.userId,
        failure: `The form could not be set to ${status.toLowerCase().replace('_', ' ')}.`,
      },
      (handler) =>
        handler.applyStatus(c, {
          recordKey: instance.recordKey,
          status,
          actorUserId: actor.userId,
          actorEmployeeNumber: actor.employeeNumber ?? null,
          cycleNo: instance.cycleNo,
          // Lets a form attach its own follow-up notifications to this request.
          instanceId: instance.instanceId,
          comment: comment?.trim() || null,
        }),
    );

  /** Tells the form that a question was asked, answered or withdrawn (optional hook). */
  async function informForm(c, instance, actor, { open, answered = false, askedTo, comment }) {
    if (!resolveHandler(handlers, genericHandlers, instance.formCode)?.onInformation) return;
    await formStep(
      instance,
      {
        status: instance.status,
        actorUserId: actor.userId,
        failure: 'The form could not record the question.',
      },
      (handler) =>
        handler.onInformation(c, {
          recordKey: instance.recordKey,
          instanceId: instance.instanceId,
          open,
          answered,
          toRequester: askedTo === instance.requesterUserId,
          comment: comment?.trim() || null,
          actorUserId: actor.userId,
          actorEmployeeNumber: actor.employeeNumber ?? null,
        }),
    );
  }

  async function recordingFailures(work) {
    try {
      return await work();
    } catch (error) {
      if (error.wf2Exception) await record(error.wf2Exception);
      throw error;
    }
  }

  async function decide(actor, taskId, { action, comment = null, rowVersion }) {
    const at = clock();
    const stamp = at.toISOString();
    const queued = [];
    const instanceId = await recordingFailures(() =>
      write(async (c) => {
        // History rows are written together (one round trip) before e-mails read them and before
        // the step commits.
        const log = createHistoryWriter(c, repository);
        const decided = await decideIn(c, log);
        await log.flush();
        return decided;
      }),
    );
    await mailer.send(queued);
    logger.info(
      { event: 'WF2_DECISION', taskId, action, actorUserId: actor.userId },
      'Workflow V2 decision',
    );
    return viewDetail(actor, instanceId);

    async function decideIn(c, log) {
      // The request is locked first: decisions on one request are serialised.
      const { instance, stages, tasks, task, stage, levels, openRfi } = await lockTask(c, taskId);
      const design = designOf(levels, stage);
      const refusal = decisionRefusal({
        task,
        instance,
        actorUserId: actor.userId,
        actorNumber: actor.employeeNumber,
        action,
        comment,
        design,
        rowVersion,
        openRfi,
      });
      if (refusal?.code === 'STALE_RECORD') throw stale('task');
      if (['NOT_YOUR_TASK', 'OWN_REQUEST'].includes(refusal?.code))
        throw new AppError(403, refusal.code, refusal.message);
      if (refusal) throw conflict(refusal.code, refusal.message);

      // The form may refuse the decision (its error reaches the approver); nothing is saved yet.
      if (action === 'APPROVE' || action === 'REJECT') {
        await resolveHandler(handlers, genericHandlers, instance.formCode)?.beforeDecision?.(c, {
          recordKey: instance.recordKey,
          stageNo: stage.stageNo,
          action,
          actorUserId: actor.userId,
        });
      }

      const outcome = OUTCOME_OF[action];
      // The tasks as this decision leaves them: nobody else can change them while the request is
      // locked, so they need not be read again.
      const allTasks = tasks.map((t) =>
        t === task
          ? {
              ...t,
              status: 'COMPLETED',
              outcome,
              completedAt: stamp,
              completedBy: actor.userId,
              rowVersion: t.rowVersion + 1,
            }
          : t,
      );
      /** Saves the decision and what follows from it together; returns the followers' results. */
      const save = async (...followers) => {
        const [completed, ...results] = await Promise.all([
          repository.completeTask(c, taskId, {
            outcome,
            actorUserId: actor.userId,
            rowVersion: task.rowVersion,
            at: stamp,
          }),
          ...followers.map((follow) => follow()),
        ]);
        if (!completed) throw stale('task'); // rolls back the followers as well
        return results;
      };
      const history = (entry) => log.add({ instanceId: instance.instanceId, at: stamp, ...entry });
      await history({
        stageId: stage.stageId,
        taskId,
        actionCode: outcome,
        actorUserId: actor.userId,
        onBehalfOfUserId: task.onBehalfOfUserId,
        comment: comment?.trim() || null,
      });

      /** Ends the request: `status` for it, `stageStatus` for the level that was decided. */
      const finish = async (status, actionCode, stageStatus = status) => {
        await save(
          () => repository.closeOpenTasks(c, { instanceId: instance.instanceId, at: stamp }),
          () =>
            repository.updateStage(c, stage.stageId, { status: stageStatus, completedAt: stamp }),
          () => repository.cancelPendingStages(c, instance.instanceId, stamp),
          () =>
            repository.updateRequest(c, instance.instanceId, {
              status,
              currentStageNo: status === 'APPROVED' ? null : stage.stageNo,
              completedAt: status === 'RETURNED' ? null : stamp,
            }),
        );
        await history({ actionCode, actorUserId: actor.userId });
        await applyStatus(c, instance, status, actor, comment);
        await history({
          actionCode: 'STATUS_APPLIED',
          actorUserId: actor.userId,
          detail: { status },
        });
        await Promise.all([
          log.flush(),
          notifications.outcome(c, { instance, stageId: stage.stageId, eventCode: status }),
        ]);
        queued.push(
          ...(await notifyFinished(c, mailer, {
            instance,
            event: status,
            stage,
            actor: { userId: actor.userId, name: await nameOf(c, actor.userId) },
            comment: comment?.trim() || null,
            tasks: allTasks,
            copyTo:
              status === 'APPROVED'
                ? resolveHandler(handlers, genericHandlers, instance.formCode)?.approvedCopyTo
                : undefined,
          })),
        );
        return instance.instanceId;
      };

      if (action === 'RETURN') return finish('RETURNED', 'REQUEST_RETURNED');
      const result = stageOutcome(
        { mode: stage.mode, quorum: stage.quorum, rejectionPolicy: design.rejectionPolicy },
        allTasks.filter((t) => t.stageId === stage.stageId),
      );
      if (!result) {
        await save(() => log.flush());
        return instance.instanceId; // other approvers of this level still decide
      }
      await history({
        stageId: stage.stageId,
        actionCode: `STAGE_${result}`,
        detail: { level: stage.levelName },
      });
      if (result === 'REJECTED') return finish('REJECTED', 'REQUEST_REJECTED');
      const next = nextStage(stages, stage.stageNo);
      if (!next) return finish('APPROVED', 'REQUEST_APPROVED');

      // Activate the next level with the people resolved at submission.
      const nextDesign = designOf(levels, next);
      const plan = activation(nextDesign, instance.snapshot.levels[next.stageNo - 1], at);
      const rules = await liveRules(c, delegations, plan.tasks);
      await history({
        stageId: next.stageId,
        actionCode: 'STAGE_ACTIVATED',
        detail: { level: next.levelName },
      });
      const [created] = await save(
        () =>
          assignTasks(c, {
            repository,
            delegations,
            history,
            instanceId: instance.instanceId,
            stageId: next.stageId,
            tasks: plan.tasks,
            formId: instance.formId,
            workflowId: instance.snapshot.versions?.workflowId ?? null,
            at,
            mayHold: (person) => !isExcludedRequester(nextDesign, instance, person),
            rules,
          }),
        () =>
          repository.closeOpenTasks(c, {
            instanceId: instance.instanceId,
            stageId: stage.stageId,
            at: stamp,
          }),
        () => repository.updateStage(c, stage.stageId, { status: result, completedAt: stamp }),
        () => repository.updateStage(c, next.stageId, { status: 'ACTIVE', activatedAt: stamp }),
        () =>
          repository.updateRequest(c, instance.instanceId, {
            status: 'IN_PROCESS',
            currentStageNo: next.stageNo,
          }),
        ...plan.fyi.map(
          (f) => () =>
            repository.insertFyi(c, {
              instanceId: instance.instanceId,
              stageId: next.stageId,
              ...f,
              at: stamp,
            }),
        ),
      );
      for (const f of plan.fyi) {
        await history({
          stageId: next.stageId,
          actionCode: 'FYI_ADDED',
          toUserId: f.userId,
          detail: { employeeNumber: f.employeeNumber },
        });
      }
      if (resolveHandler(handlers, genericHandlers, instance.formCode)?.onLevelStarted) {
        await formStep(
          instance,
          {
            status: 'IN_PROCESS',
            actorUserId: actor.userId,
            failure: `The form could not start the level "${next.levelName}".`,
          },
          (handler) =>
            levelStarted(c, handler, {
              recordKey: instance.recordKey,
              instance,
              stages,
              stage: next,
              tasks: created,
              actorUserId: actor.userId,
              actorEmployeeNumber: actor.employeeNumber ?? null,
            }),
        );
      }
      await Promise.all([
        log.flush(),
        notifications.levelStarted(c, { instance, stage: next, tasks: created }),
      ]);
      queued.push(
        ...(await notifyLevelStarted(c, mailer, {
          instance,
          stage: next,
          tasks: created,
          fyi: plan.fyi,
          accounts: delegations,
        })),
      );
      return instance.instanceId;
    }
  }

  const LISTS = {
    APPROVALS: repository.listOpenTasksFor,
    REQUESTS: repository.listRequestsBy,
    FYI: repository.listFyiFor,
    INFO_REQUESTED: repository.listRfisAskedTo,
    WAITING_INFO: repository.listRfisAskedBy,
    HISTORY: repository.listDecidedBy,
  };

  /**
   * Forward (holder) or Reassign (holder where the level allows it, or an administrator): the same
   * task at the same level moves to another person. The old task closes as FORWARDED/REASSIGNED,
   * a new one opens for the target with the same original approver, actions and due times; the
   * former holder loses the task immediately. The original hierarchy is never rewritten.
   */
  async function transfer(actor, taskId, { kind, toUserId, comment = null, rowVersion }) {
    const at = clock();
    const stamp = at.toISOString();
    const asAdmin = kind === 'REASSIGN' && (await canRecover(actor));
    const queued = [];
    const instanceId = await write(async (c) => {
      const { instance, task, stage, levels, openRfi } = await lockTask(c, taskId);
      const target = await delegations.findAccount(c, toUserId);
      const refusal = transferRefusal({
        task,
        instance,
        actorUserId: actor.userId,
        kind,
        comment,
        design: designOf(levels, stage),
        rowVersion,
        toUserId,
        toNumber: target?.employeeNumber,
        asAdmin,
        openRfi,
      });
      if (refusal?.code === 'STALE_RECORD') throw stale('task');
      if (['NOT_YOUR_TASK', 'OWN_REQUEST'].includes(refusal?.code))
        throw new AppError(403, refusal.code, refusal.message);
      if (refusal) throw conflict(refusal.code, refusal.message);
      if (!target) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', [
          {
            field: 'toUserId',
            message: 'Choose a current employee who has an active application account.',
          },
        ]);
      }
      const [completed, newTaskId] = await Promise.all([
        repository.completeTask(c, taskId, {
          outcome: TRANSFER_OUTCOME[kind],
          actorUserId: actor.userId,
          rowVersion: task.rowVersion,
          at: stamp,
        }),
        repository.insertTask(c, {
          instanceId: instance.instanceId,
          stageId: stage.stageId,
          originalUserId: task.originalUserId,
          originalNumber: task.originalNumber,
          holderUserId: toUserId,
          onBehalfOfUserId: toUserId === task.originalUserId ? null : task.originalUserId,
          delegationId: null,
          allowedActions: task.allowedActions,
          assignedAt: stamp,
          dueAt: task.dueAt,
          nextReminderAt: task.nextReminderAt ?? null,
          escalateAt: task.escalateAt ?? null,
        }),
      ]);
      if (!completed) throw stale('task'); // rolls back the new task as well
      const log = createHistoryWriter(c, repository);
      const history = (entry) =>
        log.add({ instanceId: instance.instanceId, stageId: stage.stageId, at: stamp, ...entry });
      await history({
        taskId,
        actionCode: kind === 'FORWARD' ? 'TASK_FORWARDED' : 'TASK_REASSIGNED',
        actorUserId: actor.userId,
        fromUserId: task.holderUserId,
        toUserId,
        onBehalfOfUserId: task.originalUserId,
        comment: comment?.trim() || null,
        detail: asAdmin && task.holderUserId !== actor.userId ? { byAdministrator: true } : null,
      });
      await history({
        taskId: newTaskId,
        actionCode: 'TASK_ASSIGNED',
        toUserId,
        onBehalfOfUserId: toUserId === task.originalUserId ? null : task.originalUserId,
      });
      await Promise.all([
        log.flush(),
        notifications.taskAssigned(c, {
          instance,
          stageId: stage.stageId,
          taskId: newTaskId,
          recipientUserId: toUserId,
        }),
      ]);
      // The new holder is told with the "forwarded / reassigned" e-mail (or "task assigned").
      const mail = {
        instance,
        people: {
          TASK_ASSIGNEES: [{ userId: toUserId }],
          ACTOR: [{ userId: actor.userId }],
          REQUESTER: requesterPeople(instance),
        },
        values: {
          levelName: stage.levelName,
          assignee: target.fullName ?? '',
          dueAt: task.dueAt,
          actionName: kind === 'FORWARD' ? 'Forwarded' : 'Reassigned',
          actorName: await nameOf(c, actor.userId),
          comment: comment?.trim() || '',
        },
      };
      const sent = await mailer.enqueue(c, {
        ...mail,
        event: 'TRANSFERRED',
        key: `task:${newTaskId}:transferred`,
      });
      queued.push(
        ...(sent.length || instance.snapshot?.emails?.TRANSFERRED
          ? sent
          : await mailer.enqueue(c, {
              ...mail,
              event: 'TASK_ASSIGNED',
              key: `task:${newTaskId}:assigned`,
            })),
      );
      return instance.instanceId;
    });
    await mailer.send(queued);
    logger.info(
      { event: `WF2_TASK_${kind}`, taskId, toUserId, actorUserId: actor.userId },
      'Workflow V2 task transferred',
    );
    return viewDetail(actor, instanceId);
  }

  /** Locks the request of a task, then reads the task, its level and what is open. */
  async function lockTask(c, taskId) {
    const instance = await repository.lockRequestOfTask(c, taskId);
    if (!instance) throw notFound('Task');
    const { stages, tasks, openRfis } = await repository.findProgress(c, instance.instanceId);
    const task = tasks.find((t) => t.taskId === String(taskId));
    const { levels } = await levelDesigns(c, instance);
    const stage = stages.find((s) => s.stageId === task.stageId);
    return { instance, stages, tasks, task, stage, levels, openRfi: openRfis > 0 };
  }

  /** Locks the request of a RFI and returns it fresh. */
  async function lockRequest(c, instanceId) {
    const instance = await repository.findRequest(c, instanceId, { forUpdate: true });
    if (!instance) throw notFound('Request');
    return instance;
  }
  const refuse = (refusal, what) => {
    if (refusal.code === 'STALE_RECORD') throw stale(what);
    if (['NOT_YOUR_TASK', 'NOT_ASKED', 'NOT_ASKER'].includes(refusal.code)) {
      throw new AppError(403, refusal.code, refusal.message);
    }
    throw conflict(refusal.code, refusal.message);
  };

  /**
   * Ask for information (E4): the holder of an open task asks one person (by default the
   * requester) a question. The request pauses (no decision or transfer) until it is answered
   * or withdrawn. One open question per request (also ZWF2_UX_RFI_OPEN).
   */
  async function askInfo(actor, taskId, { toUserId, question, rowVersion }) {
    const stamp = clock().toISOString();
    const queued = [];
    const instanceId = await recordingFailures(() =>
      write(async (c) => {
        const { instance, task, stage, levels, openRfi } = await lockTask(c, taskId);
        const target = toUserId ?? instance.requesterUserId;
        const refusal = rfiRefusal({
          task,
          instance,
          actorUserId: actor.userId,
          design: designOf(levels, stage),
          openRfi,
          toUserId: target,
          question,
          rowVersion,
        });
        if (refusal) refuse(refusal, 'task');
        if (!target || !(await delegations.findAccount(c, target))) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', [
            {
              field: 'toUserId',
              message: 'Choose a current employee who has an active application account.',
            },
          ]);
        }
        let rfiId;
        try {
          rfiId = await repository.insertRfi(c, {
            instanceId: instance.instanceId,
            taskId,
            askedByUserId: actor.userId,
            askedToUserId: target,
            question: question.trim(),
            at: stamp,
          });
        } catch (error) {
          if (isUniqueViolation(error)) {
            throw conflict(
              'RFI_ALREADY_OPEN',
              'A request for information is already open on this request.',
            );
          }
          throw error;
        }
        await repository.insertAction(c, {
          instanceId: instance.instanceId,
          stageId: stage.stageId,
          taskId,
          actionCode: 'RFI_REQUESTED',
          actorUserId: actor.userId,
          onBehalfOfUserId: task.onBehalfOfUserId,
          toUserId: target,
          comment: question.trim(),
          at: stamp,
        });
        await informForm(c, instance, actor, { open: true, askedTo: target, comment: question });
        await notifications.information(c, {
          instance,
          stageId: stage.stageId,
          rfiId,
          recipientUserId: target,
          eventCode: 'INFO_REQUESTED',
        });
        queued.push(
          ...(await mailer.enqueue(c, {
            instance,
            event: 'RFI_REQUESTED',
            key: `rfi:${rfiId}:requested`,
            people: {
              RFI_RECIPIENT: [{ userId: target }],
              ACTOR: [{ userId: actor.userId }],
              REQUESTER: requesterPeople(instance),
            },
            values: {
              levelName: stage.levelName,
              question: question.trim(),
              actorName: await nameOf(c, actor.userId),
            },
          })),
        );
        return instance.instanceId;
      }),
    );
    await mailer.send(queued);
    return viewDetail(actor, instanceId);
  }

  /** Answer (only the person asked, exactly once); the asking task can then be decided again. */
  async function answerInfo(actor, rfiId, { answer, rowVersion }) {
    const stamp = clock().toISOString();
    const queued = [];
    const instanceId = await recordingFailures(() =>
      write(async (c) => {
        const peek = await repository.findRfi(c, rfiId);
        if (!peek) throw notFound('Request for information');
        const instance = await lockRequest(c, peek.instanceId);
        const rfi = await repository.findRfi(c, rfiId);
        const refusal = rfiAnswerRefusal({ rfi, actorUserId: actor.userId, answer, rowVersion });
        if (refusal) refuse(refusal, 'request for information');
        if (
          !(await repository.answerRfi(c, rfiId, {
            answer: answer.trim(),
            actorUserId: actor.userId,
            rowVersion: rfi.rowVersion,
            at: stamp,
          }))
        ) {
          throw stale('request for information');
        }
        await repository.insertAction(c, {
          instanceId: instance.instanceId,
          taskId: rfi.taskId,
          actionCode: 'RFI_ANSWERED',
          actorUserId: actor.userId,
          toUserId: rfi.askedByUserId,
          comment: answer.trim(),
          at: stamp,
        });
        await informForm(c, instance, actor, {
          open: false,
          answered: true,
          askedTo: rfi.askedToUserId,
          comment: answer,
        });
        await notifications.information(c, {
          instance,
          rfiId,
          recipientUserId: rfi.askedByUserId,
          eventCode: 'INFO_ANSWERED',
        });
        queued.push(
          ...(await mailer.enqueue(c, {
            instance,
            event: 'RFI_ANSWERED',
            key: `rfi:${rfiId}:answered`,
            people: {
              RFI_REQUESTER: [{ userId: rfi.askedByUserId }],
              ACTOR: [{ userId: actor.userId }],
              REQUESTER: requesterPeople(instance),
            },
            values: {
              question: rfi.question,
              answer: answer.trim(),
              actorName: await nameOf(c, actor.userId),
            },
          })),
        );
        return instance.instanceId;
      }),
    );
    await mailer.send(queued);
    return viewDetail(actor, instanceId);
  }

  /** Withdraw an open question (the asker, or an administrator when nobody can answer). */
  async function cancelInfo(actor, rfiId, { rowVersion, comment = null }) {
    const stamp = clock().toISOString();
    const asAdmin = await canRecover(actor);
    const instanceId = await recordingFailures(() =>
      write(async (c) => {
        const peek = await repository.findRfi(c, rfiId);
        if (!peek) throw notFound('Request for information');
        const instance = await lockRequest(c, peek.instanceId);
        const rfi = await repository.findRfi(c, rfiId);
        const refusal = rfiCancelRefusal({ rfi, actorUserId: actor.userId, asAdmin, rowVersion });
        if (refusal) refuse(refusal, 'request for information');
        if (!(await repository.cancelRfi(c, rfiId, { rowVersion: rfi.rowVersion }))) {
          throw stale('request for information');
        }
        await repository.insertAction(c, {
          instanceId: instance.instanceId,
          taskId: rfi.taskId,
          actionCode: 'RFI_WITHDRAWN',
          actorUserId: actor.userId,
          toUserId: rfi.askedToUserId,
          comment: comment?.trim() || null,
          at: stamp,
        });
        await informForm(c, instance, actor, { open: false, askedTo: rfi.askedToUserId, comment });
        return instance.instanceId;
      }),
    );
    return viewDetail(actor, instanceId);
  }

  /**
   * Withdraw or cancel a running request (E6), with a reason. The requester or submitter
   * WITHDRAWS their own request; an administrator CANCELS someone else's. Either way open tasks
   * close, waiting levels and any open question end, the form goes back through its handler's
   * CANCELLED outcome (back to Draft; nothing is saved if the form cannot), and people are told.
   * The record can then be edited and submitted again as a new round from level 1.
   */
  async function cancelRequest(actor, instanceId, { comment, rowVersion }) {
    const stamp = clock().toISOString();
    const asAdmin = await canRecover(actor);
    const queued = [];
    await recordingFailures(() =>
      write(async (c) => {
        const instance = await repository.findRequest(c, instanceId, { forUpdate: true });
        if (!instance) throw notFound('Request');
        const own =
          instance.requesterUserId === actor.userId || instance.submittedBy === actor.userId;
        if (!own && !asAdmin) {
          if (await repository.isParticipant(c, instanceId, actor.userId)) {
            throw new AppError(
              403,
              'NOT_ALLOWED',
              'Only the requester or an administrator can cancel this request.',
            );
          }
          throw notFound('Request');
        }
        if (!['IN_PROCESS', 'RETURNED'].includes(instance.status)) {
          throw conflict('REQUEST_CLOSED', 'This request is no longer running.');
        }
        if (instance.rowVersion !== rowVersion) throw stale('request');
        // The form's handler receives the same status: WITHDRAWN always makes the record editable
        // again (Draft), CANCELLED applies the form's own cancelled value.
        const outcome = own
          ? { status: 'WITHDRAWN', action: 'REQUEST_WITHDRAWN', label: 'Withdrawn' }
          : { status: 'CANCELLED', action: 'REQUEST_CANCELLED', label: 'Cancelled' };
        if (!comment?.trim())
          throw conflict(
            'COMMENT_REQUIRED',
            own ? 'Give the reason for withdrawing.' : 'Give the reason for cancelling.',
          );
        const tasks = await repository.listTasks(c, instanceId);
        const holders = tasks
          .filter((t) => t.status === 'OPEN')
          .map((t) => ({ userId: t.holderUserId }));
        const active = (await repository.listStages(c, instanceId)).filter(
          (stage) => stage.status === 'ACTIVE',
        );
        await Promise.all([
          repository.closeOpenTasks(c, { instanceId, at: stamp }),
          ...active.map((stage) =>
            repository.updateStage(c, stage.stageId, { status: 'CANCELLED', completedAt: stamp }),
          ),
          repository.cancelPendingStages(c, instanceId, stamp),
          repository.cancelOpenRfis(c, instanceId),
          repository.updateRequest(c, instanceId, {
            status: outcome.status,
            currentStageNo: instance.currentStageNo,
            completedAt: stamp,
          }),
        ]);
        const history = (entry) => repository.insertAction(c, { instanceId, at: stamp, ...entry });
        await history({
          actionCode: outcome.action,
          actorUserId: actor.userId,
          comment: comment.trim(),
          detail: asAdmin && !own ? { byAdministrator: true } : null,
        });
        await applyStatus(c, instance, outcome.status, actor, comment);
        await history({
          actionCode: 'STATUS_APPLIED',
          actorUserId: actor.userId,
          detail: { status: outcome.status },
        });
        queued.push(
          ...(await mailer.enqueue(c, {
            instance,
            event: 'CANCELLED',
            key: `request:${instanceId}:CANCELLED`,
            people: {
              REQUESTER: requesterPeople(instance),
              TASK_ASSIGNEES: holders,
              ACTOR: [{ userId: actor.userId }],
              PRIOR_APPROVERS: tasks
                .filter((t) => t.outcome === 'APPROVED')
                .map((t) => ({ userId: t.completedBy ?? t.holderUserId })),
            },
            values: {
              actionName: outcome.label,
              actorName: await nameOf(c, actor.userId),
              comment: comment.trim(),
              status: outcome.status,
            },
          })),
        );
        await notifications.cancelled(c, {
          instance,
          tasks,
          actorUserId: actor.userId,
        });
      }),
    );
    await mailer.send(queued);
    logger.info(
      { event: 'WF2_CANCELLED_OR_WITHDRAWN', instanceId, actorUserId: actor.userId },
      'Workflow V2 request withdrawn or cancelled',
    );
    return viewDetail(actor, instanceId);
  }

  return {
    cancelRequest,
    askInfo,
    answerInfo,
    cancelInfo,
    /** Marks the user's FYI items of a request as read. */
    async markFyiRead(actor, instanceId) {
      const at = clock().toISOString();
      const rights = await rightsOf(actor);
      await write(async (c) => {
        await requireVisible(c, actor, instanceId, rights);
        for (const fyiId of await repository.unreadFyisOf(c, instanceId, actor.userId)) {
          await repository.markFyiRead(c, fyiId, { userId: actor.userId, at });
        }
      });
      return viewDetail(actor, instanceId);
    },
    transfer,
    /** People a task can be passed to (active accounts of current employees). */
    searchPeople: (actor, search) =>
      read(async (c) =>
        (await delegations.searchAccounts(c, { search, limit: 20 })).filter(
          (p) => p.userId !== actor.userId,
        ),
      ),
    worklist(actor, { tab, page, pageSize }) {
      return read((c) =>
        LISTS[tab](c, actor.userId, { limit: pageSize, offset: (page - 1) * pageSize }),
      );
    },
    getRequest: (actor, instanceId) => viewDetail(actor, instanceId),
    decide,
  };
}
