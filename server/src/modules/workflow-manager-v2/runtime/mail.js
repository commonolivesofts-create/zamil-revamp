import { POOLS } from '../../../database/oracle.js';
import { renderTemplate } from '../templates/templateModel.js';
import { isUniqueViolation } from '../wf2.errors.js';
import { recordLink } from './decisionModel.js';
import { publishedVersion } from './publishedCache.js';
import { businessUnitDisplayName } from '../workflows/businessUnitCompatibility.js';

/*
 * Workflow e-mails (E5). Inside the transaction of a step, enqueue() renders the request's PINNED
 * template version for the event with the request's real values and writes one outbox row per
 * recipient address (each person gets their own copy; a dedupe key per event and address means a
 * repeated step never queues a second copy). After the transaction commits, dispatch() sends the
 * queued rows; a failure is kept on the row, retried automatically with backoff by the sweep
 * (recovery.sendPending) and by an administrator, and never undoes or fails the step. A message
 * that cannot even be prepared is recorded as a runtime problem; the step still commits.
 *
 * Recipients: "people of the event" (requester, task holders, FYI, actor, asked person, escalation
 * target, prior approvers) come from the step; fixed people (employee, role, approver list) are
 * resolved now. Addresses come from the employee master; people without one are skipped.
 * On TEST the shared delivery redirects every message to the approved test mailbox.
 */
// Automatic retries of a FAILED e-mail (recovery.sendPending): at most MAX_EMAIL_ATTEMPTS
// attempts in all, waiting longer after each one. A failure that another attempt cannot fix is
// never retried automatically; an administrator can still retry it from the e-mail page.
export const MAX_EMAIL_ATTEMPTS = 5;
export const RETRY_AFTER_MINUTES = Object.freeze([5, 15, 60, 240]);
export const PERMANENT_FAILURES = Object.freeze([
  'RECIPIENT_NOT_PERMITTED',
  'NO_CHANNEL_CONFIGURED',
  'LINK_NOT_CONFIGURED',
]);

const fmt = (iso) =>
  iso ? `${new Date(iso).toISOString().slice(0, 16).replace('T', ' ')} UTC` : '';
const STATUS_TEXT = {
  IN_PROCESS: 'In approval',
  RETURNED: 'Returned for correction',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  WITHDRAWN: 'Withdrawn by requester',
  SUPERSEDED: 'Resubmitted as a new round',
};

/** Template context with the request's real values (templateModel.renderTemplate). */
export function runtimeContext(instance, values, linkBase, history = [], eventCode = null) {
  const base = linkBase ? linkBase.replace(/\/+$/, '') : '';
  const snapshot = instance.snapshot ?? {};
  const formLink = recordLink(instance.detailRoute, instance.recordKey);
  const fieldValues = snapshot.values ?? {};
  const displayFields = { ...fieldValues };
  for (const key of ['division', 'businessUnit', 'business_unit', 'businessUnitCode', 'buCode']) {
    if (key in displayFields) displayFields[key] = businessUnitDisplayName(displayFields[key]);
  }
  const businessUnit =
    values.businessUnit ?? fieldValues.division ?? fieldValues.businessUnit ?? '';
  return {
    eventCode,
    linkBase: base,
    values: {
      'form.name': instance.formName ?? '',
      'form.code': instance.formCode ?? '',
      'request.reference': instance.reference ?? '',
      'request.status': STATUS_TEXT[values.status ?? instance.status] ?? '',
      'request.submittedAt': fmt(instance.submittedAt),
      'request.title':
        values.title ?? fieldValues.jobTitle ?? fieldValues.title ?? fieldValues.requestTitle ?? '',
      'request.businessUnit': businessUnitDisplayName(businessUnit),
      'request.remarks': values.remarks ?? fieldValues.remarks ?? '',
      'requester.name': snapshot.requester?.fullName ?? instance.requesterName ?? '',
      'requester.number': snapshot.requester?.employeeNumber ?? instance.requesterNumber ?? '',
      'level.name': values.levelName ?? '',
      'task.assignee': values.assignee ?? '',
      'task.dueAt': fmt(values.dueAt),
      'action.name': values.actionName ?? '',
      'action.actor': values.actorName ?? '',
      'action.comment': values.comment ?? '',
      'rfi.question': values.question ?? '',
      'rfi.answer': values.answer ?? '',
    },
    fields: displayFields,
    links: {
      task: base ? `${base}/workflow-manager-v2/requests/${instance.instanceId}` : '',
      form: base && formLink ? `${base}${formLink}` : '',
    },
    lines: snapshot.lines ?? [],
    history,
  };
}

