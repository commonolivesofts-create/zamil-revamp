/*
 * Form handler registry — the integration contract between Workflow Manager V2 and a business
 * form module. A form team registers exactly one handler per form code when it wires its form to
 * V2 (see docs/workflow-manager-v2/guides/06-FORM-INTEGRATION.md). V2 never writes business
 * tables itself: every source-status change goes through the form's own handler.
 *
 * Handler shape:
 *   {
 *     formCode: 'PERSONNEL_REQUISITION',
 *     // Is this user allowed to open this record under the form's own record/organization rules?
 *     canView: async (connection, { userId, recordKey }) => boolean,
 *     // Apply a workflow outcome to the form's own status (inside V2's transaction).
 *     // status is one of IN_PROCESS, APPROVED, REJECTED, RETURNED, CANCELLED.
 *     applyStatus: async (connection, { recordKey, status, actorUserId, cycleNo }) => void,
 *   }
 *
 * Runtime execution for a form can be switched on only while a handler is registered, so a form
 * that is not wired in code can never be driven by V2 — and a form wired to another engine is
 * never registered here (single-engine rule, acceptance ISO-02).
 */
export const FORM_STATUSES = Object.freeze([
  'IN_PROCESS',
  'APPROVED',
  'REJECTED',
  'RETURNED',
  'CANCELLED',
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
