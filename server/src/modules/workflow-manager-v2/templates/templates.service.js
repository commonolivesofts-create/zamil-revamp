import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../database/oracle.js';
import { logger as defaultLogger } from '../../../shared/logger/index.js';
import { createUnconfiguredDelivery } from '../../notifications/delivery.js';
import { OPEN_STATES } from '../wf2.catalog.js';
import {
  conflict,
  isUniqueViolation,
  notFound,
  searchPattern,
  stale,
  withBusyMapping,
} from '../wf2.errors.js';
import { AppError } from '../../../shared/errors/AppError.js';
import { sha256 } from '../mapping/mapping.service.js';
import { createPublication } from '../publication/publication.service.js';
import * as defaultDirectory from '../workflows/directory.repository.js';
import * as defaultWorkflows from '../workflows/workflows.repository.js';
import * as defaultRepository from './templates.repository.js';
import {
  TEMPLATE_EVENTS,
  fieldPlaceholders,
  globalTemplateConfigFor,
  renderTemplate,
  sampleContext,
  validateTemplate,
} from './templateModel.js';

/*
 * Workflow Manager V2 email templates (A07): reusable, versioned EN/AR templates under the same
 * maker/checker lifecycle as mappings and workflows.
 *   - Only a DRAFT changes; one open version per template; published versions are immutable.
 *   - Checks: placeholders (known, closed, in context), recipients (in context), named people,
 *     roles and lists exist. {{field.*}} placeholders are checked against each workflow that uses
 *     the template.
 *   - Preview renders with clearly fictional sample values. A test-send (TEMPLATES:RUN) goes only
 *     to the signed-in user's own address — or, on TEST, to the approved test mailbox — and is
 *     marked [TEST]. It never e-mails other people.
 */
const EVENT_LABELS = Object.freeze({
  SUBMITTED: 'Request submitted',
  TASK_ASSIGNED: 'Task assigned',
  REMINDER: 'Reminder',
  ESCALATED: 'Escalation',
  TRANSFERRED: 'Forwarded / reassigned',
  FYI: 'FYI notification',
  RFI_REQUESTED: 'Information requested',
  RFI_ANSWERED: 'Information provided',
  APPROVED: 'Request approved',
  REJECTED: 'Request rejected',
  RETURNED: 'Returned for correction',
  CANCELLED: 'Request cancelled',
});

function starterFor(eventCode) {
  return globalTemplateConfigFor(eventCode, { isGlobal: false });
}