/** The requester as an e-mail recipient (account, or employee number from the snapshot). */
export const requesterPeople = (instance) =>
  instance.requesterUserId
    ? [{ userId: instance.requesterUserId }]
    : instance.snapshot?.requester?.employeeNumber
      ? [{ employeeNumber: instance.snapshot.requester.employeeNumber }]
      : [];

/**
 * Queues "task assigned" for every new task of a level that just started and "FYI" for its
 * information-only recipients. `accounts.findAccount` gives holders' names for the text.
 */
export async function notifyLevelStarted(
  c,
  mailer,
  // Every message of the level renders the same template and history: `memo` reads them once.
  { instance, stage, tasks, fyi = [], accounts, memo = new Map() },
) {
  const ids = [];
  for (const task of tasks) {
    const holder = await accounts.findAccount(c, task.holderUserId);
    ids.push(
      ...(await mailer.enqueue(c, {
        memo,
        instance,
        event: 'TASK_ASSIGNED',
        key: `task:${task.taskId}:assigned`,
        people: {
          TASK_ASSIGNEES: [{ userId: task.holderUserId, email: holder?.email ?? null }],
          REQUESTER: requesterPeople(instance),
        },
        values: { levelName: stage.levelName, assignee: holder?.fullName ?? '', dueAt: task.dueAt },
      })),
    );
  }
  if (fyi.length) {
    ids.push(
      ...(await mailer.enqueue(c, {
        memo,
        instance,
        event: 'FYI',
        key: `stage:${stage.stageId}:fyi`,
        people: { FYI_RECIPIENTS: fyi, REQUESTER: requesterPeople(instance) },
        values: { levelName: stage.levelName },
      })),
    );
  }
  return ids;
}

/**
 * Queues the final e-mail of a request (APPROVED / REJECTED / RETURNED). `copyTo`: mailboxes that
 * get their own copy besides the template's recipients.
 */
export async function notifyFinished(
  c,
  mailer,
  { instance, event, stage, actor, comment, tasks, copyTo = [] },
) {
  return mailer.enqueue(c, {
    instance,
    event,
    copyTo,
    key: `request:${instance.instanceId}:${event}:${stage.stageId}`,
    people: {
      REQUESTER: requesterPeople(instance),
      ACTOR: [{ userId: actor.userId }],
      PRIOR_APPROVERS: tasks
        .filter((t) => t.outcome === 'APPROVED')
        .map((t) => ({ userId: t.completedBy ?? t.holderUserId })),
    },
    values: {
      levelName: stage.levelName,
      actionName: {
        APPROVED: 'Approved',
        REJECTED: 'Rejected',
        RETURNED: 'Returned for correction',
      }[event],
      actorName: actor.name ?? '',
      comment: comment ?? '',
      status: event,
    },
  });
}

