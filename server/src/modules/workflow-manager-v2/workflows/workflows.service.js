import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../database/oracle.js';
import { logger as defaultLogger } from '../../../shared/logger/index.js';
import { OPEN_STATES } from '../wf2.catalog.js';
import {
  conflict,
  invalid,
  isUniqueViolation,
  notFound,
  searchPattern,
  stale,
  withBusyMapping,
} from '../wf2.errors.js';
import { createEmployeeDirectoryService } from '../../employee-directory/employeeDirectory.service.js';
import * as defaultForms from '../forms/forms.repository.js';
import * as defaultMappings from '../mapping/mapping.repository.js';
import { sha256 } from '../mapping/mapping.service.js';
import { createPublication } from '../publication/publication.service.js';
import * as defaultDirectory from './directory.repository.js';
import * as defaultDictionary from '../mapping/dictionary.repository.js';
import * as defaultTemplates from '../templates/templates.repository.js';
import { TEMPLATE_EVENTS, fieldPlaceholders, renderTemplate } from '../templates/templateModel.js';
import * as defaultDelegations from '../delegations/delegations.repository.js';
import {
  contextRecipients,
  linesTables,
  simulationContext,
  slaOf,
  withDelegations,
} from '../simulation/simulationModel.js';
import { scopeValueOf } from '../runtime/submissionModel.js';
import { assembleRecord } from '../mapping/mappingModel.js';
import { createResolverEngine } from '../resolvers/resolverEngine.js';
import { RESOLVERS, resolverCatalog } from './resolverCatalog.js';
import * as defaultRepository from './workflows.repository.js';
import {
  defaultDesign,
  scopesOverlap,
  selectRoute,
  suggestFieldMap,
  validateBinding,
  validateDesign,
  windowsOverlap,
} from './workflowModel.js';

/*
 * Workflow Manager V2 workflow designer rules (A04/A05/A06/A09):
 *   - A workflow is reusable: each version binds to any number of forms/events (inheritance) and
 *     maps its workflow fields onto each form's published mapping fields.
 *   - Only a DRAFT version changes; one open version per workflow; published versions are
 *     immutable and superseded by publishing a newer version.
 *   - Analysis (shown on every read, enforced on submit and publish): the design itself, every
 *     binding against the form's published mapping, named employees (current, with an account),
 *     roles (active, with members), lookup lists (exist), duplicate bindings inside the version
 *     and conflicts with other published workflows for the same form/event/scope and dates.
 *   - Publishing locks the bound forms (serializing competing publications) and records which
 *     mapping version each binding was checked against.
 */
const finding = (severity, path, code, message) => ({ severity, path, code, message });
const EVENT_WORDS = Object.freeze({ SUBMIT: 'submit', RESUBMIT: 'resubmit after rejection' });

const plainBindings = (bindings) =>
  bindings.map(({ formId, eventCode, scopeKey, fieldMap }) => ({
    formId,
    eventCode,
    scopeKey,
    fieldMap,
  }));
/** Fingerprint of everything a review approves: mode, design and bindings. */
const fingerprint = (designMode, config, bindings) =>
  sha256({ designMode, config, bindings: plainBindings(bindings) });

