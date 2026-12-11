import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../database/oracle.js';
import { AppError } from '../../../shared/errors/AppError.js';
import { logger as defaultLogger } from '../../../shared/logger/index.js';
import * as defaultDictionary from '../mapping/dictionary.repository.js';
import * as defaultMappings from '../mapping/mapping.repository.js';
import { assembleRecord } from '../mapping/mappingModel.js';
import * as defaultForms from '../forms/forms.repository.js';
import { formHandlerRegistry, resolveHandler } from '../integration/formHandlers.js';
import { createGenericHandlers } from '../integration/genericHandler.js';
import { createResolverEngine } from '../resolvers/resolverEngine.js';
import * as defaultTemplates from '../templates/templates.repository.js';
import { TEMPLATE_EVENTS } from '../templates/templateModel.js';
import { isUniqueViolation } from '../wf2.errors.js';
import * as defaultWorkflows from '../workflows/workflows.repository.js';
import { selectRoute } from '../workflows/workflowModel.js';
import * as defaultRepository from './runtime.repository.js';
import * as defaultDelegations from '../delegations/delegations.repository.js';
import { assignTasks } from './assignment.js';
import { activation } from './decisionModel.js';
import { createMailer, notifyLevelStarted, requesterPeople } from './mail.js';
import { createNotificationsService } from './notifications.service.js';
import { createUnconfiguredDelivery } from '../../notifications/delivery.js';
import { linesTables } from '../simulation/simulationModel.js';
import {
  blockingIssues,
  canonicalKey,
  effectiveBindings,
  noWorkflowMessage,
  nextCycle,
  resumePlan,
  scopeValueOf,
  snapshotOf,
  stagePlan,
} from './submissionModel.js';

/*
 * Submission engine (E1). A form module calls submit() inside ITS OWN transaction when the user
 * submits a record of a form that runs on V2. In that transaction V2:
 *   1. checks the form is live (active, runtime switched on, handler registered, event declared);
 *   2. reads the record through the form's published mapping (read-only);
 *   3. picks the one published binding for the event, scope and moment, and its route;
 *   4. resolves every level to real people (no guessing — any blocking problem refuses);
 *   5. writes the cycle (pinned versions + snapshot), its stages, the first stage's tasks and
 *      FYI recipients, and the history;
 *   6. sets the form's own status to IN_PROCESS through the form's handler.
 * The caller commits or rolls back everything together. A double submission returns the running
 * cycle instead of creating a second (also enforced by ZWF2_UX_INS_ACTIVE).
 *
 * A submission V2 cannot route (no binding, no route, an approver who cannot act, a record not
 * found…) is refused with 409 WORKFLOW_CANNOT_START, and recorded in XX_ZRV_WF2_EXCEPTIONS in a
 * separate transaction, so administrators see it even though the form's transaction rolls back.
 * Delegation (E3) and e-mails (E5) are added to this flow in their slices.
 */
