/*
 * Decision rules (E2) as pure functions: whether an actor may take an action on a task, what a
 * level's outcome is after a decision, which level comes next, and the link to the form record.
 * The service applies them under row locks on the request (one decision at a time per request).
 */
const HOUR = 3600000;

/** Actions decided in the approvals portal (transfers are E3, requests for information E4). */
export const DECISIONS = Object.freeze(['APPROVE', 'REJECT', 'RETURN']);
export const OUTCOME_OF = Object.freeze({
  APPROVE: 'APPROVED',
  REJECT: 'REJECTED',
  RETURN: 'RETURNED',
});

/**
 * Whether this person is the requester of a request whose level keeps them out
 * (`excludeRequester`). The number also counts: the requester may have had no account when the
 * request was submitted.
 */
export const isExcludedRequester = (design, instance, { userId, employeeNumber = null }) =>
  Boolean(design?.excludeRequester) &&
  ((Boolean(userId) && userId === instance.requesterUserId) ||
    (Boolean(employeeNumber) && employeeNumber === instance.requesterNumber));

/** What is refused to them, by whichever way the task would reach them. */
export const OWN_REQUEST = Object.freeze({
  code: 'OWN_REQUEST',
  message: 'Nobody can approve their own request at this level.',
});

/**
 * Why the actor may not take this action now, or null.
 * @param {object} p
 * @param {object} p.task      the locked task row
 * @param {object} p.design    the level design of the pinned workflow version
 */
export function decisionRefusal({
  task,
  instance,
  actorUserId,
  actorNumber = null,
  action,
  comment,
  design,
  openRfi,
  rowVersion,
}) {
  if (instance.status !== 'IN_PROCESS') {
    return { code: 'REQUEST_CLOSED', message: 'This request is no longer in approval.' };
  }
  if (task.status !== 'OPEN')
    return { code: 'TASK_CLOSED', message: 'This task has already been completed.' };
  if (task.holderUserId !== actorUserId) {
    return {
      code: 'NOT_YOUR_TASK',
      message: 'Only the current holder of this task can act on it.',
    };
  }
  if (isExcludedRequester(design, instance, { userId: actorUserId, employeeNumber: actorNumber })) {
    return OWN_REQUEST;
  }
  if (rowVersion !== undefined && task.rowVersion !== rowVersion) return { code: 'STALE_RECORD' };
  if (
    !DECISIONS.includes(action) ||
    !task.allowedActions.includes(action) ||
    !design.actions.includes(action)
  ) {
    return { code: 'ACTION_NOT_ALLOWED', message: 'This action is not available on this task.' };
  }
  if (openRfi) {
    return {
      code: 'WAITING_FOR_INFORMATION',
      message: 'A request for information is open; decide once it has been answered.',
    };
  }
  if ((design.commentRequired ?? []).includes(action) && !comment?.trim()) {
    return { code: 'COMMENT_REQUIRED', message: 'A comment is required for this action.' };
  }
  return null;
}

/**
 * The level's outcome given all its tasks (with the new decision applied), or null while undecided.
 * Tasks closed without a vote (outcome CLOSED / FORWARDED / REASSIGNED) do not count.
 */
export function stageOutcome({ mode, quorum, rejectionPolicy = 'FIRST_REJECTION' }, tasks) {
  const voting = tasks.filter(
    (t) => t.status === 'OPEN' || ['APPROVED', 'REJECTED'].includes(t.outcome),
  );
  const approvals = voting.filter((t) => t.outcome === 'APPROVED').length;
  const rejections = voting.filter((t) => t.outcome === 'REJECTED').length;
  const open = voting.filter((t) => t.status === 'OPEN').length;
  const needed = mode === 'ALL' ? voting.length : mode === 'QUORUM' ? quorum : 1;
  if (approvals >= needed) return 'APPROVED';
  if (rejectionPolicy === 'FIRST_REJECTION' && rejections > 0) return 'REJECTED';
  if (approvals + open < needed) return 'REJECTED';
  return null;
}

/** The next level waiting to start after `stageNo` (skipped levels are passed over). */
export const nextStage = (stages, stageNo) =>
  stages
    .filter((s) => s.stageNo > stageNo && s.status === 'PENDING')
    .sort((a, b) => a.stageNo - b.stageNo)[0] ?? null;

/** Tasks and FYI of a level being activated, from the people resolved at submission. */
export function activation(design, snapshotLevel, at) {
  const sla = design.sla ?? {};
  const later = (hours) => (hours ? new Date(at.getTime() + hours * HOUR).toISOString() : null);
  return {
    tasks: snapshotLevel.approvers.map((p) => ({
      originalUserId: p.userId,
      originalNumber: p.employeeNumber,
      holderUserId: p.userId,
      allowedActions: [...design.actions],
      dueAt: later(sla.dueHours),
      nextReminderAt: later(sla.reminderEveryHours),
      escalateAt: later(sla.escalateAfterHours),
    })),
    fyi: [...new Map(snapshotLevel.fyi.map((p) => [p.employeeNumber, p])).values()].map((p) => ({
      userId: p.userId ?? null,
      employeeNumber: p.employeeNumber,
    })),
  };
}

/**
 * Link to the record in its own form: the form's detail route with its single ":parameter"
 * replaced by the record key (null when the route or key does not allow it).
 */
