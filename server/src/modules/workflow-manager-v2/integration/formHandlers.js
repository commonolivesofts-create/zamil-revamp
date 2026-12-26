import { nextStage } from '../runtime/decisionModel.js';

/*
 * Form handler registry — the integration contract between Workflow Manager V2 and a business
 * form module. A form team registers one handler per form code when its approval must do more
 * than set a status (see docs/workflow-manager-v2/guides/08-FORM-INTEGRATION.md). Every other
 * form runs on the generic connection (integration/genericHandler.js), which writes only the
 * status column its published data mapping names; `resolveHandler` picks between the two.
 *
 * Handler shape:
 *   {
 *     formCode: 'PERSONNEL_REQUISITION',
 *     // Is this user allowed to open this record under the form's own record/organization rules?
 *     // `employeeNumber` is the user's (null when unknown).
 *     canView: async (connection, { userId, employeeNumber, recordKey }) => boolean,
 *     // Apply a workflow outcome to the form's own status (inside V2's transaction).
 *     // status is one of IN_PROCESS, APPROVED, REJECTED, RETURNED, CANCELLED, WITHDRAWN.
 *     // WITHDRAWN (the requester pulled the request back) must make the record editable again
 *     // (its Draft value), whatever value the form keeps for an administrator's CANCELLED.
 *     // `actorEmployeeNumber` saves a look-up; it is null where V2 does not know it.
 *     // `comment` is the reason given with a decision, withdrawal or cancellation, else null.
 *     applyStatus: async (connection,
 *       { recordKey, status, actorUserId, actorEmployeeNumber, cycleNo, instanceId, comment }) => void,
 *     // Optional. A level has just started, in the same transaction: at submission after
 *     // IN_PROCESS was applied, and when a decision starts the next level. `isLast`: no level
 *     // follows it. `approverUserIds`: the approvers the level names, before any delegation.
 *     // Like applyStatus, an error undoes the whole step.
 *     onLevelStarted: async (connection, { recordKey, instanceId, cycleNo, levelId, levelName,
 *       isLast, approverUserIds, actorUserId, actorEmployeeNumber }) => void,
 *     // Optional. An approver asked a question (`open: true`), or it was answered or withdrawn
 *     // (`open: false`), in the same transaction; an error undoes the step. `toRequester`: the
 *     // requester was asked. A form may let them correct the record while the question is open.
 *     // An open question also ends without this call when the request is withdrawn or cancelled.
 *     onInformation: async (connection, { recordKey, instanceId, open, toRequester, answered,
 *       comment, actorUserId, actorEmployeeNumber }) => void,
 *     // Optional. Where the user must decide the step they hold now, when that is not the request
 *     // page (an audit with its own page): an in-app path, else null.
 *     decisionPage: async (connection, { userId, employeeNumber, recordKey }) => string | null,
 *     // Optional: refuse an approver's decision on the form's own rules. Called inside V2's
 *     // transaction after V2's own checks and before anything is written; action is APPROVE or
 *     // REJECT. Throw an AppError to refuse: the approver sees it and nothing is saved.
 *     beforeDecision: async (connection, { recordKey, stageNo, action, actorUserId }) => void,
 *     // Optional: mailboxes (from configuration) that also get the final APPROVED e-mail, besides
 *     // the recipients of its template.
 *     approvedCopyTo: ['team@example.com'],
 *   }
 *
 * Runtime execution is switched on per form (Go live) only when its handler — its own, or the
 * generic connection with a writable status column — can drive it, and the administrator
 * confirms that no other engine owns the form (single-engine rule, acceptance ISO-02).
 */
export const FORM_STATUSES = Object.freeze([
  'IN_PROCESS',
  'APPROVED',
  'REJECTED',
  'RETURNED',
  'CANCELLED',
  'WITHDRAWN',
]);

export function createFormHandlerRegistry(initial = []) {
  const handlers = new Map();

  function register(handler) {
    if (
      !handler ||
      typeof handler.formCode !== 'string' ||
      !/^[A-Z][A-Z0-9_]*$/.test(handler.formCode)
    ) {
      throw new TypeError('A form handler needs an upper-case formCode.');
    }
    if (typeof handler.canView !== 'function' || typeof handler.applyStatus !== 'function') {
      throw new TypeError(
        `Form handler ${handler.formCode} must implement canView and applyStatus.`,
      );
    }
    for (const hook of ['onLevelStarted', 'onInformation', 'decisionPage', 'beforeDecision']) {
      if (handler[hook] !== undefined && typeof handler[hook] !== 'function') {
        throw new TypeError(`Form handler ${handler.formCode}: ${hook} must be a function.`);
      }
    }
    if (
      handler.approvedCopyTo !== undefined &&
      !(
        Array.isArray(handler.approvedCopyTo) &&
        handler.approvedCopyTo.every((address) => typeof address === 'string')
      )
    ) {
      throw new TypeError(`Form handler ${handler.formCode}: approvedCopyTo must list addresses.`);
    }
    if (handlers.has(handler.formCode)) {
      throw new Error(`A form handler for ${handler.formCode} is already registered.`);
    }
    handlers.set(handler.formCode, Object.freeze({ ...handler }));
  }

  for (const handler of initial) register(handler);

  return Object.freeze({
    register,
    get: (formCode) => handlers.get(formCode) ?? null,
    has: (formCode) => handlers.has(formCode),
    codes: () => [...handlers.keys()].sort(),
  });
}

/**
 * The application's registry. Form modules add their handler here when they integrate with V2;
 * it is intentionally empty until a form team wires a form.
 */
export const formHandlerRegistry = createFormHandlerRegistry([]);

/** Tells a form that one of its levels started (the optional `onLevelStarted` hook). */
export async function levelStarted(
  c,
  handler,
  { recordKey, instance, stages, stage, tasks, actorUserId, actorEmployeeNumber = null },
) {
  await handler?.onLevelStarted?.(c, {
    recordKey,
    instanceId: instance.instanceId,
    cycleNo: instance.cycleNo,
    levelId: stage.levelId,
    levelName: stage.levelName,
    // Skipped levels after this one do not count: nobody decides after it.
    isLast: nextStage(stages, stage.stageNo) === null,
    approverUserIds: [...new Set(tasks.map((task) => task.originalUserId))],
    actorUserId,
    actorEmployeeNumber,
  });
}

/**
 * The handler that drives a form: the one its module registered, otherwise the generic
 * connection (`generic`: formCode => handler), or null when there is neither.
 */
export function resolveHandler(handlers, generic, formCode) {
  return handlers.get(formCode) ?? (generic ? generic(formCode) : null);
}