export function createMailer({
  repository,
  templates,
  resolver,
  delivery,
  linkBase = null,
  withTransaction,
  logger,
  clock = () => new Date(),
  // true: send() returns at once and the e-mails go out after the response (the step never
  // waits for the mail server); false (tests): send() waits for the outcome.
  background = false,
  // Published template versions read once per process (publishedCache.js); null reads each time.
  publishedCache = null,
}) {
  /** Reads `load()` once per memo (one step's messages), or every time without a memo. */
  const once = (memo, key, load) => {
    if (!memo) return load();
    if (!memo.has(key)) memo.set(key, load());
    return memo.get(key);
  };

  async function addressesOf(c, people) {
    const out = [];
    // Accounts' addresses in one round trip when the repository can (prior approvers, holders…).
    const userIds = [
      ...new Set((people ?? []).filter((p) => !p.email && p.userId).map((p) => p.userId)),
    ];
    const known =
      userIds.length > 1 && typeof templates.userEmails === 'function'
        ? await templates.userEmails(c, userIds)
        : null;
    for (const p of people ?? []) {
      let email = p.email ?? null;
      if (!email && p.userId)
        email = known
          ? (known.get(String(p.userId)) ?? null)
          : await templates.userEmail(c, p.userId);
      if (!email && p.employeeNumber) {
        const found = await resolver.resolvePeople(
          c,
          [{ type: 'EMPLOYEE', employeeNumber: p.employeeNumber }],
          { values: {}, fields: [] },
        );
        email = found.people[0]?.email ?? null;
      }
      if (email && /^[^\s@]+@[^\s@]+$/.test(email.trim())) out.push(email.trim().toLowerCase());
    }
    return out;
  }

  /**
   * Queues the event's e-mail inside the caller's transaction.
   * @param {object} p
   * @param {object} p.instance  the request (findRequest shape, with snapshot)
   * @param {string} p.event     template event (TASK_ASSIGNED, APPROVED, …)
   * @param {string} p.key       unique key of this occurrence (e.g. task:12:assigned)
   * @param {object} p.people    context recipients: { REQUESTER: [{userId|employeeNumber|email}], … }
   * @param {string[]} [p.copyTo] mailboxes that get a copy besides the template's recipients
   * @param {object} p.values    context values (levelName, assignee, dueAt, actionName, …)
   * @returns {Promise<string[]>} the queued outbox ids
   */
  async function enqueue(c, params) {
    const ids = [];
    try {
      await build(c, params, ids);
    } catch (error) {
      // A message that cannot be prepared (template, recipients, addresses) never undoes or fails
      // the step it belongs to: the step commits, and the problem is recorded for administrators
      // in the same transaction. Rows already queued for other addresses are still sent.
      await recordUnprepared(c, params, error);
    }
    return ids;
  }

  async function recordUnprepared(c, { instance, event, key }, error) {
    const reason = String(error?.code ?? error?.name ?? 'ERROR').slice(0, 80);
    logger.error(
      { err: error, instanceId: instance?.instanceId, event },
      'Workflow V2 e-mail could not be prepared',
    );
    if (!instance?.formId || typeof repository.insertException !== 'function') return;
    try {
      await repository.insertException(c, {
        formId: instance.formId,
        instanceId: instance.instanceId,
        eventCode: event,
        errorCode: 'EMAIL_NOT_PREPARED',
        message: `The "${event}" e-mail could not be prepared (${reason}). The step itself was saved; check the e-mail template and its recipients.`,
        detail: { key, reason },
      });
    } catch (failure) {
      logger.error({ err: failure, event }, 'Workflow V2 e-mail problem not recorded');
    }
  }

  /** The active global template of an event, as published now; null when it has none. */
  async function globalTemplate(c, event, memo) {
    if (publishedCache && templates.findGlobalVersions) {
      const versions = await once(memo, 'globals', () => templates.findGlobalVersions(c));
      const chosen = versions.get(event);
      if (!chosen) return null;
      const id = chosen.templateVersionId;
      return publishedVersion(publishedCache, `template:${id}`, () => templates.findVersion(c, id));
    }
    return templates.findGlobalByEvent
      ? once(memo, `global:${event}`, () => templates.findGlobalByEvent(c, event))
      : null;
  }

  async function build(
    c,
    { instance, event, key, people = {}, values = {}, memo = null, copyTo = [] },
    ids,
  ) {
    const overrideSet = new Set(instance.snapshot?.emailOverrides ?? []);
    const globalTpl = overrideSet.has(event) ? null : await globalTemplate(c, event, memo);
    const pin = instance.snapshot?.emails?.[event];
    let version = globalTpl;
    let templateVersionId = globalTpl?.templateVersionId ?? null;
    if (!version) {
      if (!pin?.templateVersionId) return;
      version = await publishedVersion(publishedCache, `template:${pin.templateVersionId}`, () =>
        templates.findVersion(c, pin.templateVersionId),
      );
      if (!version) return;
      templateVersionId = pin.templateVersionId;
    }
    // History is a best-effort enrichment: a missing log must never block the email.
    let history = [];
    try {
      const actions = await once(memo, `history:${instance.instanceId}`, () =>
        repository.listActions(c, instance.instanceId),
      );
      if (actions.length)
        history = [
          {
            label: 'Approval history',
            columns: ['When', 'Who', 'Action', 'Comment'],
            rows: actions
              .slice(-5)
              .map((action) => [
                fmt(action.actedAt),
                action.actorName ?? action.toName ?? '',
                action.actionCode ?? '',
                action.comment ?? '',
              ]),
          },
        ];
    } catch {
      // The message still renders with the other request values.
    }
    const message = renderTemplate(
      version.config,
      runtimeContext(instance, values, linkBase, history, event),
      { eventCode: event },
    );
    const recipients = copyTo.map((email) => ({ email }));
    for (const list of ['to', 'cc', 'bcc']) {
      for (const rule of version.config.recipients?.[list] ?? []) {
        if (rule.type === 'CONTEXT') recipients.push(...(people[rule.who] ?? []));
        else
          recipients.push(
            ...(
              await resolver.resolvePeople(c, [rule], {
                values: instance.snapshot?.values ?? {},
                fields: [],
                scopeValue: instance.snapshot?.scopeValue ?? null,
              })
            ).people,
          );
      }
    }
    const at = clock().toISOString();
    const addresses = [...new Set(await addressesOf(c, recipients))];
    const queue = async (address) => {
      try {
        return [
          await repository.insertOutbox(c, {
            instanceId: instance.instanceId,
            eventCode: event,
            templateVersionId,
            dedupeKey: `${key}:${address}`,
            to: [address],
            subject: message.subject,
            text: message.text,
            html: message.html,
            at,
          }),
        ];
      } catch (error) {
        if (!isUniqueViolation(error)) throw error; // already queued by an earlier, identical step
        return [];
      }
    };
    // Together: one round trip however many people are told.
    const queued = await Promise.allSettled(addresses.map(queue));
    ids.push(...queued.flatMap((result) => result.value ?? []));
    const failed = queued.find((result) => result.status === 'rejected');
    if (failed) throw failed.reason;
  }

  /** Sends queued e-mails after commit. Never throws: failures stay on the row for a retry. */
  async function dispatch(ids) {
    const result = { sent: 0, failed: 0 };
    for (const outboxId of ids ?? []) {
      try {
        const row = await withTransaction(POOLS.LOW, async (c) => {
          const found = await repository.findOutbox(c, outboxId);
          if (!found || !['PENDING', 'FAILED'].includes(found.status)) return null;
          return (await repository.claimOutbox(c, outboxId, {
            rowVersion: found.rowVersion,
            at: clock().toISOString(),
          }))
            ? found
            : null;
        });
        if (!row) continue;
        let status = 'SENT';
        let error = null;
        try {
          await delivery.deliverWorkflowMessage({
            to: row.to[0],
            subject: row.subject,
            text: row.text,
            html: row.html,
          });
        } catch (failure) {
          status = 'FAILED';
          error = failure.reason ?? 'DELIVERY_FAILED';
        }
        const ended = await withTransaction(POOLS.LOW, (c) =>
          repository.markOutbox(c, outboxId, { status, error, at: clock().toISOString() }),
        );
        if (ended === false)
          logger.warn(
            { outboxId, status },
            'Workflow V2 e-mail attempt ended after it was queued again',
          );
        result[status === 'SENT' ? 'sent' : 'failed'] += 1;
      } catch (failure) {
        result.failed += 1;
        logger.error({ err: failure, outboxId }, 'Workflow V2 e-mail not processed');
      }
    }
    if (result.failed)
      logger.warn({ ...result }, 'Workflow V2 e-mails failed; they are retried automatically');
    return result;
  }

  /** Sends the step's queued e-mails after it committed; never fails or delays the step. */
  function send(ids) {
    if (!ids?.length) return Promise.resolve({ sent: 0, failed: 0 });
    const work = dispatch(ids).catch((failure) => {
      logger.error({ err: failure }, 'Workflow V2 e-mails not processed');
      return { sent: 0, failed: ids.length };
    });
    return background ? Promise.resolve(null) : work;
  }

  return { enqueue, dispatch, send };
}
