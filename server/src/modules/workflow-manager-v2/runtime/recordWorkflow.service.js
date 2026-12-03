import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../database/oracle.js';
import { AppError } from '../../../shared/errors/AppError.js';
import * as defaultForms from '../forms/forms.repository.js';
import { formHandlerRegistry } from '../integration/formHandlers.js';
import * as defaultDictionary from '../mapping/dictionary.repository.js';
import * as defaultMappings from '../mapping/mapping.repository.js';
import { OWNER } from '../mapping/mappingModel.js';
import { canonicalKey } from './submissionModel.js';

/*
 * Record workflow — lets EVERY form page offer "Submit for approval" without form code.
 *
 * The shared form shell sends its own page path. The live form whose registered detail route
 * matches it (e.g. /hr/recruitment/interview/:assessmentId) and the route parameter give the
 * record key; the form's published data mapping gives the status column and its values. So a
 * form works on Workflow Manager V2 as soon as it is registered, mapped, has a published workflow
 * and is live. Forms that are not live (no workflow, switched off) are never matched: their pages
 * show nothing and behave exactly as before.
 *
 * Forms whose module registered its own handler (personal requisitions) keep their own submit
 * button and are not served here.
 *
 * Access: the form's own RBAC resource (form module + form code): VIEW to see the approval
 * state, UPDATE to submit.
 */
const MAX_LIVE_FORMS = 500;

/** Route params of `path` under a detail-route pattern like /a/b/:id, or null. */
export function matchRoute(pattern, path) {
  const split = (value) =>
    String(value ?? '')
      .split('/')
      .filter(Boolean);
  const want = split(pattern);
  const got = split(path);
  if (!want.length || want.length !== got.length) return null;
  const params = {};
  for (let i = 0; i < want.length; i += 1) {
    let segment;
    try {
      segment = decodeURIComponent(got[i]);
    } catch {
      return null;
    }
    if (want[i].startsWith(':')) {
      if (!segment.trim()) return null;
      params[want[i].slice(1)] = segment;
    } else if (want[i].toLowerCase() !== segment.toLowerCase()) {
      return null;
    }
  }
  return params;
}

/** The new-record page of a detail route: /a/b/:id → /a/b (null when it has no parameter). */
export function newRecordRoute(pattern) {
  const segments = String(pattern ?? '')
    .split('/')
    .filter(Boolean);
  const fixed = segments.filter((segment) => !segment.startsWith(':'));
  if (fixed.length === segments.length || !fixed.length) return null;
  if (segments.slice(0, fixed.length).some((segment) => segment.startsWith(':'))) return null;
  return `/${fixed.join('/')}`;
}

const squash = (name) => String(name).replace(/_/g, '').toLowerCase();

/** The record key from route params: one param for a one-column key, else matched by name. */
export function recordKeyFromParams(keyColumns, params) {
  const names = Object.keys(params);
  if (keyColumns.length === 1 && names.length === 1) {
    return { [keyColumns[0]]: params[names[0]] };
  }
  const key = {};
  for (const column of keyColumns) {
    const name = names.find((n) => squash(n) === squash(column));
    if (!name) return null;
    key[column] = params[name];
  }
  return key;
}

/**
 * Where a stored status value stands for submission:
 *   SUBMIT    Draft (or Returned, or empty) — may be submitted
 *   RESUBMIT  Rejected — may be resubmitted as a new cycle
 *   IN_PROCESS / APPROVED / OTHER — may not
 */
export function submissionPhase(statusRule, stored) {
  const values = statusRule?.values ?? {};
  const value = stored === null || stored === undefined ? '' : String(stored).trim();
  const is = (outcome) => values[outcome] && String(values[outcome]) === value;
  if (is('REJECTED')) return 'RESUBMIT';
  if (value === '' || is('DRAFT') || is('RETURNED')) return 'SUBMIT';
  if (is('IN_PROCESS')) return 'IN_PROCESS';
  if (is('APPROVED')) return 'APPROVED';
  return 'OTHER';
}

function latestCycle(cycles) {
  const last = cycles.at(-1);
  if (!last) return null;
  const open = (last.tasks ?? []).filter((task) => task.status === 'OPEN');
  const stage = (last.stages ?? []).find((s) => s.stageNo === last.currentStageNo);
  return {
    instanceId: last.instanceId,
    cycleNo: last.cycleNo,
    status: last.status,
    submittedAt: last.submittedAt ?? null,
    completedAt: last.completedAt ?? null,
    levelName: stage?.levelName ?? null,
    waitingOn: [...new Set(open.map((task) => task.holderName).filter(Boolean))],
  };
}

