import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../database/oracle.js';
import { logger as defaultLogger } from '../../../shared/logger/index.js';
import { PROTECTED_MODULE_CODES } from '../wf2.catalog.js';
import { CODE } from '../wf2.validation.js';
import {
  conflict,
  invalid,
  isUniqueViolation,
  notFound,
  searchPattern,
  stale,
  withBusyMapping,
} from '../wf2.errors.js';
import { formHandlerRegistry as defaultHandlers } from '../integration/formHandlers.js';
import { genericBlockers, genericTarget } from '../integration/genericHandler.js';
import * as defaultDictionary from '../mapping/dictionary.repository.js';
import * as defaultMappings from '../mapping/mapping.repository.js';
import { OWNER } from '../mapping/mappingModel.js';
import * as defaultRepository from './forms.repository.js';

/*
 * Workflow Manager V2 form registry rules. `authorize` has already checked the route permission.
 *   - FORM_CODE is the stable identity of a form: chosen at registration, never changed, unique.
 *   - A form belongs to an ACTIVE module of the live RBAC catalogue, never a protected one.
 *   - A form is deactivated, never deleted; deactivating also switches its runtime off.
 *   - Runtime execution ("live") is a separate per-form switch. It is refused unless the form is
 *     active, it can be driven — by its own code handler, or by the generic connection (its
 *     published mapping's status column on a table, with a value for every outcome) — at least
 *     one published workflow serves it, and the administrator confirms that no other approval
 *     engine (V1 or legacy) owns this form's events. The confirmation is recorded.
 *   - Every change carries the caller's ROW_VERSION; a mismatch is 409 STALE_RECORD.
 */
