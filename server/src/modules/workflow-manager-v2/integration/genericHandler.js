import * as defaultForms from '../forms/forms.repository.js';
import * as defaultDictionary from '../mapping/dictionary.repository.js';
import * as defaultMappings from '../mapping/mapping.repository.js';
import { OWNER } from '../mapping/mappingModel.js';
import { recordKeyFromParams } from '../runtime/recordWorkflow.service.js';
import * as defaultRuntime from '../runtime/runtime.repository.js';
import { canonicalKey } from '../runtime/submissionModel.js';

/*
 * Generic form connection — lets any registered form run on Workflow Manager V2 without code.
 *
 * A form whose module registers its own handler (integration/formHandlers.js) keeps it: that is
 * the way for forms whose approval must do more than set a status (create an employee, post to
 * finance, ...). Every other form is served by this handler, built from the form's PUBLISHED
 * data mapping:
 *
 *   applyStatus  writes the mapped status column of the mapped main TABLE, for exactly this
 *                record key, with the stored value the mapping gives the outcome. Identifiers
 *                come only from the published mapping (validated against the dictionary) and
 *                pass assertIdentifier again; values and keys are bound. Exactly one row must
 *                change, or the step is refused and rolled back.
 *   canView      the requester and everyone who took part in the record's approval (task
 *                holders, original approvers, substitutes, FYI and information recipients).
 *
 * Outcomes the form has no own value for: Returned and Cancelled fall back to the Draft value
 * (the requester corrects the record and submits again), as the legacy forms do. Withdrawn
 * (the requester pulled the request back) always makes the record editable again: its own value
 * if the mapping has one, else Draft, else the Returned value — never a Cancelled value.
 */
export const STATUS_FALLBACK = Object.freeze({ RETURNED: 'DRAFT', CANCELLED: 'DRAFT' });
export const WRITTEN_OUTCOMES = Object.freeze([
  'IN_PROCESS',
  'APPROVED',
  'REJECTED',
  'RETURNED',
  'CANCELLED',
]);

/** The stored value for a workflow outcome under the mapping's status rule, or null. */
export function storedStatusFor(status, outcome) {
  const values = status?.values ?? {};
  if (outcome === 'WITHDRAWN') return values.WITHDRAWN || values.DRAFT || values.RETURNED || null;
  return values[outcome] || (STATUS_FALLBACK[outcome] && values[STATUS_FALLBACK[outcome]]) || null;
}

/**
 * Why the generic connection cannot drive this form yet (empty when it can), from its published
 * mapping and the dictionary entry of the mapped main object.
 *   MAPPING_NOT_PUBLISHED      no published data mapping
 *   STATUS_TARGET_NOT_TABLE    the main object is a view (its status cannot be written)
 *   STATUS_VALUE_MISSING       an outcome has no stored value (nor a Draft value to fall back to)
 *
 * With `form` (and the form's RBAC actions) it also checks that the form PAGE can offer
 * "Submit for approval" (runtime/recordWorkflow.service.js), so a form never goes live without it:
 *   NO_DETAIL_ROUTE            no form page route registered: no page can show the button
 *   ROUTE_KEY_MISMATCH         the page route's parameters cannot supply the mapped record key
 *   KEY_INCLUDES_STATUS        the record key contains the status column (it changes in approval)
 *   NO_FORM_PERMISSION         no MODULE.FORM_CODE permission with VIEW and UPDATE: nobody may
 *                              see or submit the record (the form code must be its RBAC resource)
 */
export function genericBlockers(
  mapping,
  mainObject,
  { form = null, permissionActions = null } = {},
) {
  if (!mapping) return ['MAPPING_NOT_PUBLISHED'];
  const blockers = [];
  if (!mainObject || mainObject.objectType !== 'TABLE') blockers.push('STATUS_TARGET_NOT_TABLE');
  if (WRITTEN_OUTCOMES.some((outcome) => !storedStatusFor(mapping.config.status, outcome))) {
    blockers.push('STATUS_VALUE_MISSING');
  }
  const keyColumns = mapping.config.main.key ?? [];
  if (keyColumns.includes(mapping.config.status?.column)) blockers.push('KEY_INCLUDES_STATUS');
  if (form) {
    const params = routeParams(form.detailRoute);
    if (!params.length) blockers.push('NO_DETAIL_ROUTE');
    else if (!recordKeyFromParams(keyColumns, Object.fromEntries(params.map((p) => [p, '1'])))) {
      blockers.push('ROUTE_KEY_MISMATCH');
    }
  }
  if (permissionActions && !['VIEW', 'UPDATE'].every((a) => permissionActions.includes(a))) {
    blockers.push('NO_FORM_PERMISSION');
  }
  return blockers;
}

/** Parameter names of a detail route such as /hr/sick-leave/:leaveId. */
function routeParams(detailRoute) {
  return String(detailRoute ?? '')
    .split('/')
    .filter((segment) => segment.startsWith(':') && segment.length > 1)
    .map((segment) => segment.slice(1));
}

/** What the generic connection will write, in words for the Go live confirmation. */
export function genericTarget(mapping) {
  if (!mapping) return null;
  const { main, status } = mapping.config;
  return {
    object: main.object,
    column: status.column,
    values: Object.fromEntries(
      WRITTEN_OUTCOMES.map((outcome) => [outcome, storedStatusFor(status, outcome)]),
    ),
  };
}

/**
 * `(formCode) => handler` for forms without their own handler. Repositories default to the
 * application's; tests pass fakes.
 */
export function createGenericHandlers({
  forms = defaultForms,
  mappings = defaultMappings,
  dictionary = defaultDictionary,
  runtime = defaultRuntime,
} = {}) {
  async function publishedMappingOf(connection, formCode) {
    const form = await forms.findFormByCode(connection, formCode);
    if (!form) throw new Error(`Form ${formCode} is not registered.`);
    const mapping = await mappings.findPublishedMapping(connection, form.formId);
    if (!mapping) throw new Error(`Form ${formCode} has no published data mapping.`);
    return { form, mapping };
  }

  return (formCode) =>
    Object.freeze({
      formCode,
      generic: true,
      async canView(connection, { userId, recordKey }) {
        if (userId === null || userId === undefined) return false;
        const { form, mapping } = await publishedMappingOf(connection, formCode);
        const key = canonicalKey(mapping.config.main.key, recordKey);
        if (key.error) return false;
        return runtime.isRecordParticipant(connection, {
          formId: form.formId,
          keyHash: key.hash,
          userId: String(userId),
        });
      },
      async applyStatus(connection, { recordKey, status }) {
        const { mapping } = await publishedMappingOf(connection, formCode);
        const value = storedStatusFor(mapping.config.status, status);
        if (!value) throw new Error(`The mapping has no stored value for ${status}.`);
        const key = canonicalKey(mapping.config.main.key, recordKey);
        if (key.error) throw new Error(key.error);
        const changed = await dictionary.updateStatus(connection, {
          owner: OWNER,
          object: mapping.config.main.object,
          column: mapping.config.status.column,
          value,
          key: key.key,
        });
        if (changed !== 1) {
          throw new Error(
            changed ? 'More than one record has this key.' : 'The record was not found.',
          );
        }
      },
    });
}