export function createRecordWorkflowService({
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  forms = defaultForms,
  mappings = defaultMappings,
  dictionary = defaultDictionary,
  runtime,
  handlers = formHandlerRegistry,
  holds = async () => false,
}) {
  const can = (actor, form, actionCode) =>
    holds(actor.userId, { moduleCode: form.moduleCode, resourceCode: form.formCode, actionCode });

  async function storedStatus(c, mapping, key) {
    let found;
    try {
      found = await dictionary.fetchRows(c, {
        owner: OWNER,
        object: mapping.config.main.object,
        columns: [mapping.config.status.column],
        where: Object.entries(key).map(([column, value]) => ({ column, value })),
        limit: 2,
      });
    } catch (error) {
      // ORA-01722: a page segment that is not a record key (e.g. /transfer/report): no record.
      if (error?.errorNum === 1722) return { found: false };
      throw error;
    }
    if (found.length !== 1) return { found: false };
    return { found: true, value: found[0][mapping.config.status.column] ?? null };
  }

  /** The live, generic-connection form whose detail route matches the page path. */
  async function formForPath(c, path) {
    const { items } = await forms.listForms(c, {
      limit: MAX_LIVE_FORMS,
      offset: 0,
      filters: { status: 'ACTIVE' },
      sortBy: 'FORM_CODE',
      sortDir: 'asc',
    });
    for (const form of items) {
      if (!form.runtimeEnabled || !form.detailRoute || handlers.get(form.formCode)) continue;
      const params = matchRoute(form.detailRoute, path);
      if (params) return { form, params };
    }
    // The form's new-record page (the detail route without its record parameters): nothing to
    // submit yet, but the page says the form runs on an approval workflow.
    for (const form of items) {
      if (!form.runtimeEnabled || !form.detailRoute || handlers.get(form.formCode)) continue;
      const base = newRecordRoute(form.detailRoute);
      if (base && matchRoute(base, path)) return { form, params: null };
    }
    return null;
  }

  // `mayUpdate` is checked by the caller BEFORE taking a connection: the permission check opens a
  // connection of its own, and nesting it inside another one can exhaust the pool under load.
  async function stateOf(c, form, mapping, key, mayUpdate) {
    const status = await storedStatus(c, mapping, key);
    if (!status.found) return null;
    const phase = submissionPhase(mapping.config.status, status.value);
    const cycles = await runtime.timeline(c, { formCode: form.formCode, recordKey: key });
    return {
      formCode: form.formCode,
      formName: form.formName,
      recordKey: key,
      statusValue: status.value,
      phase,
      canSubmit: mayUpdate && (phase === 'SUBMIT' || phase === 'RESUBMIT'),
      eventCode: phase === 'RESUBMIT' ? 'RESUBMIT' : 'SUBMIT',
      latest: latestCycle(cycles),
    };
  }

  return {
    /** The approval state of the record a form page shows, or null when no live form serves it. */
    async forPath(actor, path) {
      const match = await withConnection(POOLS.LOW, (c) => formForPath(c, path));
      if (!match) return null;
      const { form, params } = match;
      // Permission checks run with no connection held (they take their own).
      if (!(await can(actor, form, 'VIEW'))) return null;
      const mayUpdate = await can(actor, form, 'UPDATE');
      return withConnection(POOLS.LOW, async (c) => {
        if (!params) {
          return {
            formCode: form.formCode,
            formName: form.formName,
            recordKey: null,
            statusValue: null,
            phase: 'NEW',
            canSubmit: false,
            eventCode: 'SUBMIT',
            latest: null,
          };
        }
        const mapping = await mappings.findPublishedMapping(c, form.formId);
        if (!mapping) return null;
        const recordKey = recordKeyFromParams(mapping.config.main.key, params);
        const key = recordKey && canonicalKey(mapping.config.main.key, recordKey);
        if (!key || key.error) return null;
        return stateOf(c, form, mapping, key.key, mayUpdate);
      });
    },

    /** Submits (or resubmits after rejection) one record of a live form; e-mails after commit. */
    async submit(actor, { formCode, recordKey }) {
      // Form and permission are checked before the transaction: the permission check takes its own
      // connection, and holding the transaction's connection meanwhile can exhaust the pool.
      const registered = await withConnection(POOLS.LOW, (c) => forms.findFormByCode(c, formCode));
      if (!registered || !registered.isActive)
        throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Form not found');
      if (handlers.get(formCode)) {
        throw new AppError(
          409,
          'USE_FORM_SUBMIT',
          'This form submits for approval from its own page.',
        );
      }
      if (!(await can(actor, registered, 'UPDATE'))) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission to submit this form');
      }
      const result = await withTransaction(POOLS.LOW, async (c) => {
        const form = await forms.findFormByCode(c, formCode);
        if (!form || !form.isActive)
          throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Form not found');
        if (!form.runtimeEnabled || !(await runtime.isLive(c, formCode))) {
          throw new AppError(
            409,
            'APPROVAL_NOT_LIVE',
            `Approvals for ${form.formName} are not switched on yet. Ask the workflow administrator to go live.`,
          );
        }
        const mapping = await mappings.findPublishedMapping(c, form.formId);
        if (!mapping) throw new AppError(409, 'APPROVAL_NOT_LIVE', 'The form has no data mapping.');
        const key = canonicalKey(mapping.config.main.key, recordKey);
        if (key.error) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', [
            { field: 'recordKey', message: key.error },
          ]);
        }
        const status = await storedStatus(c, mapping, key.key);
        if (!status.found) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Record not found');
        const phase = submissionPhase(mapping.config.status, status.value);
        if (phase !== 'SUBMIT' && phase !== 'RESUBMIT') {
          throw new AppError(
            409,
            'CANNOT_SUBMIT_STATUS',
            phase === 'APPROVED'
              ? 'This record is already approved'
              : phase === 'IN_PROCESS'
                ? 'This record is already in approval'
                : `A record with status ${status.value} cannot be submitted`,
          );
        }
        const eventCode = phase === 'RESUBMIT' ? 'RESUBMIT' : 'SUBMIT';
        const submitted = await runtime.submit(c, {
          formCode,
          eventCode,
          recordKey: key.key,
          actorUserId: actor.userId,
        });
        return { submitted, eventCode, form, mapping, key: key.key };
      });
      await runtime.sendQueued(result.submitted);
      const state = await withConnection(POOLS.LOW, (c) =>
        stateOf(c, result.form, result.mapping, result.key, true),
      );
      return {
        eventCode: result.eventCode,
        resumed: Boolean(result.submitted.resumed),
        alreadySubmitted: Boolean(result.submitted.alreadySubmitted),
        state,
      };
    },
  };
}