export function createTemplatesService({
  repository = defaultRepository,
  directory = defaultDirectory,
  workflows = defaultWorkflows,
  publication = createPublication(),
  delivery = createUnconfiguredDelivery(),
  linkBase = null,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  logger = defaultLogger,
}) {
  const read = (work) => withConnection(POOLS.LOW, work);
  const write = (work) => withBusyMapping(() => withTransaction(POOLS.LOW, work));
  const audit = (event, fields) =>
    logger.info({ event, ...fields }, 'Workflow V2 template changed');
  const codeExists = () =>
    conflict('TEMPLATE_CODE_EXISTS', 'A template with this code already exists.');

  async function requireTemplate(c, templateId, options) {
    const template = await repository.findTemplate(c, templateId, options);
    if (!template) throw notFound('Template');
    return template;
  }
  async function requireVersion(c, templateId, versionId) {
    const version = await repository.findVersion(c, versionId);
    if (!version || version.templateId !== templateId) throw notFound('Template version');
    return version;
  }

  /**
   * Template checks plus directory checks of fixed recipients. When the editor is opened from a
   * form's set-up, `formId` lets us check {{field.*}} against that workflow's field contract too —
   * so an unknown field is reported while the template is being written, not only later in the
   * workflow designer.
   */
  async function analyze(c, template, config, formId = null) {
    const findings = validateTemplate(config, template.eventCode);
    if (formId) {
      const keys = new Set(await workflows.findFieldKeysByFormId(c, formId));
      for (const key of fieldPlaceholders(config)) {
        if (!keys.has(key)) {
          findings.push({
            severity: 'ERROR',
            path: 'body',
            code: 'TEMPLATE_FIELD_UNKNOWN',
            message: `{{field.${key}}} is not a field of the ${template.eventCode.toLowerCase().replace(/_/g, ' ')} workflow. Add it in the workflow's Form tab, or use a common value.`,
          });
        }
      }
    }
    const fixed = ['to', 'cc', 'bcc'].flatMap((list) =>
      config.recipients[list].map((rule, i) => ({ rule, path: `recipients.${list}[${i}]` })),
    );
    const numbers = fixed
      .filter((r) => r.rule.type === 'EMPLOYEE')
      .map((r) => r.rule.employeeNumber);
    const people = new Set(
      (await directory.findEmployees(c, numbers)).map((p) => p.employeeNumber),
    );
    const roles = new Set((await directory.listRoles(c)).map((r) => r.roleCode));
    const lists = new Set(
      await directory.existingLookupTypes(
        c,
        fixed.filter((r) => r.rule.type === 'LOOKUP_LIST').map((r) => r.rule.lookupType),
      ),
    );
    for (const { rule, path } of fixed) {
      if (rule.type === 'EMPLOYEE' && !people.has(rule.employeeNumber)) {
        findings.push({
          severity: 'ERROR',
          path,
          code: 'EMPLOYEE_NOT_CURRENT',
          message: `Employee ${rule.employeeNumber} is not a current employee.`,
        });
      }
      if (rule.type === 'ROLE' && !roles.has(rule.roleCode)) {
        findings.push({
          severity: 'ERROR',
          path,
          code: 'ROLE_UNKNOWN',
          message: `Role ${rule.roleCode} does not exist or is inactive.`,
        });
      }
      if (rule.type === 'LOOKUP_LIST' && !lists.has(rule.lookupType)) {
        findings.push({
          severity: 'ERROR',
          path,
          code: 'LOOKUP_UNKNOWN',
          message: `The list ${rule.lookupType} does not exist.`,
        });
      }
    }
    return findings;
  }

  async function detail(c, templateId, versionId, formId = null) {
    const template = await requireTemplate(c, templateId);
    const version = await requireVersion(c, templateId, versionId);
    return {
      ...version,
      eventCode: template.eventCode,
      findings: await analyze(c, template, version.config, formId),
    };
  }

  async function getTemplate(templateId) {
    return read(async (c) => {
      const template = await requireTemplate(c, templateId);
      return { ...template, versions: await repository.listVersions(c, templateId) };
    });
  }

  function render(template, version, fields, { test }) {
    // Authored tables replace the generic sample detail lines in previews.
    const context = sampleContext({
      fields,
      linkBase,
      eventCode: template.eventCode,
      lines: version.config.tables?.length ? [] : undefined,
    });
    return renderTemplate(version.config, context, { test, eventCode: template.eventCode });
  }

  return {
    previewDraft({ config, fields, history, eventCode = null }) {
      const historyTables = history?.length
        ? [
            {
              label: 'Approval history',
              columns: ['When', 'Who', 'Action', 'Comment'],
              rows: history,
            },
          ]
        : undefined;
      return renderTemplate(
        config,
        sampleContext({
          fields,
          linkBase,
          eventCode: eventCode || null,
          lines: config.tables?.length ? [] : undefined,
          history: historyTables,
        }),
        { test: false, eventCode: eventCode || null },
      );
    },
    listTemplates({ page, pageSize, search, status, eventCode, sortBy, sortDir }) {
      return read((c) =>
        repository.listTemplates(c, {
          limit: pageSize,
          offset: (page - 1) * pageSize,
          filters: { search: searchPattern(search), status, eventCode },
          sortBy,
          sortDir,
        }),
      );
    },

    getTemplate,

    async createTemplate(actor, { templateCode, templateName, eventCode, description }) {
      const templateId = await write(async (c) => {
        if (await repository.findTemplateByCode(c, templateCode)) throw codeExists();
        let id;
        try {
          id = await repository.insertTemplate(c, {
            templateCode,
            templateName,
            eventCode,
            description,
            actorUserId: actor.userId,
          });
        } catch (error) {
          if (isUniqueViolation(error)) throw codeExists();
          throw error;
        }
        await repository.insertVersion(c, {
          templateId: id,
          config: starterFor(eventCode),
          sha256: sha256(starterFor(eventCode)),
          actorUserId: actor.userId,
        });
        return id;
      });
      audit('WF2_TEMPLATE_CREATED', { templateId, actorUserId: actor.userId });
      return getTemplate(templateId);
    },

    async updateTemplate(actor, templateId, { templateName, description, rowVersion }) {
      await write(async (c) => {
        await requireTemplate(c, templateId);
        if (
          !(await repository.updateTemplate(c, templateId, {
            templateName,
            description,
            rowVersion,
            actorUserId: actor.userId,
          }))
        ) {
          throw stale('template');
        }
      });
      return getTemplate(templateId);
    },

    async setTemplateActive(actor, templateId, isActive, { rowVersion }) {
      await write(async (c) => {
        await requireTemplate(c, templateId, { forUpdate: true });
        if (
          !(await repository.setTemplateActive(c, templateId, {
            isActive,
            rowVersion,
            actorUserId: actor.userId,
          }))
        ) {
          throw stale('template');
        }
      });
      return getTemplate(templateId);
    },

    /**
     * Deletes a template and all its versions. Deactivation is the only guard: an active template
     * is still in use, so it must be switched off first. The code is then free to be reused.
     */
    async deleteTemplate(actor, templateId) {
      await write(async (c) => {
        const template = await requireTemplate(c, templateId, { forUpdate: true });
        if (template.isActive) {
          throw conflict('TEMPLATE_ACTIVE', 'Deactivate the template before deleting it.');
        }
        if (!(await repository.deleteTemplate(c, templateId))) {
          throw conflict('TEMPLATE_ACTIVE', 'Deactivate the template before deleting it.');
        }
      });
      audit('WF2_TEMPLATE_DELETED', { templateId, actorUserId: actor.userId });
      return { templateId, deleted: true };
    },

    getVersion(templateId, versionId, formId = null) {
      return read((c) => detail(c, templateId, versionId, formId));
    },

    async createVersion(actor, templateId, { cloneFromVersionId }) {
      const versionId = await write(async (c) => {
        const template = await requireTemplate(c, templateId, { forUpdate: true });
        if (!template.isActive) throw conflict('TEMPLATE_INACTIVE', 'Activate the template first.');
        const open = (await repository.listVersions(c, templateId)).find((v) =>
          OPEN_STATES.includes(v.lifecycleState),
        );
        if (open) {
          throw conflict(
            'OPEN_VERSION_EXISTS',
            `Version ${open.versionNo} is still ${open.lifecycleState.toLowerCase()}; finish or delete it first.`,
          );
        }
        const source = await requireVersion(c, templateId, cloneFromVersionId);
        return repository.insertVersion(c, {
          templateId,
          config: source.config,
          sha256: sha256(source.config),
          actorUserId: actor.userId,
        });
      });
      return read((c) => detail(c, templateId, versionId));
    },

    async updateVersion(actor, templateId, versionId, { config, rowVersion }, formId = null) {
      await write(async (c) => {
        const version = await requireVersion(c, templateId, versionId);
        if (version.lifecycleState !== 'DRAFT') {
          throw conflict(
            'VERSION_NOT_EDITABLE',
            'Only a draft can be changed. Create a new version instead.',
          );
        }
        if (
          !(await repository.updateVersion(c, versionId, {
            config,
            sha256: sha256(config),
            rowVersion,
            actorUserId: actor.userId,
          }))
        ) {
          throw stale('template version');
        }
      });
      audit('WF2_TEMPLATE_VERSION_UPDATED', { templateId, versionId, actorUserId: actor.userId });
      return read((c) => detail(c, templateId, versionId, formId));
    },

    async deleteVersion(actor, templateId, versionId, { rowVersion }) {
      await write(async (c) => {
        const version = await requireVersion(c, templateId, versionId);
        if (version.lifecycleState !== 'DRAFT')
          throw conflict('VERSION_NOT_EDITABLE', 'Only a draft can be deleted.');
        if (!(await repository.deleteVersion(c, versionId, { rowVersion })))
          throw stale('template version');
      });
      return { templateVersionId: versionId, deleted: true };
    },

    async transition(actor, templateId, versionId, action, { rowVersion, comment }, formId = null) {
      await write(async (c) => {
        const template = await requireTemplate(c, templateId, { forUpdate: true });
        const version = await requireVersion(c, templateId, versionId);
        const check = () => analyze(c, template, version.config, formId);
        await publication.transition(c, {
          type: 'TEMPLATE',
          versionId,
          action,
          actor,
          rowVersion,
          comment,
          hooks: { beforeSubmit: check, beforePublish: check },
        });
        if (
          (action === 'PUBLISH' || action === 'PUBLISH_DIRECT') &&
          version.config?.isGlobal === true &&
          template.isActive
        ) {
          await workflows.applyGlobalEmails(c, {
            eventTemplates: { [template.eventCode]: template.templateCode },
            resetOverrides: false,
            actorUserId: actor.userId,
          });
        }
      });
      audit(`WF2_TEMPLATE_${action}`, { templateId, versionId, actorUserId: actor.userId });
      return read((c) => detail(c, templateId, versionId, formId));
    },

    /** Summarizes active global email templates and coverage across all active workflows. */
    async getGlobalSummary() {
      return read(async (c) => {
        const globalMap = await repository.findGlobalPublishedByEvents(c);
        const workflowEmails = workflows.listActiveWorkflowEmails
          ? await workflows.listActiveWorkflowEmails(c)
          : [];
        const totalWorkflows = workflowEmails.length;
        const customizedWorkflows = workflowEmails.filter(
          (w) => w.emailOverrides.length > 0,
        ).length;
        const events = TEMPLATE_EVENTS.map((eventCode) => {
          const tpl = globalMap.get(eventCode) ?? null;
          let appliedWorkflows = 0;
          let customOverrides = 0;
          for (const wf of workflowEmails) {
            if (wf.emailOverrides.includes(eventCode)) {
              customOverrides += 1;
            } else if (tpl && wf.emails?.[eventCode] === tpl.templateCode) {
              appliedWorkflows += 1;
            }
          }
          return {
            eventCode,
            globalTemplate: tpl
              ? {
                  templateId: tpl.templateId,
                  templateCode: tpl.templateCode,
                  templateName: tpl.templateName,
                  versionNo: tpl.versionNo,
                  isActive: tpl.isActive,
                }
              : null,
            appliedWorkflows,
            customOverrides,
            totalWorkflows,
          };
        });
        return { events, totalWorkflows, customizedWorkflows };
      });
    },

    /**
     * Marks an active published template as the Global Standard for its event and pushes it across
     * all active and draft workflows right away.
     */
    async applyGlobalTemplate(actor, templateId, { resetOverrides = true } = {}) {
      const outcome = await write(async (c) => {
        const template = await requireTemplate(c, templateId, { forUpdate: true });
        if (!template.isActive) {
          throw conflict('TEMPLATE_INACTIVE', 'Activate the template before applying it globally.');
        }
        const versions = await repository.listVersions(c, templateId);
        const open = versions.find((v) => OPEN_STATES.includes(v.lifecycleState));
        if (open) {
          throw conflict(
            'OPEN_VERSION_EXISTS',
            `Publish or remove version ${open.versionNo} (${open.lifecycleState.toLowerCase()}) before setting this template globally.`,
          );
        }
        const publishedMeta = versions.find((v) => v.lifecycleState === 'PUBLISHED');
        if (!publishedMeta) {
          throw conflict(
            'TEMPLATE_NOT_PUBLISHED',
            'Publish this template before setting it as the Global Email for all forms.',
          );
        }
        const published = await repository.findVersion(c, publishedMeta.templateVersionId);
        if (published.config?.isGlobal !== true) {
          const nextConfig = { ...published.config, isGlobal: true };
          const check = () => analyze(c, template, nextConfig, null);
          const nextVersionId = await repository.insertVersion(c, {
            templateId,
            config: nextConfig,
            sha256: sha256(nextConfig),
            actorUserId: actor.userId,
          });
          await publication.transition(c, {
            type: 'TEMPLATE',
            versionId: nextVersionId,
            action: 'PUBLISH_DIRECT',
            actor,
            rowVersion: 1,
            comment: 'Marked as global template for all forms',
            hooks: { beforeSubmit: check, beforePublish: check },
          });
        }
        // Unmark any previous global template for this event (if it has no open draft).
        const allPublished = await repository.findPublishedTemplates(c);
        for (const other of allPublished) {
          if (
            other.eventCode === template.eventCode &&
            other.templateId !== templateId &&
            other.config?.isGlobal === true
          ) {
            const siblings = await repository.listVersions(c, other.templateId);
            if (!siblings.some((v) => OPEN_STATES.includes(v.lifecycleState))) {
              const unmarked = { ...other.config, isGlobal: false };
              const vid = await repository.insertVersion(c, {
                templateId: other.templateId,
                config: unmarked,
                sha256: sha256(unmarked),
                actorUserId: actor.userId,
              });
              await publication.transition(c, {
                type: 'TEMPLATE',
                versionId: vid,
                action: 'PUBLISH_DIRECT',
                actor,
                rowVersion: 1,
                comment: `Replaced as global by ${template.templateCode}`,
                hooks: {
                  beforeSubmit: () => analyze(c, other, unmarked, null),
                  beforePublish: () => analyze(c, other, unmarked, null),
                },
              });
            }
          }
        }
        const applied = await workflows.applyGlobalEmails(c, {
          eventTemplates: { [template.eventCode]: template.templateCode },
          resetOverrides,
          actorUserId: actor.userId,
        });
        return {
          templateId,
          eventCode: template.eventCode,
          templateCode: template.templateCode,
          ...applied,
        };
      });
      audit('WF2_TEMPLATE_APPLIED_GLOBAL', {
        templateId,
        actorUserId: actor.userId,
        updatedWorkflows: outcome.updatedWorkflows,
      });
      return outcome;
    },

    /**
     * One-click Zamil Enterprise standardization: creates or updates standardized corporate
     * Design System templates for all 12 workflow events, publishes them as Global, and applies
     * them to every active and draft workflow across all forms right away.
     */
    async applyGlobalStandard(actor, { resetOverrides = true, overwriteCustom = false } = {}) {
      const outcome = await write(async (c) => {
        const currentGlobals = await repository.findGlobalPublishedByEvents(c);
        const eventTemplates = {};
        let createdTemplates = 0;
        let updatedTemplates = 0;

        for (const eventCode of TEMPLATE_EVENTS) {
          const existingGlobal = currentGlobals.get(eventCode);
          if (existingGlobal && !overwriteCustom) {
            eventTemplates[eventCode] = existingGlobal.templateCode;
            continue;
          }
          const code = `GLOBAL_${eventCode}`;
          let tpl = await repository.findTemplateByCode(c, code);
          if (!tpl) {
            const tplId = await repository.insertTemplate(c, {
              templateCode: code,
              templateName: `${EVENT_LABELS[eventCode] ?? eventCode} (Global)`,
              eventCode,
              description: 'Standard Zamil Corporate global email format shared by all forms.',
              actorUserId: actor.userId,
            });
            tpl = await requireTemplate(c, tplId);
            const config = globalTemplateConfigFor(eventCode, { isGlobal: true });
            const vid = await repository.insertVersion(c, {
              templateId: tpl.templateId,
              config,
              sha256: sha256(config),
              actorUserId: actor.userId,
            });
            await publication.transition(c, {
              type: 'TEMPLATE',
              versionId: vid,
              action: 'PUBLISH_DIRECT',
              actor,
              rowVersion: 1,
              comment: 'Global Zamil Corporate format initialized',
              hooks: {
                beforeSubmit: () => analyze(c, tpl, config, null),
                beforePublish: () => analyze(c, tpl, config, null),
              },
            });
            createdTemplates += 1;
            eventTemplates[eventCode] = code;
            continue;
          }

          if (!tpl.isActive) {
            await repository.setTemplateActive(c, tpl.templateId, {
              isActive: true,
              rowVersion: tpl.rowVersion,
              actorUserId: actor.userId,
            });
          }
          const versions = await repository.listVersions(c, tpl.templateId);
          const open = versions.find((v) => OPEN_STATES.includes(v.lifecycleState));
          const published = versions.find((v) => v.lifecycleState === 'PUBLISHED');
          const nextConfig = globalTemplateConfigFor(eventCode, { isGlobal: true });

          if (open && open.lifecycleState === 'DRAFT') {
            if (overwriteCustom || !published) {
              await repository.updateVersion(c, open.templateVersionId, {
                config: nextConfig,
                sha256: sha256(nextConfig),
                rowVersion: open.rowVersion,
                actorUserId: actor.userId,
              });
            }
            const loaded = await repository.findVersion(c, open.templateVersionId);
            const finalConfig = { ...loaded.config, isGlobal: true };
            if (loaded.config?.isGlobal !== true) {
              await repository.updateVersion(c, open.templateVersionId, {
                config: finalConfig,
                sha256: sha256(finalConfig),
                rowVersion: loaded.rowVersion,
                actorUserId: actor.userId,
              });
            }
            const latestRow = await repository.findVersion(c, open.templateVersionId);
            await publication.transition(c, {
              type: 'TEMPLATE',
              versionId: open.templateVersionId,
              action: 'PUBLISH_DIRECT',
              actor,
              rowVersion: latestRow.rowVersion,
              comment: 'Global Zamil Corporate format published',
              hooks: {
                beforeSubmit: () => analyze(c, tpl, latestRow.config, null),
                beforePublish: () => analyze(c, tpl, latestRow.config, null),
              },
            });
            updatedTemplates += 1;
          } else if (published) {
            const loaded = await repository.findVersion(c, published.templateVersionId);
            if (overwriteCustom || loaded.config?.isGlobal !== true) {
              const configToPublish = overwriteCustom
                ? globalTemplateConfigFor(eventCode, {
                    isGlobal: true,
                    recipients: loaded.config?.recipients,
                  })
                : { ...loaded.config, isGlobal: true };
              const vid = await repository.insertVersion(c, {
                templateId: tpl.templateId,
                config: configToPublish,
                sha256: sha256(configToPublish),
                actorUserId: actor.userId,
              });
              await publication.transition(c, {
                type: 'TEMPLATE',
                versionId: vid,
                action: 'PUBLISH_DIRECT',
                actor,
                rowVersion: 1,
                comment: 'Global Zamil Corporate format published',
                hooks: {
                  beforeSubmit: () => analyze(c, tpl, configToPublish, null),
                  beforePublish: () => analyze(c, tpl, configToPublish, null),
                },
              });
              updatedTemplates += 1;
            }
          }
          eventTemplates[eventCode] = code;
        }

        const applied = await workflows.applyGlobalEmails(c, {
          eventTemplates,
          resetOverrides,
          actorUserId: actor.userId,
        });
        return {
          appliedEvents: Object.keys(eventTemplates).length,
          createdTemplates,
          updatedTemplates,
          ...applied,
          eventTemplates,
        };
      });
      audit('WF2_GLOBAL_STANDARD_APPLIED', {
        actorUserId: actor.userId,
        createdTemplates: outcome.createdTemplates,
        updatedWorkflows: outcome.updatedWorkflows,
      });
      return outcome;
    },

    async history(templateId, versionId) {
      return read(async (c) => {
        await requireVersion(c, templateId, versionId);
        return publication.listReviews(c, 'TEMPLATE', versionId);
      });
    },

    /** Renders the version with fictional sample values (and optional {{field.*}} samples). */
    async preview(templateId, versionId, { fields }) {
      return read(async (c) => {
        const template = await requireTemplate(c, templateId);
        const version = await requireVersion(c, templateId, versionId);
        return render(template, version, fields, { test: false });
      });
    },

    /** Sends the rendered sample to the signed-in user only (TEST: the approved test mailbox). */
    async testSend(actor, templateId, versionId, { fields }) {
      const { message, address } = await read(async (c) => {
        const template = await requireTemplate(c, templateId);
        const version = await requireVersion(c, templateId, versionId);
        const findings = await analyze(c, template, version.config);
        if (findings.some((f) => f.severity === 'ERROR')) {
          throw conflict('TEMPLATE_NOT_VALID', 'Fix the template problems before sending a test.');
        }
        return {
          message: render(template, version, fields, { test: true }),
          address: await repository.userEmail(c, actor.userId),
        };
      });
      if (!address)
        throw conflict(
          'NO_EMAIL_ADDRESS',
          'Your employee record has no e-mail address for a test message.',
        );
      let result;
      try {
        result = await delivery.deliverWorkflowMessage({ to: address, ...message });
      } catch (error) {
        logger.warn({ reason: error.reason }, 'Workflow V2 template test-send failed');
        throw new AppError(
          503,
          'DELIVERY_UNAVAILABLE',
          'The test e-mail could not be sent. Try again later.',
        );
      }
      audit('WF2_TEMPLATE_TEST_SENT', {
        templateId,
        versionId,
        actorUserId: actor.userId,
        redirected: result.redirected,
      });
      return { sent: true, redirectedToTestMailbox: result.redirected };
    },

    /** The published version of a template, by code (used by the workflow designer checks). */
    publishedByCode: (c, templateCode) => repository.findPublishedByCode(c, templateCode),
  };
}