export function createFormsService({
  repository = defaultRepository,
  handlers = defaultHandlers,
  mappings = defaultMappings,
  dictionary = defaultDictionary,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  logger = defaultLogger,
}) {
  const read = (work) => withConnection(POOLS.LOW, work);
  const write = (work) => withBusyMapping(() => withTransaction(POOLS.LOW, work));
  const audit = (event, fields) => logger.info({ event, ...fields }, 'Workflow V2 form changed');
  const codeExists = () =>
    conflict('FORM_CODE_EXISTS', 'A form with this code is already registered.');

  async function assertModule(c, moduleCode) {
    if (PROTECTED_MODULE_CODES.includes(moduleCode)) {
      throw invalid('moduleCode', 'This module cannot own workflow forms.');
    }
    if (!(await repository.findActiveModule(c, moduleCode))) {
      throw invalid('moduleCode', 'The module is not an active module of the permission catalog.');
    }
  }

  async function requireChanged(c, changed, formId) {
    if (changed) return;
    if (!(await repository.findForm(c, formId))) throw notFound('Form');
    throw stale('form');
  }

  // CODE: the form's module registered its own handler; GENERIC: the generic connection.
  const withHandler = (form) => ({
    ...form,
    handlerRegistered: handlers.has(form.formCode),
    connection: handlers.has(form.formCode) ? 'CODE' : 'GENERIC',
  });

  /** What the generic connection would write for this form, and what still stops it. */
  async function genericConnectionOf(c, form) {
    const mapping = await mappings.findPublishedMapping(c, form.formId);
    const main = mapping
      ? await dictionary.describeObject(c, { owner: OWNER, objectName: mapping.config.main.object })
      : null;
    const permissionActions = await repository.formPermissionActions(
      c,
      form.moduleCode,
      form.formCode,
    );
    return {
      target: genericTarget(mapping),
      blockers: genericBlockers(mapping, main, { form, permissionActions }),
    };
  }

  async function getForm(formId) {
    return read(async (c) => {
      const form = await repository.findForm(c, formId);
      if (!form) throw notFound('Form');
      const view = withHandler(form);
      return view.connection === 'GENERIC'
        ? { ...view, genericConnection: await genericConnectionOf(c, form) }
        : { ...view, genericConnection: null };
    });
  }

  return {
    getForm,

    async listForms({ page, pageSize, search, sortBy, sortDir, ...filters }) {
      const result = await read((c) =>
        repository.listForms(c, {
          limit: pageSize,
          offset: (page - 1) * pageSize,
          filters: { ...filters, search: searchPattern(search) },
          sortBy,
          sortDir,
        }),
      );
      return { ...result, items: result.items.map(withHandler) };
    },

    async listModules() {
      const modules = await read((c) => repository.listActiveModules(c));
      return modules.filter((m) => !PROTECTED_MODULE_CODES.includes(m.moduleCode));
    },

    /** Catalogue resources offered as form codes (valid codes only, protected modules hidden). */
    async listFormCodes() {
      const candidates = await read((c) => repository.listFormCodeCandidates(c));
      return candidates.filter(
        (item) =>
          !PROTECTED_MODULE_CODES.includes(item.moduleCode) &&
          CODE.test(item.formCode) &&
          item.formCode.length <= 80,
      );
    },

    async createForm(actor, body) {
      const formId = await write(async (c) => {
        await assertModule(c, body.moduleCode);
        if (await repository.findFormByCode(c, body.formCode)) throw codeExists();
        try {
          return await repository.insertForm(c, { ...body, actorUserId: actor.userId });
        } catch (error) {
          if (isUniqueViolation(error)) throw codeExists();
          throw error;
        }
      });
      audit('WF2_FORM_CREATED', { formId, formCode: body.formCode, actorUserId: actor.userId });
      return getForm(formId);
    },

    async updateForm(actor, formId, body) {
      await write(async (c) => {
        const current = await repository.findForm(c, formId);
        if (!current) throw notFound('Form');
        if (current.moduleCode !== body.moduleCode) await assertModule(c, body.moduleCode);
        const changed = await repository.updateForm(c, formId, {
          ...body,
          actorUserId: actor.userId,
        });
        await requireChanged(c, changed, formId);
      });
      audit('WF2_FORM_UPDATED', { formId, actorUserId: actor.userId });
      return getForm(formId);
    },

    async setFormActive(actor, formId, isActive, { rowVersion }) {
      await write(async (c) => {
        const changed = await repository.setFormActive(c, formId, {
          isActive,
          rowVersion,
          actorUserId: actor.userId,
        });
        await requireChanged(c, changed, formId);
      });
      audit(isActive ? 'WF2_FORM_ACTIVATED' : 'WF2_FORM_DEACTIVATED', {
        formId,
        actorUserId: actor.userId,
      });
      return getForm(formId);
    },

    /**
     * Deletes a deactivated form that no approval request ever used, with its data mapping,
     * bindings and form-scoped delegation rules. A used form is kept for the approval history.
     */
    async deleteForm(actor, formId) {
      await write(async (c) => {
        const form = await repository.findForm(c, formId, { forUpdate: true });
        if (!form) throw notFound('Form');
        if (form.isActive || form.runtimeEnabled) {
          throw conflict('FORM_ACTIVE', 'Deactivate the form before deleting it.');
        }
        const requests = await repository.countFormRequests(c, formId);
        if (requests) {
          throw conflict(
            'FORM_IN_USE',
            `This form was used by ${requests} approval request${requests === 1 ? '' : 's'}, so it is kept for the approval history. It stays deactivated.`,
          );
        }
        if (!(await repository.deleteForm(c, formId))) {
          throw conflict('FORM_ACTIVE', 'Deactivate the form before deleting it.');
        }
      });
      audit('WF2_FORM_DELETED', { formId, actorUserId: actor.userId });
      return { formId, deleted: true };
    },

    /** Switches live execution of a form on (with the single-engine confirmation) or off. */
    async setRuntime(actor, formId, enabled, { rowVersion, confirmation, note }) {
      await write(async (c) => {
        const form = await repository.findForm(c, formId, { forUpdate: true });
        if (!form) throw notFound('Form');
        if (form.rowVersion !== rowVersion) throw stale('form');
        if (enabled) {
          const blockers = [];
          if (!form.isActive) blockers.push('FORM_INACTIVE');
          if (!handlers.has(form.formCode)) {
            blockers.push(...(await genericConnectionOf(c, form)).blockers);
          }
          if (!form.publishedWorkflowCount) blockers.push('NO_PUBLISHED_WORKFLOW');
          if (confirmation !== true) blockers.push('SINGLE_ENGINE_NOT_CONFIRMED');
          if (blockers.length) {
            throw conflict(
              'RUNTIME_NOT_READY',
              'This form cannot run live yet. Resolve the listed items first.',
              blockers.map((code) => ({ field: 'runtime', message: code })),
            );
          }
        }
        const changed = await repository.setFormRuntime(c, formId, {
          enabled,
          note,
          rowVersion,
          actorUserId: actor.userId,
        });
        await requireChanged(c, changed, formId);
      });
      audit(enabled ? 'WF2_FORM_RUNTIME_ENABLED' : 'WF2_FORM_RUNTIME_DISABLED', {
        formId,
        actorUserId: actor.userId,
      });
      return getForm(formId);
    },
  };
}