export function createWorkflowsService({
  repository = defaultRepository,
  directory = defaultDirectory,
  employeeDirectory: sharedEmployeeDirectory,
  forms = defaultForms,
  mappings = defaultMappings,
  publication = createPublication(),
  dictionary = defaultDictionary,
  resolver = createResolverEngine(),
  templates = defaultTemplates,
  delegations = defaultDelegations,
  linkBase = null,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  logger = defaultLogger,
  clock = () => new Date(),
}) {
  const read = (work) => withConnection(POOLS.LOW, work);
  const employeeSearch =
    sharedEmployeeDirectory ?? createEmployeeDirectoryService({ withConnection });
  const write = (work) => withBusyMapping(() => withTransaction(POOLS.LOW, work));
  const audit = (event, fields) => logger.info({ event, ...fields }, 'Workflow V2 design changed');

  async function requireWorkflow(c, workflowId, options) {
    const workflow = await repository.findWorkflow(c, workflowId, options);
    if (!workflow) throw notFound('Workflow');
    return workflow;
  }
  async function requireVersion(c, workflowId, versionId) {
    const version = await repository.findVersion(c, versionId);
    if (!version || version.workflowId !== workflowId) throw notFound('Workflow version');
    return version;
  }

  function approverRules(config) {
    return config.routes.flatMap((route) =>
      route.levels.flatMap((level, l) =>
        [
          ...level.approvers.map((rule, i) => [rule, `levels[${l}].approvers[${i}]`]),
          ...level.fyi.map((rule, i) => [rule, `levels[${l}].fyi[${i}]`]),
          ...(level.sla.escalateTo ? [[level.sla.escalateTo, `levels[${l}].sla.escalateTo`]] : []),
        ].map(([rule, path]) => ({
          rule,
          path: `routes[${config.routes.indexOf(route)}].${path}`,
        })),
      ),
    );
  }

  /** Every finding of a version: design, bindings, directory and cross-workflow conflicts. */
  async function analyze(c, version) {
    const { config, designMode, bindings } = version;
    const findings = validateDesign(config, designMode);
    const rules = approverRules(config);

    // A version whose end date has passed serves no submission: every one would be refused.
    if (version.effectiveTo && Date.parse(version.effectiveTo) <= clock().getTime()) {
      findings.push(
        finding(
          'ERROR',
          'effectiveTo',
          'EFFECTIVE_ENDED',
          `This version stopped applying on ${version.effectiveTo.slice(0, 10)}, so every submission would be refused. Clear "Effective until" or choose a later date.`,
        ),
      );
    }

    // Named employees, roles and lookup lists must exist.
    const numbers = [
      ...new Set(rules.filter((r) => r.rule.type === 'EMPLOYEE').map((r) => r.rule.employeeNumber)),
    ];
    const people = new Map(
      (await directory.findEmployees(c, numbers)).map((e) => [e.employeeNumber, e]),
    );
    const roles = new Map((await directory.listRoles(c)).map((r) => [r.roleCode, r]));
    const lookupTypes = [
      ...new Set(rules.filter((r) => r.rule.type === 'LOOKUP_LIST').map((r) => r.rule.lookupType)),
    ];
    const knownLookups = new Set(await directory.existingLookupTypes(c, lookupTypes));
    const lookupEntryKey = (lookupType, lookupCode) => `${lookupType}\u0000${lookupCode}`;
    const lookupEntriesByKey = new Map();
    for (const { rule } of rules) {
      const lookupCode = rule.type === 'LOOKUP_LIST' ? rule.lookupCode?.trim() : '';
      if (lookupCode)
        lookupEntriesByKey.set(lookupEntryKey(rule.lookupType, lookupCode), {
          lookupType: rule.lookupType,
          lookupCode,
        });
    }
    const lookupEntries = [...lookupEntriesByKey.values()];
    const knownLookupEntries = new Set(
      lookupEntries.length
        ? (await directory.existingLookupEntries(c, lookupEntries)).map(
            ({ lookupType, lookupCode }) => lookupEntryKey(lookupType, lookupCode),
          )
        : [],
    );
    for (const { rule, path } of rules) {
      if (rule.type === 'EMPLOYEE') {
        const person = people.get(rule.employeeNumber);
        if (!person)
          findings.push(
            finding(
              'ERROR',
              path,
              'EMPLOYEE_NOT_CURRENT',
              `Employee ${rule.employeeNumber} is not a current employee.`,
            ),
          );
        else if (!person.hasAccount)
          findings.push(
            finding(
              'WARNING',
              path,
              'EMPLOYEE_NO_ACCOUNT',
              `${person.fullName} has no active application account and could not act on tasks.`,
            ),
          );
      } else if (rule.type === 'ROLE') {
        const role = roles.get(rule.roleCode);
        if (!role)
          findings.push(
            finding(
              'ERROR',
              path,
              'ROLE_UNKNOWN',
              `Role ${rule.roleCode} does not exist or is inactive.`,
            ),
          );
        else if (!role.memberCount)
          findings.push(
            finding(
              'WARNING',
              path,
              'ROLE_EMPTY',
              `Nobody currently holds the role ${role.roleName}.`,
            ),
          );
      } else if (rule.type === 'LOOKUP_LIST' && !knownLookups.has(rule.lookupType)) {
        findings.push(
          finding(
            'ERROR',
            path,
            'LOOKUP_UNKNOWN',
            `The approver list ${rule.lookupType} does not exist.`,
          ),
        );
      } else if (
        rule.type === 'LOOKUP_LIST' &&
        rule.lookupCode?.trim() &&
        !knownLookupEntries.has(lookupEntryKey(rule.lookupType, rule.lookupCode.trim()))
      ) {
        findings.push(
          finding(
            'ERROR',
            path,
            'LOOKUP_ENTRY_UNKNOWN',
            `Lookup code ${rule.lookupCode} does not exist as an active entry in ${rule.lookupType}.`,
          ),
        );
      }
    }

    // Bindings: each against its form's published mapping; no overlapping bindings in the version.
    const formIds = [...new Set(bindings.map((b) => b.formId))];
    const formsById = new Map();
    const mappingsByForm = new Map();
    for (const formId of formIds) {
      formsById.set(formId, await forms.findForm(c, formId));
      mappingsByForm.set(formId, await mappings.findPublishedMapping(c, formId));
    }
    bindings.forEach((binding, i) => {
      findings.push(
        ...validateBinding(
          config,
          binding,
          { form: formsById.get(binding.formId), mapping: mappingsByForm.get(binding.formId) },
          `bindings[${i}]`,
        ),
      );
      bindings.slice(0, i).forEach((earlier) => {
        if (
          earlier.formId === binding.formId &&
          earlier.eventCode === binding.eventCode &&
          scopesOverlap(earlier.scopeKey, binding.scopeKey)
        ) {
          findings.push(
            finding(
              'ERROR',
              `bindings[${i}]`,
              'BINDING_DUPLICATE',
              `${formsById.get(binding.formId)?.formName ?? 'This form'} is bound twice for the same event and scope.`,
            ),
          );
        }
      });
    });

    // Other published workflows serving the same form/event/scope in overlapping dates.
    const published = await repository.publishedBindingsForForms(c, formIds);

    // Every event the form starts approval on needs a workflow, or that submission is refused.
    for (const formId of formIds) {
      const form = formsById.get(formId);
      if (!form) continue;
      const first = bindings.findIndex((b) => b.formId === formId);
      const missing = (form.triggerEvents ?? []).filter(
        (event) =>
          !bindings.some((b) => b.formId === formId && b.eventCode === event) &&
          !published.some(
            (o) =>
              o.workflowId !== version.workflowId && o.formId === formId && o.eventCode === event,
          ),
      );
      if (missing.length) {
        findings.push(
          finding(
            'WARNING',
            `bindings[${first}]`,
            'EVENT_NOT_BOUND',
            `${form.formName} also starts approval on ${missing.map((e) => EVENT_WORDS[e] ?? e.toLowerCase()).join(' and ')}, but no workflow serves it: those submissions would be refused. Tick it under "Starts on".`,
          ),
        );
      }
    }
    bindings.forEach((binding, i) => {
      for (const other of published) {
        if (other.workflowId === version.workflowId) continue; // superseded by this publication
        if (other.formId !== binding.formId || other.eventCode !== binding.eventCode) continue;
        if (!scopesOverlap(other.scopeKey, binding.scopeKey) || !windowsOverlap(other, version))
          continue;
        findings.push(
          finding(
            'ERROR',
            `bindings[${i}]`,
            'ROUTE_CONFLICT',
            `${other.formName} (${binding.eventCode.toLowerCase()}) is already served by the published workflow "${other.workflowName}" v${other.versionNo}. Only one workflow may serve a form, event and scope at a time.`,
          ),
        );
      }
    });
    if (!bindings.length) {
      findings.push(
        finding(
          'WARNING',
          'bindings',
          'NO_BINDINGS',
          'No form uses this workflow yet. Bind at least one form before publishing.',
        ),
      );
    }

    // Email templates: published, active, for the event, and only this workflow's fields.
    const emails = config.emails ?? {};
    const overrideSet = new Set(config.emailOverrides ?? []);
    const globalByEvent = templates.findGlobalPublishedByEvents
      ? await templates.findGlobalPublishedByEvents(c)
      : new Map();
    const effectiveEmails = {};
    for (const event of TEMPLATE_EVENTS) {
      if (!overrideSet.has(event) && globalByEvent.has(event)) {
        effectiveEmails[event] = globalByEvent.get(event).templateCode;
      } else if (emails[event]) {
        effectiveEmails[event] = emails[event];
      }
    }
    const boundFormIds = [...new Set(bindings.map((binding) => binding.formId))];
    const mappedFieldKeysFor = (formId) => {
      const mapping = mappingsByForm.get(formId)?.config;
      if (!mapping) return new Set();
      const lineIds = new Set((mapping.lines ?? []).map((line) => line.id));
      return new Set(
        (mapping.fields ?? [])
          .filter((field) => !lineIds.has(field.source))
          .map((field) => (field.role === 'REQUESTER' ? 'requester' : field.key)),
      );
    };
    const availableMappedFields = boundFormIds.map(mappedFieldKeysFor);
    for (const [event, templateCode] of Object.entries(effectiveEmails)) {
      const path = `emails.${event}`;
      const published = await templates.findPublishedByCode(c, templateCode);
      if (!published) {
        findings.push(
          finding(
            'ERROR',
            path,
            'TEMPLATE_NOT_PUBLISHED',
            `Email template ${templateCode} has no published version.`,
          ),
        );
        continue;
      }
      if (!published.isActive) {
        findings.push(
          finding(
            'ERROR',
            path,
            'TEMPLATE_INACTIVE',
            `Email template ${templateCode} is inactive.`,
          ),
        );
      }
      if (published.eventCode !== event) {
        findings.push(
          finding(
            'WARNING',
            path,
            'TEMPLATE_EVENT_DIFFERS',
            `Email template ${templateCode} was written for ${published.eventCode.toLowerCase().replace(/_/g, ' ')} emails.`,
          ),
        );
      }
      for (const key of fieldPlaceholders(published.config)) {
        const availableOnEveryForm =
          availableMappedFields.length > 0 &&
          availableMappedFields.every((fields) => fields.has(key));
        if (!config.fields.some((f) => f.key === key) && !availableOnEveryForm) {
          findings.push(
            finding(
              'ERROR',
              path,
              'TEMPLATE_FIELD_UNKNOWN',
              `Email template ${templateCode} uses {{field.${key}}}, which is not a field of this workflow.`,
            ),
          );
        }
      }
    }
    const silent = ['TASK_ASSIGNED', 'RFI_REQUESTED'].filter((event) => !effectiveEmails[event]);
    if (silent.length) {
      findings.push(
        finding(
          'WARNING',
          'emails',
          'NO_EMAIL_FOR_EVENT',
          `No email for ${silent.map((e) => e.toLowerCase().replace(/_/g, ' ')).join(' and ')}: people see these tasks only in the portal.`,
        ),
      );
    }
    return findings;
  }

  async function detail(c, workflowId, versionId) {
    const version = await requireVersion(c, workflowId, versionId);
    return { ...version, findings: await analyze(c, version) };
  }

  const openVersionOf = (versions) => versions.find((v) => OPEN_STATES.includes(v.lifecycleState));

  async function getWorkflow(workflowId) {
    return read(async (c) => {
      const workflow = await requireWorkflow(c, workflowId);
      return { ...workflow, versions: await repository.listVersions(c, workflowId) };
    });
  }

  /**
   * Route and people for a real record of a bound form (formId + key, through its published
   * mapping) or for typed workflow field values. `internal` carries what simulation needs.
   */
  async function evaluate(c, version, { formId, key, values: typed }) {
    const { config } = version;
    const issues = [];
    const internal = {
      binding: null,
      reference: null,
      lines: {},
      mappingConfig: null,
      scopeValue: null,
    };
    let values = typed ? { ...typed } : {};
    if (typed) {
      // Typed values have no data mapping to name the scope: the organization field stands for it.
      const organization = config.fields.find((field) => field.role === 'ORGANIZATION');
      internal.scopeValue = organization
        ? scopeValueOf({ type: 'FIELD', field: organization.key }, values)
        : null;
    }
    let record = null;
    if (formId) {
      const binding = version.bindings.find((b) => b.formId === formId);
      if (!binding) throw invalid('formId', 'This form does not use this workflow version.');
      internal.binding = binding;
      internal.reference = Object.values(key).join(' / ');
      const mapping = await mappings.findPublishedMapping(c, formId);
      if (!mapping)
        throw conflict('MAPPING_NOT_PUBLISHED', 'The form has no published data mapping.');
      const assembled = await assembleRecord(
        (spec) => dictionary.fetchRows(c, spec),
        mapping.config,
        key,
      );
      record = {
        found: assembled.found,
        status: assembled.status,
        issues: assembled.issues,
        mappingVersionNo: mapping.versionNo,
      };
      if (!assembled.found)
        return { source: 'RECORD', record, values: {}, route: null, levels: [], issues, internal };
      internal.lines = assembled.lines;
      internal.mappingConfig = mapping.config;
      internal.scopeValue = scopeValueOf(mapping.config.scope, assembled.values);
      const workflowValues = Object.fromEntries(
        config.fields.map((field) => {
          const raw = assembled.values[binding.fieldMap[field.key]] ?? null;
          return [
            field.key,
            field.type === 'STRING' && typeof raw === 'number' ? String(raw) : raw,
          ];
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
      // Preserve all header mapping values for email fields. Workflow fields win on collisions,
      // since they are the canonical inputs used by routing and approval rules.
      values = { ...mappedValues, ...workflowValues };
      issues.push(...assembled.issues.filter((i) => i.severity === 'ERROR'));
    }
    const requesterIssues = await resolver.normalizeRequester(c, values, config.fields);
    issues.push(...requesterIssues);
    const requesterField = config.fields.find((field) => field.role === 'REQUESTER');
    if (
      requesterField &&
      values[requesterField.key] !== null &&
      values[requesterField.key] !== undefined
    ) {
      values.requester = values[requesterField.key];
    }
    if (requesterIssues.length) {
      return {
        source: formId ? 'RECORD' : 'VALUES',
        record,
        values,
        route: null,
        levels: [],
        issues,
        internal,
      };
    }
    const route = selectRoute(config, values);
    if (!route) {
      issues.push({
        severity: 'ERROR',
        code: 'NO_ROUTE',
        message: 'No route matches this request; it would stop with an exception.',
      });
      return {
        source: formId ? 'RECORD' : 'VALUES',
        record,
        values,
        route: null,
        levels: [],
        issues,
        internal,
      };
    }
    const levels = await resolver.resolveRoute(c, route, {
      values,
      fields: config.fields,
      scopeValue: internal.scopeValue,
      requesterNormalized: true,
    });
    return {
      source: formId ? 'RECORD' : 'VALUES',
      record,
      values,
      route: { id: route.id, name: route.name },
      levels,
      issues,
      internal,
    };
  }

  return {
    // --- lookups -------------------------------------------------------------------------------------
    resolvers: () => resolverCatalog(),
    searchEmployees: ({ search }) => employeeSearch.searchCurrentEmployees({ search, limit: 20 }),
    listRoles: () => read((c) => directory.listRoles(c)),
    async checkApproverList({ lookupType, lookupCode = '' }) {
      return read(async (c) => {
        const { people, issues } = await resolver.resolvePeople(
          c,
          [{ type: 'LOOKUP_LIST', lookupType, lookupCode }],
          { values: {}, fields: [] },
        );
        return {
          lookupType,
          lookupCode: lookupCode || null,
          people: people.map(({ employeeNumber, fullName, jobTitle, department, canAct }) => ({
            employeeNumber,
            fullName,
            jobTitle,
            department,
            canAct,
          })),
          issues,
        };
      });
    },

    /** Published mapping fields of a form (header fields only), for bindings and the field contract. */
    async formFields(formId) {
      return read(async (c) => {
        const form = await forms.findForm(c, formId);
        if (!form) throw notFound('Form');
        const mapping = await mappings.findPublishedMapping(c, formId);
        const fields = mapping
          ? mapping.config.fields
              .filter((f) => !mapping.config.lines.some((l) => l.id === f.source))
              .map(({ key, label, type, role }) => ({ key, label, type, role }))
          : [];
        return {
          formId,
          formCode: form.formCode,
          formName: form.formName,
          triggerEvents: form.triggerEvents,
          mappingVersionNo: mapping?.versionNo ?? null,
          scope: mapping?.config.scope ?? null,
          fields,
        };
      });
    },

    // --- workflows -----------------------------------------------------------------------------------
    listWorkflows({ page, pageSize, search, sortBy, sortDir, status, formId }) {
      return read((c) =>
        repository.listWorkflows(c, {
          limit: pageSize,
          offset: (page - 1) * pageSize,
          filters: { search: searchPattern(search), status, formId },
          sortBy,
          sortDir,
        }),
      );
    },

    getWorkflow,

    async createWorkflow(actor, { workflowCode, workflowName, description, designMode }) {
      const workflowId = await write(async (c) => {
        if (await repository.findWorkflowIdByCode(c, workflowCode)) throw codeExists();
        let id;
        try {
          id = await repository.insertWorkflow(c, {
            workflowCode,
            workflowName,
            description,
            actorUserId: actor.userId,
          });
        } catch (error) {
          if (isUniqueViolation(error)) throw codeExists();
          throw error;
        }
        const config = defaultDesign();
        await repository.insertVersion(c, {
          workflowId: id,
          designMode,
          config,
          sha256: fingerprint(designMode, config, []),
          actorUserId: actor.userId,
        });
        return id;
      });
      audit('WF2_WORKFLOW_CREATED', { workflowId, actorUserId: actor.userId });
      return getWorkflow(workflowId);
    },

    async updateWorkflow(actor, workflowId, { workflowName, description, rowVersion }) {
      await write(async (c) => {
        await requireWorkflow(c, workflowId);
        if (
          !(await repository.updateWorkflow(c, workflowId, {
            workflowName,
            description,
            rowVersion,
            actorUserId: actor.userId,
          }))
        ) {
          throw stale('workflow');
        }
      });
      return getWorkflow(workflowId);
    },

    async setWorkflowActive(actor, workflowId, isActive, { rowVersion }) {
      await write(async (c) => {
        const workflow = await requireWorkflow(c, workflowId, { forUpdate: true });
        if (!isActive && workflow.publishedVersionNo !== null) {
          throw conflict(
            'WORKFLOW_PUBLISHED',
            'Retire the published version before deactivating the workflow.',
          );
        }
        if (
          !(await repository.setWorkflowActive(c, workflowId, {
            isActive,
            rowVersion,
            actorUserId: actor.userId,
          }))
        ) {
          throw stale('workflow');
        }
      });
      audit(isActive ? 'WF2_WORKFLOW_ACTIVATED' : 'WF2_WORKFLOW_DEACTIVATED', {
        workflowId,
        actorUserId: actor.userId,
      });
      return getWorkflow(workflowId);
    },

    /**
     * Deletes a deactivated workflow that no approval request ever used, with all its versions
     * and bindings. A used workflow is kept for the approval history.
     */
    async deleteWorkflow(actor, workflowId) {
      await write(async (c) => {
        const workflow = await requireWorkflow(c, workflowId, { forUpdate: true });
        if (workflow.isActive) {
          throw conflict('WORKFLOW_ACTIVE', 'Deactivate the workflow before deleting it.');
        }
        const requests = await repository.countWorkflowRequests(c, workflowId);
        if (requests) {
          throw conflict(
            'WORKFLOW_IN_USE',
            `This workflow was used by ${requests} approval request${requests === 1 ? '' : 's'}, so it is kept for the approval history. It stays deactivated.`,
          );
        }
        if (!(await repository.deleteWorkflow(c, workflowId))) {
          throw conflict('WORKFLOW_ACTIVE', 'Deactivate the workflow before deleting it.');
        }
      });
      audit('WF2_WORKFLOW_DELETED', { workflowId, actorUserId: actor.userId });
      return { workflowId, deleted: true };
    },

    /** Copies a version's design into a new workflow (for diverging logic; bindings are not copied). */
    async cloneWorkflow(actor, workflowId, { workflowCode, workflowName, fromVersionId }) {
      const newId = await write(async (c) => {
        const source = await requireVersion(c, workflowId, fromVersionId);
        if (await repository.findWorkflowIdByCode(c, workflowCode)) throw codeExists();
        const id = await repository.insertWorkflow(c, {
          workflowCode,
          workflowName,
          description: `Copied from version ${source.versionNo}.`,
          actorUserId: actor.userId,
        });
        await repository.insertVersion(c, {
          workflowId: id,
          designMode: source.designMode,
          config: source.config,
          sha256: fingerprint(source.designMode, source.config, []),
          actorUserId: actor.userId,
        });
        return id;
      });
      audit('WF2_WORKFLOW_CLONED', { workflowId: newId, fromVersionId, actorUserId: actor.userId });
      return getWorkflow(newId);
    },

    // --- versions ------------------------------------------------------------------------------------
    getVersion(workflowId, versionId) {
      return read((c) => detail(c, workflowId, versionId));
    },

    async createVersion(actor, workflowId, { cloneFromVersionId }) {
      const versionId = await write(async (c) => {
        const workflow = await requireWorkflow(c, workflowId, { forUpdate: true });
        if (!workflow.isActive) throw conflict('WORKFLOW_INACTIVE', 'Activate the workflow first.');
        const open = openVersionOf(await repository.listVersions(c, workflowId));
        if (open) {
          throw conflict(
            'OPEN_VERSION_EXISTS',
            `Version ${open.versionNo} is still ${open.lifecycleState.toLowerCase()}; finish or delete it first.`,
          );
        }
        const source = await requireVersion(c, workflowId, cloneFromVersionId);
        const id = await repository.insertVersion(c, {
          workflowId,
          designMode: source.designMode,
          config: source.config,
          sha256: fingerprint(source.designMode, source.config, source.bindings),
          clonedFromId: source.workflowVersionId,
          effectiveFrom: source.effectiveFrom,
          effectiveTo: source.effectiveTo,
          actorUserId: actor.userId,
        });
        await repository.replaceBindings(c, id, source.bindings, { actorUserId: actor.userId });
        return id;
      });
      audit('WF2_WORKFLOW_VERSION_CREATED', { workflowId, versionId, actorUserId: actor.userId });
      return read((c) => detail(c, workflowId, versionId));
    },

    async updateVersion(actor, workflowId, versionId, body) {
      if (body.effectiveFrom && body.effectiveTo && body.effectiveTo <= body.effectiveFrom) {
        throw invalid('effectiveTo', 'The end must be after the start.');
      }
      await write(async (c) => {
        const version = await requireVersion(c, workflowId, versionId);
        if (version.lifecycleState !== 'DRAFT') {
          throw conflict(
            'VERSION_NOT_EDITABLE',
            'Only a draft can be changed. Create a new version instead.',
          );
        }
        const changed = await repository.updateVersion(c, versionId, {
          designMode: body.designMode,
          config: body.config,
          sha256: fingerprint(body.designMode, body.config, body.bindings),
          effectiveFrom: body.effectiveFrom,
          effectiveTo: body.effectiveTo,
          rowVersion: body.rowVersion,
          actorUserId: actor.userId,
        });
        if (!changed) throw stale('workflow version');
        await repository.replaceBindings(c, versionId, body.bindings, {
          actorUserId: actor.userId,
        });
      });
      audit('WF2_WORKFLOW_VERSION_UPDATED', { workflowId, versionId, actorUserId: actor.userId });
      return read((c) => detail(c, workflowId, versionId));
    },

    async deleteVersion(actor, workflowId, versionId, { rowVersion }) {
      await write(async (c) => {
        const version = await requireVersion(c, workflowId, versionId);
        if (version.lifecycleState !== 'DRAFT')
          throw conflict('VERSION_NOT_EDITABLE', 'Only a draft can be deleted.');
        if (!(await repository.deleteVersion(c, versionId, { rowVersion })))
          throw stale('workflow version');
      });
      audit('WF2_WORKFLOW_VERSION_DELETED', { workflowId, versionId, actorUserId: actor.userId });
      return { workflowVersionId: versionId, deleted: true };
    },

    async transition(actor, workflowId, versionId, action, { rowVersion, comment }) {
      await write(async (c) => {
        await requireWorkflow(c, workflowId, { forUpdate: true });
        const version = await requireVersion(c, workflowId, versionId);
        const blockers = async () => {
          const findings = await analyze(c, version);
          if (!version.bindings.length) {
            findings.push(
              finding(
                'ERROR',
                'bindings',
                'NO_BINDINGS',
                'Link at least one form before publishing.',
              ),
            );
          }
          return findings;
        };
        await publication.transition(c, {
          type: 'WORKFLOW',
          versionId,
          action,
          actor,
          rowVersion,
          comment,
          hooks: {
            beforeSubmit: blockers,
            beforePublish: async () => {
              // Serialize publications that touch the same forms, then re-check conflicts.
              for (const formId of [...new Set(version.bindings.map((b) => b.formId))].sort()) {
                await forms.lockForm(c, formId);
              }
              return blockers();
            },
          },
        });
        if (action === 'PUBLISH') await repository.pinBindingMappings(c, versionId);
      });
      audit(`WF2_WORKFLOW_${action}`, { workflowId, versionId, actorUserId: actor.userId });
      return read((c) => detail(c, workflowId, versionId));
    },

    /**
     * Who would approve: resolves a version for a real record of a bound form ({ formId, key })
     * or for typed workflow field values ({ values }). Read only.
     */
    async resolvePreview(workflowId, versionId, input) {
      return read(async (c) => {
        const version = await requireVersion(c, workflowId, versionId);
        const result = await evaluate(c, version, input);
        delete result.internal;
        return result;
      });
    },

    /**
     * Simulation (M6): everything a request would do if submitted at `at` — route, people,
     * delegations, timings, actions and rendered emails. Read-only: nothing is saved or sent.
     */
    async simulate(workflowId, versionId, { at: requestedAt, ...input }) {
      const at = requestedAt ? new Date(requestedAt) : new Date();
      const day = 86400000;
      if (at.getTime() < Date.now() - day || at.getTime() > Date.now() + 366 * day) {
        throw invalid('at', 'Choose a moment between yesterday and one year from now.');
      }
      return read(async (c) => {
        const version = await requireVersion(c, workflowId, versionId);
        const { internal, ...result } = await evaluate(c, version, input);
        if (!result.route) return { ...result, at: at.toISOString(), emails: [] };
        const { config } = version;
        const ctx = {
          values: result.values,
          fields: config.fields,
          scopeValue: internal.scopeValue,
        };
        const routeLevels = config.routes.find((r) => r.id === result.route.id).levels;
        const rules = [];
        for (const rule of await delegations.liveDelegations(c)) {
          // Names come with the rule; look up a missing one so the email shows a person.
          const delegateName =
            rule.delegateName ??
            (await delegations.findAccount(c, rule.delegateUserId))?.fullName ??
            null;
          rules.push({ ...rule, delegateName });
        }
        const requester = config.fields.some((f) => f.role === 'REQUESTER')
          ? ((await resolver.resolvePeople(c, [{ type: 'REQUESTER' }], ctx)).people[0] ?? null)
          : null;
        const delegated = withDelegations(result.levels, routeLevels, rules, {
          requester,
          formId: input.formId ?? null,
          workflowId,
          at,
        });
        const firstIndex = delegated.findIndex((l) => !l.skipped);
        const levels = [];
        let escalation = [];
        for (const [i, level] of delegated.entries()) {
          const sla = routeLevels[i].sla ?? {};
          const target = sla.escalateTo
            ? await resolver.resolvePeople(c, [sla.escalateTo], ctx)
            : { people: [], issues: [] };
          if (i === firstIndex) escalation = target.people;
          levels.push({
            ...level,
            sla: { ...slaOf(sla, { first: i === firstIndex, at }), escalateTo: target.people },
            issues: [
              ...level.issues,
              ...target.issues.map((x) => ({
                ...x,
                severity: 'WARNING',
                code: `ESCALATION_${x.code}`,
              })),
            ],
          });
        }
        const firstLevel = levels[firstIndex] ?? null;
        const context = simulationContext({
          form: internal.binding,
          reference: internal.reference,
          requester,
          firstLevel,
          firstSla: firstLevel?.sla,
          fields: result.values,
          lines: linesTables(internal.mappingConfig, internal.lines),
          linkBase,
          at,
        });
        const overrideSet = new Set(config.emailOverrides ?? []);
        const globalByEvent = templates.findGlobalPublishedByEvents
          ? await templates.findGlobalPublishedByEvents(c)
          : new Map();
        const simEmails = [];
        const eventCodes = [
          ...new Set([
            ...Object.keys(config.emails ?? {}),
            ...[...globalByEvent.keys()].filter((ev) => !overrideSet.has(ev)),
          ]),
        ];
        for (const event of eventCodes) {
          const globalTpl = !overrideSet.has(event) ? globalByEvent.get(event) : null;
          const templateCode = globalTpl?.templateCode ?? config.emails?.[event];
          if (!templateCode) continue;
          const template = globalTpl ?? (await templates.findPublishedByCode(c, templateCode));
          if (!template || !template.isActive) {
            simEmails.push({
              event,
              templateCode,
              problem: template
                ? 'The template is inactive.'
                : 'The template has no published version.',
            });
            continue;
          }
          const recipients = {};
          for (const list of ['to', 'cc', 'bcc']) {
            const entries = template.config.recipients[list] ?? [];
            const fixed = entries.filter((r) => r.type !== 'CONTEXT');
            const fixedPeople = fixed.length
              ? (await resolver.resolvePeople(c, fixed, ctx)).people.map(
                  (person) => person.fullName ?? person.employeeNumber,
                )
              : [];
            recipients[list] = [
              ...entries
                .filter((r) => r.type === 'CONTEXT')
                .map((r) => contextRecipients(r.who, { requester, firstLevel, escalation })),
              ...(fixedPeople.length
                ? [{ label: 'Fixed recipients', people: fixedPeople, decidedLater: false }]
                : []),
            ];
          }
          simEmails.push({
            event,
            templateCode,
            versionNo: template.versionNo,
            recipients,
            ...renderTemplate(template.config, context, { eventCode: event }),
          });
        }
        return { ...result, at: at.toISOString(), levels, emails: simEmails };
      });
    },

    async history(workflowId, versionId) {
      return read(async (c) => {
        await requireVersion(c, workflowId, versionId);
        return publication.listReviews(c, 'WORKFLOW', versionId);
      });
    },

    suggestFieldMap,
  };

  function codeExists() {
    return conflict('WORKFLOW_CODE_EXISTS', 'A workflow with this code already exists.');
  }
}

/**
 * Mapping-publication hook: a new mapping version of a form must still provide every field that
 * the published workflows serving that form map (same key, compatible type).
 */
export function createWorkflowCompatibility({
  repository = defaultRepository,
  forms = defaultForms,
} = {}) {
  return async (c, formId, mappingConfig) => {
    const published = await repository.publishedBindingsForForms(c, [formId]);
    const form = await forms.findForm(c, formId);
    return published.flatMap((binding, i) =>
      validateBinding(
        binding.config,
        binding,
        { form, mapping: { config: mappingConfig } },
        `workflows[${i}]`,
      )
        .filter(
          (f) =>
            f.severity === 'ERROR' &&
            f.code !== 'EVENT_NOT_SUPPORTED' &&
            f.code !== 'FORM_INACTIVE',
        )
        .map((f) => ({
          ...f,
          code: 'BREAKS_PUBLISHED_WORKFLOW',
          message: `Workflow "${binding.workflowName}" v${binding.versionNo}: ${f.message}`,
        })),
    );
  };
}

export { RESOLVERS };