export function recordLink(detailRoute, recordKey) {
  if (!detailRoute || !recordKey) return null;
  const params = detailRoute.match(/:[A-Za-z][A-Za-z0-9]*/g) ?? [];
  const values = Object.values(recordKey);
  if (params.length !== 1 || values.length !== 1) return params.length ? null : detailRoute;
  return detailRoute.replace(params[0], encodeURIComponent(values[0]));
}

/** Task transfers (E3): Forward by the holder; Reassign by the holder or an administrator. */
export const TRANSFERS = Object.freeze(['FORWARD', 'REASSIGN']);
export const TRANSFER_OUTCOME = Object.freeze({ FORWARD: 'FORWARDED', REASSIGN: 'REASSIGNED' });

/**
 * Why this transfer may not happen now, or null. An administrator (`asAdmin`) may reassign any
 * open task (for example when the approver left); everyone else must hold the task and the level
 * must allow the transfer. A task waiting for requested information is never transferred.
 */
export function transferRefusal({
  task,
  instance,
  actorUserId,
  kind,
  comment,
  design,
  openRfi,
  rowVersion,
  toUserId,
  toNumber = null,
  asAdmin = false,
}) {
  if (instance.status !== 'IN_PROCESS') {
    return { code: 'REQUEST_CLOSED', message: 'This request is no longer in approval.' };
  }
  if (task.status !== 'OPEN')
    return { code: 'TASK_CLOSED', message: 'This task has already been completed.' };
  const admin = asAdmin && kind === 'REASSIGN';
  if (!admin && task.holderUserId !== actorUserId) {
    return {
      code: 'NOT_YOUR_TASK',
      message: 'Only the current holder of this task can pass it on.',
    };
  }
  if (rowVersion !== undefined && task.rowVersion !== rowVersion) return { code: 'STALE_RECORD' };
  if (
    !TRANSFERS.includes(kind) ||
    (!admin && (!task.allowedActions.includes(kind) || !design.actions.includes(kind)))
  ) {
    return { code: 'ACTION_NOT_ALLOWED', message: 'This action is not available on this task.' };
  }
  if (toUserId === task.holderUserId) {
    return { code: 'SAME_HOLDER', message: 'The task is already with this person.' };
  }
  if (isExcludedRequester(design, instance, { userId: toUserId, employeeNumber: toNumber })) {
    return OWN_REQUEST;
  }
  if (openRfi) {
    return {
      code: 'WAITING_FOR_INFORMATION',
      message:
        'A request for information is open; the task cannot be passed on until it is answered.',
    };
  }
  if ((admin || (design.commentRequired ?? []).includes(kind)) && !comment?.trim()) {
    return { code: 'COMMENT_REQUIRED', message: 'A comment is required for this action.' };
  }
  return null;
}

/** Requests for information (E4). */
export const MAX_QUESTION = 4000;

/** Why the holder may not ask for information now, or null. */
export function rfiRefusal({
  task,
  instance,
  actorUserId,
  design,
  openRfi,
  toUserId,
  question,
  rowVersion,
}) {
  if (instance.status !== 'IN_PROCESS') {
    return { code: 'REQUEST_CLOSED', message: 'This request is no longer in approval.' };
  }
  if (task.status !== 'OPEN')
    return { code: 'TASK_CLOSED', message: 'This task has already been completed.' };
  if (task.holderUserId !== actorUserId) {
    return {
      code: 'NOT_YOUR_TASK',
      message: 'Only the current holder of this task can ask for information.',
    };
  }
  if (rowVersion !== undefined && task.rowVersion !== rowVersion) return { code: 'STALE_RECORD' };
  if (!task.allowedActions.includes('RFI') || !design.actions.includes('RFI')) {
    return {
      code: 'ACTION_NOT_ALLOWED',
      message: 'Requesting information is not available on this task.',
    };
  }
  if (openRfi) {
    return {
      code: 'RFI_ALREADY_OPEN',
      message: 'A request for information is already open on this request.',
    };
  }
  if (toUserId === actorUserId) {
    return { code: 'ASK_SOMEONE_ELSE', message: 'Ask someone other than yourself.' };
  }
  if (!question?.trim()) return { code: 'QUESTION_REQUIRED', message: 'Write the question.' };
  return null;
}

/** Why this user may not answer / withdraw the request for information now, or null. */
export function rfiAnswerRefusal({ rfi, actorUserId, answer, rowVersion }) {
  if (rfi.status !== 'OPEN')
    return { code: 'RFI_CLOSED', message: 'This request for information is already closed.' };
  if (rfi.askedToUserId !== actorUserId) {
    return { code: 'NOT_ASKED', message: 'Only the person who was asked can answer.' };
  }
  if (rowVersion !== undefined && rfi.rowVersion !== rowVersion) return { code: 'STALE_RECORD' };
  if (!answer?.trim()) return { code: 'ANSWER_REQUIRED', message: 'Write the answer.' };
  return null;
}

export function rfiCancelRefusal({ rfi, actorUserId, asAdmin, rowVersion }) {
  if (rfi.status !== 'OPEN')
    return { code: 'RFI_CLOSED', message: 'This request for information is already closed.' };
  if (rfi.askedByUserId !== actorUserId && !asAdmin) {
    return { code: 'NOT_ASKER', message: 'Only the approver who asked can withdraw the question.' };
  }
  if (rowVersion !== undefined && rfi.rowVersion !== rowVersion) return { code: 'STALE_RECORD' };
  return null;
}