export function createSubmissionService({
  repository = defaultRepository,
  forms = defaultForms,
  mappings = defaultMappings,
  dictionary = defaultDictionary,
  workflows = defaultWorkflows,
  templates = defaultTemplates,
  delegations = defaultDelegations,
  delivery = createUnconfiguredDelivery(),
  linkBase = null,
  resolver = createResolverEngine(),
  handlers = formHandlerRegistry,
  // Forms without their own handler run on the generic connection (their mapped status column).
  genericHandlers = createGenericHandlers({ forms, mappings, dictionary, runtime: repository }),
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  // Records an exception outside the caller's transaction (tests may record in-line).
  recordException = null,
  logger = defaultLogger,
  clock = () => new Date(),
  // E-mails go out after the response (the application); tests wait for them.
  emailsInBackground = false,
} = {}) {
  const cannotStart = (code, message, details = []) =>
    new AppError(409, 'WORKFLOW_CANNOT_START', message, [{ field: code, message }, ...details]);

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
  });
  const notifications = createNotificationsService({ repository, withConnection, logger, clock });
  const record =
    recordException ??
    (async (exception) => {
      try {
        await withTransaction(POOLS.LOW, (c) => repository.insertException(c, exception));
      } catch (error) {
        // Never hide the refusal itself because its record could not be written.
        logger.error(
          { err: error, code: exception.errorCode },
          'Workflow V2 exception not recorded',
        );
      }
    });

  /** Throws a refusal and records it as an exception administrators can act on. */
  async function refuse(context, code, message, detail) {
    await record({
      formId: context.formId,
      eventCode: context.eventCode,
      keyJson: context.keyJson ?? null,
      keyHash: context.keyHash ?? null,
      errorCode: code,
      message,
      detail,
      createdBy: context.actorUserId,
    });
    logger.warn({ formId: context.formId, code }, 'Workflow V2 submission refused');
    throw cannotStart(
      code,
      message,
      (detail?.issues ?? []).map((i) => ({ field: i.code, message: i.message })),
    );
  }

  /** Is this form running on V2 (so the form should call submit instead of its old flow)? */
  async function isLive(c, formCode) {
    const form = await forms.findFormByCode(c, formCode);
    return Boolean(
      form?.isActive && form.runtimeEnabled && resolveHandler(handlers, genericHandlers, formCode),
    );
  }

  async function submit(c, { formCode, eventCode = 'SUBMIT', recordKey, actorUserId }) {
    const at = clock();
    const form = await forms.findFormByCode(c, formCode);
    const handler = resolveHandler(handlers, genericHandlers, formCode);
    if (!form || !form.isActive || !form.runtimeEnabled || !handler) {
      throw new AppError(
        409,
        'WORKFLOW_NOT_LIVE',
        'This form does not run on Workflow Manager V2. Use its existing approval flow.',
      );
    }
    if (!form.triggerEvents.includes(eventCode)) {
      throw new AppError(
        409,
        'WORKFLOW_EVENT_UNKNOWN',
        `The form does not start approval on ${eventCode}.`,
      );
    }
    const context = { formId: form.formId, eventCode, actorUserId };

    const mapping = await mappings.findPublishedMapping(c, form.formId);
    if (!mapping)
      return refuse(context, 'MAPPING_NOT_PUBLISHED', 'The form has no published data mapping.');
    const key = canonicalKey(mapping.config.main.key, recordKey);
    if (key.error)
      throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', [
        { field: 'recordKey', message: key.error },
      ]);
    Object.assign(context, { keyJson: key.json, keyHash: key.hash });

    // Idempotency and cycle rules come first: a double submission must not re-read anything.
    const plan = nextCycle(await repository.listCycles(c, form.formId, key.hash), eventCode);
    if (plan.existing)
      return {
        instanceId: plan.existing.instanceId,
        cycleNo: plan.existing.cycleNo,
        status: 'IN_PROCESS',
        alreadySubmitted: true,
      };
    if (plan.refusal) throw new AppError(409, plan.refusal.code, plan.refusal.message);
    if (plan.resume)
      return resume(c, { running: plan.resume, form, handler, actorUserId, at, context });

    const assembled = await assembleRecord(
      (spec) => dictionary.fetchRows(c, spec),
      mapping.config,
      key.key,
    );
    if (!assembled.found) return refuse(context, 'RECORD_NOT_FOUND', 'No record has this key.');
    const recordErrors = assembled.issues.filter((i) => i.severity === 'ERROR');
    if (recordErrors.length) {
      return refuse(
        context,
        'RECORD_INVALID',
        'The record could not be read as the mapping requires.',
        { issues: recordErrors },
      );
    }

    const scopeValue = scopeValueOf(mapping.config.scope, assembled.values);
    const published = await workflows.publishedBindingsForForms(c, [form.formId]);
    const candidates = effectiveBindings(published, { eventCode, scopeValue, at });
    if (candidates.length !== 1) {
      return refuse(
        context,
        candidates.length ? 'BINDING_AMBIGUOUS' : 'NO_WORKFLOW',
        candidates.length
          ? 'More than one published workflow serves this request.'
          : noWorkflowMessage(published, { eventCode, scopeValue, at }),
        { scopeValue, workflows: candidates.map((b) => b.workflowName) },
      );
    }
    const binding = candidates[0];
    const config = binding.config;
    const workflowValues = Object.fromEntries(
      config.fields.map((field) => {
        const raw = assembled.values[binding.fieldMap[field.key]] ?? null;
        return [field.key, field.type === 'STRING' && typeof raw === 'number' ? String(raw) : raw];
      }),
    );
    const lineIds = new Set((mapping.config.lines ?? []).map((line) => line.id));
    const mappedValues = Object.fromEntries(
      mapping.config.fields
        .filter((field) => !lineIds.has(field.source))
        .map((field) => [
          field.role === 'REQUESTER' ? 'requester' : field.key,
          assembled.values[field.key] ?? null,
        ]),
    );
    // Email templates may use mapped header fields directly; workflow fields remain canonical
    // for approval rules whenever both contracts contain the same key.
    const values = { ...mappedValues, ...workflowValues };
    const requesterIssues = await resolver.normalizeRequester(c, values, config.fields);
    if (requesterIssues.length) {
      return refuse(
        context,
        'REQUESTER_UNRESOLVED',
        'The saved creator could not be resolved to one current employee.',
        { issues: requesterIssues },
      );
    }
    const requesterField = config.fields.find((field) => field.role === 'REQUESTER');
    if (
      requesterField &&
      values[requesterField.key] !== null &&
      values[requesterField.key] !== undefined
    ) {
      values.requester = values[requesterField.key];
    }
    const route = selectRoute(config, values);
    if (!route)
      return refuse(context, 'NO_ROUTE', 'No route of the workflow matches this request.', {
        workflow: binding.workflowName,
      });

    const ctx = { values, fields: config.fields, requesterNormalized: true };
    const levels = await resolver.resolveRoute(c, route, ctx);
    const blocking = blockingIssues(levels);
    if (blocking.length) {
      return refuse(
        context,
        'APPROVERS_UNAVAILABLE',
        'Not every approval level has someone who can act.',
        {
          workflow: binding.workflowName,
          issues: blocking.map((i) => ({ code: i.code, message: `${i.level}: ${i.message}` })),
        },
      );
    }
    const requester = requesterField
      ? ((await resolver.resolvePeople(c, [{ type: 'REQUESTER' }], ctx)).people[0] ?? null)
      : null;

    // Template versions are resolved cleanly: unless overridden per form, active Global templates
    // take precedence so all forms send the exact same standardized email format right away.
    const emails = {};
    const emailOverrides = Array.isArray(config.emailOverrides) ? config.emailOverrides : [];
    const overrideSet = new Set(emailOverrides);
    const globalByEvent = templates.findGlobalPublishedByEvents
      ? await templates.findGlobalPublishedByEvents(c)
      : new Map();
    const chosenCodes = [];
    const eventSources = {};
    for (const event of TEMPLATE_EVENTS) {
      if (!overrideSet.has(event) && globalByEvent.has(event)) {
        const g = globalByEvent.get(event);
        emails[event] = g.isActive
          ? { templateCode: g.templateCode, templateVersionId: g.templateVersionId }
          : null;
      } else if (config.emails?.[event]) {
        eventSources[event] = config.emails[event];
        chosenCodes.push(config.emails[event]);
      }
    }
    const pinned = await templates.findPublishedVersionsByCodes(c, chosenCodes);
    for (const [event, templateCode] of Object.entries(eventSources)) {
      const template = pinned.get(templateCode);
      emails[event] = template?.isActive
        ? { templateCode, templateVersionId: template.templateVersionId }
        : null;
    }
    const referenceField = mapping.config.fields.find((f) => f.role === 'RECORD_REFERENCE');
    const reference = (
      referenceField &&
      assembled.values[referenceField.key] !== null &&
      assembled.values[referenceField.key] !== undefined
        ? String(assembled.values[referenceField.key])
        : Object.values(key.key).join(' / ')
    ).slice(0, 200);
    const stagesPlan = stagePlan(route.levels, levels, at);

    let instanceId;
    try {
      instanceId = await repository.insertInstance(c, {
        formId: form.formId,
        eventCode,
        keyJson: key.json,
        keyHash: key.hash,
        reference,
        cycleNo: plan.cycleNo,
        previousInstanceId: plan.previousInstanceId,
        bindingId: binding.bindingId,
        workflowVersionId: binding.workflowVersionId,
        mappingId: mapping.mappingId,
        routeId: route.id,
        scopeValue,
        currentStageNo: stagesPlan.firstActive,
        requesterUserId: requester?.userId ?? null,
        requesterNumber: requester?.employeeNumber ?? null,
        snapshot: snapshotOf({
          values,
          reference,
          storedStatus: assembled.status?.stored ?? null,
          route: { id: route.id, name: route.name },
          levels,
          requester,
          emails,
          emailOverrides,
          lines: linesTables(mapping.config, assembled.lines),
          versions: {
            workflowId: binding.workflowId,
            workflowVersionNo: binding.versionNo,
            mappingVersionNo: mapping.versionNo,
          },
        }),
        at: at.toISOString(),
        submittedBy: actorUserId,
      });
    } catch (error) {
      // A concurrent submission of the same record won the race (ZWF2_UX_INS_ACTIVE).
      if (isUniqueViolation(error))
        throw new AppError(409, 'ALREADY_IN_APPROVAL', 'This record is already in approval.');
      throw error;
    }

    const history = (action) =>
      repository.insertAction(c, { instanceId, at: at.toISOString(), ...action });
    await history({
      actionCode: eventCode === 'RESUBMIT' ? 'RESUBMITTED' : 'SUBMITTED',
      actorUserId,
      detail: {
        cycleNo: plan.cycleNo,
        workflow: binding.workflowName,
        version: binding.versionNo,
        route: route.name,
      },
    });
    let activated = null;
    for (const stage of stagesPlan.stages) {
      const active = stage.status === 'ACTIVE';
      const stageId = await repository.insertStage(c, {
        instanceId,
        ...stage,
        activatedAt: active ? at.toISOString() : null,
        completedAt: stage.status === 'SKIPPED' ? at.toISOString() : null,
      });
      if (stage.status === 'SKIPPED') {
        await history({
          stageId,
          actionCode: 'STAGE_SKIPPED',
          detail: { level: stage.levelName, reason: 'SAME_AS_PREVIOUS' },
        });
      }
      if (!active) continue;
      await history({ stageId, actionCode: 'STAGE_ACTIVATED', detail: { level: stage.levelName } });
      const created = await assignTasks(c, {
        repository,
        delegations,
        history,
        instanceId,
        stageId,
        tasks: stagesPlan.tasks,
        formId: form.formId,
        workflowId: binding.workflowId,
        at,
      });
      activated = { stage: { stageId, levelName: stage.levelName }, tasks: created };
      for (const fyi of stagesPlan.fyi) {
        await repository.insertFyi(c, { instanceId, stageId, ...fyi, at: at.toISOString() });
        await history({
          stageId,
          actionCode: 'FYI_ADDED',
          toUserId: fyi.userId,
          detail: { employeeNumber: fyi.employeeNumber },
        });
      }
    }

    try {
      await handler.applyStatus(c, {
        recordKey: key.key,
        status: 'IN_PROCESS',
        actorUserId,
        cycleNo: plan.cycleNo,
      });
    } catch (error) {
      logger.error({ err: error, formCode }, 'Workflow V2 form status not applied');
      return refuse(
        context,
        'STATUS_NOT_APPLIED',
        'The form could not be set to "in approval"; nothing was submitted.',
      );
    }
    await history({ actionCode: 'STATUS_APPLIED', actorUserId, detail: { status: 'IN_PROCESS' } });

    // E-mails are queued in this (the form's) transaction; the form sends them after its commit.
    const request = await repository.findRequest(c, instanceId);
    const queuedEmails = [
      ...(await mailer.enqueue(c, {
        instance: request,
        event: 'SUBMITTED',
        key: `request:${instanceId}:SUBMITTED`,
        people: { REQUESTER: requesterPeople(request), ACTOR: [{ userId: actorUserId }] },
      })),
      ...(activated
        ? await notifyLevelStarted(c, mailer, {
            instance: request,
            stage: activated.stage,
            tasks: activated.tasks,
            fyi: stagesPlan.fyi,
            accounts: delegations,
          })
        : []),
    ];
    if (activated) {
      await notifications.levelStarted(c, {
        instance: request,
        stage: activated.stage,
        tasks: activated.tasks,
      });
    }
    logger.info(
      { event: 'WF2_SUBMITTED', formCode, instanceId, cycleNo: plan.cycleNo },
      'Workflow V2 request submitted',
    );
    return {
      instanceId,
      cycleNo: plan.cycleNo,
      status: 'IN_PROCESS',
      alreadySubmitted: false,
      firstStageNo: stagesPlan.firstActive,
      queuedEmails,
    };
  }

  /**
   * A request returned for correction is submitted again (E6): the same cycle continues. The level
   * that returned it starts a new round with the people resolved at submission, every later level
   * waits again, earlier approvals stand. The form's status goes back to IN_PROCESS through its
   * handler; e-mails are queued like at submission.
   */
  async function resume(c, { running, form, handler, actorUserId, at, context }) {
    const stamp = at.toISOString();
    const instance = await repository.findRequest(c, running.instanceId, { forUpdate: true });
    if (instance.status !== 'RETURNED') {
      throw new AppError(409, 'ALREADY_IN_APPROVAL', 'This record is already in approval.');
    }
    const stages = await repository.listStages(c, instance.instanceId);
    const fromStageNo = instance.currentStageNo ?? 1;
    const version = await workflows.findVersion(c, instance.workflowVersionId);
    const levels = version.config.routes.find((r) => r.id === instance.routeId)?.levels ?? [];
    const history = (action) =>
      repository.insertAction(c, { instanceId: instance.instanceId, at: stamp, ...action });
    await history({
      actionCode: 'RESUBMITTED_AFTER_CORRECTION',
      actorUserId,
      detail: { level: stages.find((x) => x.stageNo === fromStageNo)?.levelName ?? null },
    });
    let activated = null;
    for (const stage of resumePlan(stages, fromStageNo, instance.snapshot.levels ?? [])) {
      const active = stage.status === 'ACTIVE';
      const stageId = await repository.insertStage(c, {
        instanceId: instance.instanceId,
        ...stage,
        activatedAt: active ? stamp : null,
        completedAt: stage.status === 'SKIPPED' ? stamp : null,
      });
      if (!active) continue;
      await history({ stageId, actionCode: 'STAGE_ACTIVATED', detail: { level: stage.levelName } });
      const design = levels.find((l) => l.id === stage.levelId) ?? levels[stage.stageNo - 1];
      const plan = activation(design, instance.snapshot.levels[stage.stageNo - 1], at);
      const created = await assignTasks(c, {
        repository,
        delegations,
        history,
        instanceId: instance.instanceId,
        stageId,
        tasks: plan.tasks,
        formId: form.formId,
        workflowId: instance.snapshot.versions?.workflowId ?? null,
        at,
      });
      for (const fyi of plan.fyi) {
        await repository.insertFyi(c, {
          instanceId: instance.instanceId,
          stageId,
          ...fyi,
          at: stamp,
        });
        await history({
          stageId,
          actionCode: 'FYI_ADDED',
          toUserId: fyi.userId,
          detail: { employeeNumber: fyi.employeeNumber },
        });
      }
      activated = { stage: { stageId, levelName: stage.levelName }, tasks: created, fyi: plan.fyi };
    }
    await repository.updateRequest(c, instance.instanceId, {
      status: 'IN_PROCESS',
      currentStageNo: fromStageNo,
    });
    try {
      await handler.applyStatus(c, {
        recordKey: instance.recordKey,
        status: 'IN_PROCESS',
        actorUserId,
        cycleNo: instance.cycleNo,
      });
    } catch (error) {
      logger.error({ err: error, formCode: form.formCode }, 'Workflow V2 form status not applied');
      return refuse(
        { ...context, instanceId: instance.instanceId },
        'STATUS_NOT_APPLIED',
        'The form could not be set to "in approval"; nothing was submitted.',
      );
    }
    await history({ actionCode: 'STATUS_APPLIED', actorUserId, detail: { status: 'IN_PROCESS' } });
    const request = await repository.findRequest(c, instance.instanceId);
    const round = Math.max(...stages.map((x) => x.iterationNo)) + 1;
    const queuedEmails = [
      ...(await mailer.enqueue(c, {
        instance: request,
        event: 'SUBMITTED',
        key: `request:${instance.instanceId}:SUBMITTED:${round}`,
        people: { REQUESTER: requesterPeople(request), ACTOR: [{ userId: actorUserId }] },
      })),
      ...(activated
        ? await notifyLevelStarted(c, mailer, {
            instance: request,
            ...activated,
            accounts: delegations,
          })
        : []),
    ];
    if (activated) {
      await notifications.levelStarted(c, {
        instance: request,
        stage: activated.stage,
        tasks: activated.tasks,
      });
    }
    logger.info(
      { event: 'WF2_RESUMED', instanceId: instance.instanceId },
      'Workflow V2 request resubmitted after correction',
    );
    return {
      instanceId: instance.instanceId,
      cycleNo: instance.cycleNo,
      status: 'IN_PROCESS',
      alreadySubmitted: false,
      resumed: true,
      firstStageNo: fromStageNo,
      queuedEmails,
    };
  }

  /** Every cycle of a record: stages, tasks and history, for the form's own timeline view. */
  async function timeline(c, { formCode, recordKey }) {
    const form = await forms.findFormByCode(c, formCode);
    if (!form) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Form not found');
    const mapping = await mappings.findPublishedMapping(c, form.formId);
    if (!mapping) return [];
    const key = canonicalKey(mapping.config.main.key, recordKey);
    if (key.error)
      throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', [
        { field: 'recordKey', message: key.error },
      ]);
    return repository.recordTimeline(c, form.formId, key.hash);
  }

  return {
    submit,
    timeline,
    /** Sends the e-mails a submission queued; call it AFTER your transaction committed. */
    sendQueued: (result) => mailer.send(result?.queuedEmails ?? []),
    isLive,
    listExceptions: ({ page, pageSize, status }) =>
      withConnection(POOLS.LOW, (c) =>
        repository.listExceptions(c, { limit: pageSize, offset: (page - 1) * pageSize, status }),
      ),
  };
}
