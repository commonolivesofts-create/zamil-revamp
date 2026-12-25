// Response readers for the Workflow Manager V2 API (server/docs/openapi/openapi.yaml:
// /api/v1/workflow-v2). Only documented fields are kept, identifiers stay decimal
// strings, and a response that does not match is rejected as a whole rather than guessed at.
// Relative imports keep this module loadable by the Node-native tests.
import { ApiError } from '../../services/api/apiClient.js'

export const ID_PATTERN = /^[1-9][0-9]{0,18}$/
export const LIFECYCLE_STATES = Object.freeze([
  'DRAFT',
  'REVIEW',
  'APPROVED',
  'PUBLISHED',
  'RETIRED',
])
export const TRIGGER_EVENTS = Object.freeze(['SUBMIT', 'RESUBMIT'])

export const isObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export function invalidResponse() {
  return new ApiError('The server returned an unexpected response.', { code: 'INVALID_RESPONSE' })
}

export function check(condition) {
  if (!condition) throw invalidResponse()
}

export const id = (value) => {
  check(typeof value === 'string' && ID_PATTERN.test(value))
  return value
}
export const optionalId = (value) => (value === null || value === undefined ? null : id(value))
export const string = (value) => {
  check(typeof value === 'string')
  return value
}
export const text = (value) => {
  check(value === null || value === undefined || typeof value === 'string')
  return value ?? null
}
export const bool = (value) => {
  check(typeof value === 'boolean')
  return value
}
export const count = (value) => {
  check(Number.isInteger(value) && value >= 0)
  return value
}
export const optionalCount = (value) =>
  value === null || value === undefined ? null : count(value)
export const instant = (value) => {
  check(
    value === null ||
      value === undefined ||
      (typeof value === 'string' && !Number.isNaN(Date.parse(value))),
  )
  return value ?? null
}
export const oneOf = (allowed) => (value) => {
  check(allowed.includes(value))
  return value
}
export const optionalOneOf = (allowed) => (value) =>
  value === null || value === undefined ? null : oneOf(allowed)(value)
export const list = (value, reader) => {
  check(Array.isArray(value))
  return Object.freeze(value.map(reader))
}
const countMap = (value) => {
  check(isObject(value))
  return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, n]) => [key, count(n)])))
}

export function readPage(result, reader) {
  check(isObject(result?.pagination))
  return Object.freeze({ items: list(result.data, reader), pagination: result.pagination })
}

// --- forms -------------------------------------------------------------------------------------
const readGenericConnection = (value) => {
  if (value === null || value === undefined) return null
  check(isObject(value))
  const target = value.target
  check(target === null || target === undefined || isObject(target))
  return Object.freeze({
    target: target
      ? Object.freeze({
          object: string(target.object),
          column: string(target.column),
          values: Object.freeze(
            Object.fromEntries(
              Object.entries(target.values).map(([key, item]) => [key, text(item)]),
            ),
          ),
        })
      : null,
    blockers: list(value.blockers, string),
  })
}

export function readForm(value) {
  check(isObject(value))
  return Object.freeze({
    formId: id(value.formId),
    formCode: string(value.formCode),
    formName: string(value.formName),
    moduleCode: string(value.moduleCode),
    moduleName: text(value.moduleName),
    businessOwner: text(value.businessOwner),
    detailRoute: text(value.detailRoute),
    description: text(value.description),
    triggerEvents: list(value.triggerEvents, oneOf(TRIGGER_EVENTS)),
    isActive: bool(value.isActive),
    runtimeEnabled: bool(value.runtimeEnabled),
    runtimeChangedAt: instant(value.runtimeChangedAt),
    runtimeNote: text(value.runtimeNote),
    handlerRegistered: bool(value.handlerRegistered),
    connection: value.connection === 'GENERIC' ? 'GENERIC' : 'CODE',
    genericConnection: readGenericConnection(value.genericConnection),
    publishedMappingNo: optionalCount(value.publishedMappingNo),
    latestMappingState: optionalOneOf(LIFECYCLE_STATES)(value.latestMappingState),
    publishedWorkflowCount: count(value.publishedWorkflowCount),
    rowVersion: count(value.rowVersion),
    createdAt: instant(value.createdAt),
    createdByName: text(value.createdByName),
    updatedAt: instant(value.updatedAt),
    updatedByName: text(value.updatedByName),
  })
}

export function readModuleOption(value) {
  check(isObject(value))
  return Object.freeze({ moduleCode: string(value.moduleCode), moduleName: text(value.moduleName) })
}

/** A permission-catalogue resource offered as a form code when a form is registered. */
export function readFormCodeOption(value) {
  check(isObject(value))
  return Object.freeze({
    formCode: string(value.formCode),
    formName: text(value.formName),
    moduleCode: string(value.moduleCode),
    moduleName: text(value.moduleName),
    registeredFormId: optionalId(value.registeredFormId),
  })
}

// --- overview ----------------------------------------------------------------------------------
export function readOverview(value) {
  check(isObject(value) && isObject(value.forms) && isObject(value.workflows))
  check(isObject(value.templates) && isObject(value.delegations))
  return Object.freeze({
    forms: Object.freeze({
      total: count(value.forms.total),
      active: count(value.forms.active),
      runtimeEnabled: count(value.forms.runtimeEnabled),
    }),
    mappings: countMap(value.mappings),
    workflows: Object.freeze({
      total: count(value.workflows.total),
      versions: countMap(value.workflows.versions),
    }),
    templates: Object.freeze({
      total: count(value.templates.total),
      versions: countMap(value.templates.versions),
    }),
    delegations: Object.freeze({ current: count(value.delegations.current) }),
    pendingReviews: count(value.pendingReviews),
  })
}

// --- form data mapping (M2) ----------------------------------------------------------------------
export const FIELD_TYPES = Object.freeze(['STRING', 'NUMBER', 'DATE'])
const SEVERITIES = Object.freeze(['ERROR', 'WARNING'])

export function readSourceObject(value) {
  check(isObject(value))
  return Object.freeze({
    objectName: string(value.objectName),
    objectType: oneOf(['TABLE', 'VIEW'])(value.objectType),
    comments: text(value.comments),
  })
}

export function readSourceDetail(value) {
  check(isObject(value))
  return Object.freeze({
    objectName: string(value.objectName),
    objectType: oneOf(['TABLE', 'VIEW'])(value.objectType),
    valid: bool(value.valid),
    columns: list(value.columns, (column) => {
      check(isObject(column))
      return Object.freeze({
        name: string(column.name),
        dataType: string(column.dataType),
        type: optionalOneOf(FIELD_TYPES)(column.type),
        label: string(column.label),
        nullable: bool(column.nullable),
      })
    }),
    uniqueKeys: list(value.uniqueKeys, (key) => {
      check(isObject(key))
      return Object.freeze({
        name: string(key.name),
        kind: string(key.kind),
        columns: list(key.columns, string),
      })
    }),
  })
}

export function readFinding(value) {
  check(isObject(value))
  return Object.freeze({
    severity: oneOf(SEVERITIES)(value.severity),
    path: string(value.path),
    code: string(value.code),
    message: string(value.message),
  })
}

export function readMappingVersion(value) {
  check(isObject(value))
  return Object.freeze({
    mappingId: id(value.mappingId),
    formId: id(value.formId),
    versionNo: count(value.versionNo),
    lifecycleState: oneOf(LIFECYCLE_STATES)(value.lifecycleState),
    submittedAt: instant(value.submittedAt),
    submittedBy: optionalId(value.submittedBy),
    submittedByName: text(value.submittedByName),
    publishedAt: instant(value.publishedAt),
    publishedByName: text(value.publishedByName),
    createdBy: optionalId(value.createdBy),
    createdByName: text(value.createdByName),
    updatedAt: instant(value.updatedAt),
    updatedByName: text(value.updatedByName),
    rowVersion: count(value.rowVersion),
  })
}

export function readMappingDetail(value) {
  check(isObject(value) && isObject(value.config))
  return Object.freeze({
    ...readMappingVersion(value),
    // Edited as plain data; the server re-validates every save.
    config: structuredClone(value.config),
    findings: list(value.findings, readFinding),
  })
}

export function readColumnValue(value) {
  check(isObject(value))
  return Object.freeze({ value: text(value.value), count: count(value.count) })
}

export function readSampleKey(value) {
  check(isObject(value) && isObject(value.key))
  return Object.freeze({ key: { ...value.key }, reference: value.reference ?? null })
}

const readIssue = (issue) => {
  check(isObject(issue))
  return Object.freeze({
    severity: oneOf(SEVERITIES)(issue.severity),
    code: string(issue.code),
    source: text(issue.source),
    message: string(issue.message),
  })
}

export function readPreview(value) {
  check(isObject(value) && isObject(value.key))
  return Object.freeze({
    found: bool(value.found),
    key: { ...value.key },
    status: isObject(value.status) ? { ...value.status } : null,
    values: isObject(value.values) ? { ...value.values } : {},
    lines: isObject(value.lines) ? { ...value.lines } : {},
    truncated: isObject(value.truncated) ? { ...value.truncated } : {},
    issues: list(value.issues ?? [], readIssue),
    findings: list(value.findings ?? [], readFinding),
  })
}

// --- workflow designer (M3) ------------------------------------------------------------------------
export const DESIGN_MODES = Object.freeze(['STANDARD', 'ADVANCED'])

export function readWorkflow(value) {
  check(isObject(value))
  return Object.freeze({
    workflowId: id(value.workflowId),
    workflowCode: string(value.workflowCode),
    workflowName: string(value.workflowName),
    description: text(value.description),
    isActive: bool(value.isActive),
    publishedVersionNo: optionalCount(value.publishedVersionNo),
    latestVersionNo: optionalCount(value.latestVersionNo),
    latestState: optionalOneOf(LIFECYCLE_STATES)(value.latestState),
    publishedFormCount: count(value.publishedFormCount),
    rowVersion: count(value.rowVersion),
    updatedAt: instant(value.updatedAt),
    updatedByName: text(value.updatedByName),
  })
}

export function readWorkflowVersion(value) {
  check(isObject(value))
  return Object.freeze({
    workflowVersionId: id(value.workflowVersionId),
    workflowId: id(value.workflowId),
    versionNo: count(value.versionNo),
    lifecycleState: oneOf(LIFECYCLE_STATES)(value.lifecycleState),
    designMode: oneOf(DESIGN_MODES)(value.designMode),
    effectiveFrom: instant(value.effectiveFrom),
    effectiveTo: instant(value.effectiveTo),
    bindingCount: count(value.bindingCount),
    submittedBy: optionalId(value.submittedBy),
    submittedByName: text(value.submittedByName),
    publishedAt: instant(value.publishedAt),
    publishedByName: text(value.publishedByName),
    createdBy: optionalId(value.createdBy),
    createdByName: text(value.createdByName),
    updatedAt: instant(value.updatedAt),
    updatedByName: text(value.updatedByName),
    rowVersion: count(value.rowVersion),
  })
}

export function readWorkflowDetail(value) {
  check(isObject(value))
  return Object.freeze({
    ...readWorkflow(value),
    versions: list(value.versions, readWorkflowVersion),
  })
}

const readBinding = (value) => {
  check(isObject(value) && isObject(value.fieldMap))
  return Object.freeze({
    formId: id(value.formId),
    formCode: text(value.formCode),
    formName: text(value.formName),
    eventCode: oneOf(TRIGGER_EVENTS)(value.eventCode),
    scopeKey: string(value.scopeKey),
    mappingId: optionalId(value.mappingId),
    fieldMap: { ...value.fieldMap },
  })
}

export function readWorkflowVersionDetail(value) {
  check(isObject(value) && isObject(value.config))
  return Object.freeze({
    ...readWorkflowVersion(value),
    config: structuredClone(value.config),
    bindings: list(value.bindings, readBinding),
    findings: list(value.findings, readFinding),
  })
}

export function readResolver(value) {
  check(isObject(value))
  return Object.freeze({
    type: string(value.type),
    label: string(value.label),
    kind: oneOf(['STATIC', 'DYNAMIC'])(value.kind),
    description: string(value.description),
    inputs: list(value.inputs, string),
    many: bool(value.many),
  })
}

export function readEmployee(value) {
  check(isObject(value))
  return Object.freeze({
    employeeNumber: string(value.employeeNumber),
    fullName: text(value.fullName),
    jobTitle: text(value.jobTitle),
    department: text(value.department),
    hasAccount: bool(value.hasAccount),
  })
}

export function readRole(value) {
  check(isObject(value))
  return Object.freeze({
    roleCode: string(value.roleCode),
    roleName: string(value.roleName),
    memberCount: count(value.memberCount),
  })
}

export function readFormFields(value) {
  check(isObject(value))
  return Object.freeze({
    formId: id(value.formId),
    formCode: string(value.formCode),
    formName: string(value.formName),
    triggerEvents: list(value.triggerEvents, oneOf(TRIGGER_EVENTS)),
    mappingVersionNo: optionalCount(value.mappingVersionNo),
    fields: list(value.fields, (field) => {
      check(isObject(field))
      return Object.freeze({
        key: string(field.key),
        label: string(field.label),
        type: oneOf(FIELD_TYPES)(field.type),
        role: text(field.role),
      })
    }),
  })
}

const readPerson = (value) => {
  check(isObject(value))
  return Object.freeze({
    employeeNumber: string(value.employeeNumber),
    fullName: text(value.fullName),
    jobTitle: text(value.jobTitle),
    department: text(value.department),
    canAct: bool(value.canAct),
  })
}
const readResolveIssue = (value) => {
  check(isObject(value))
  return Object.freeze({
    severity: oneOf(SEVERITIES)(value.severity),
    code: string(value.code),
    message: string(value.message),
  })
}

export function readLookupCheck(value) {
  check(isObject(value))
  return Object.freeze({
    lookupType: string(value.lookupType),
    lookupCode: text(value.lookupCode),
    people: list(value.people, (person) => {
      check(isObject(person))
      return Object.freeze({
        employeeNumber: string(person.employeeNumber),
        fullName: text(person.fullName),
        jobTitle: text(person.jobTitle),
        department: text(person.department),
        canAct: bool(person.canAct),
      })
    }),
    issues: list(value.issues, readResolveIssue),
  })
}

export function readResolveResult(value) {
  check(isObject(value))
  return Object.freeze({
    source: oneOf(['RECORD', 'VALUES'])(value.source),
    record: isObject(value.record)
      ? Object.freeze({
          found: bool(value.record.found),
          issues: list(value.record.issues ?? [], readIssue),
        })
      : null,
    values: isObject(value.values) ? { ...value.values } : {},
    route: isObject(value.route)
      ? Object.freeze({ id: string(value.route.id), name: string(value.route.name) })
      : null,
    levels: list(value.levels, (level) => {
      check(isObject(level))
      return Object.freeze({
        levelId: string(level.levelId),
        levelName: string(level.levelName),
        mode: string(level.mode),
        quorum: level.quorum ?? null,
        approvers: list(level.approvers, readPerson),
        fyi: list(level.fyi, readPerson),
        skipped: bool(level.skipped),
        skipReason: text(level.skipReason),
        issues: list(level.issues, readResolveIssue),
      })
    }),
    issues: list(value.issues, readResolveIssue),
  })
}

// --- email templates (M4b) ------------------------------------------------------------------------
export const TEMPLATE_EVENTS = Object.freeze([
  'SUBMITTED',
  'TASK_ASSIGNED',
  'FYI',
  'REMINDER',
  'ESCALATED',
  'TRANSFERRED',
  'RFI_REQUESTED',
  'RFI_ANSWERED',
  'APPROVED',
  'REJECTED',
  'RETURNED',
  'CANCELLED',
])

export function readTemplate(value) {
  check(isObject(value))
  return Object.freeze({
    templateId: id(value.templateId),
    templateCode: string(value.templateCode),
    templateName: string(value.templateName),
    eventCode: oneOf(TEMPLATE_EVENTS)(value.eventCode),
    description: text(value.description),
    isActive: bool(value.isActive),
    publishedVersionNo: optionalCount(value.publishedVersionNo),
    latestVersionNo: optionalCount(value.latestVersionNo),
    latestState: optionalOneOf(LIFECYCLE_STATES)(value.latestState),
    rowVersion: count(value.rowVersion),
    updatedAt: instant(value.updatedAt),
    updatedByName: text(value.updatedByName),
  })
}

const readTemplateVersion = (value) => {
  check(isObject(value))
  return Object.freeze({
    templateVersionId: id(value.templateVersionId),
    templateId: id(value.templateId),
    versionNo: count(value.versionNo),
    lifecycleState: oneOf(LIFECYCLE_STATES)(value.lifecycleState),
    submittedBy: optionalId(value.submittedBy),
    createdBy: optionalId(value.createdBy),
    updatedAt: instant(value.updatedAt),
    updatedByName: text(value.updatedByName),
    rowVersion: count(value.rowVersion),
  })
}

export function readTemplateDetail(value) {
  check(isObject(value))
  return Object.freeze({
    ...readTemplate(value),
    versions: list(value.versions, readTemplateVersion),
  })
}

export function readTemplateVersionDetail(value) {
  check(isObject(value) && isObject(value.config))
  return Object.freeze({
    ...readTemplateVersion(value),
    eventCode: oneOf(TEMPLATE_EVENTS)(value.eventCode),
    config: structuredClone(value.config),
    findings: list(value.findings, readFinding),
  })
}

export function readGlobalTemplatesSummary(value) {
  check(isObject(value))
  return Object.freeze({
    totalWorkflows: count(value.totalWorkflows),
    customizedWorkflows: count(value.customizedWorkflows),
    events: list(value.events, (entry) => {
      check(isObject(entry))
      const g = entry.globalTemplate
      return Object.freeze({
        eventCode: oneOf(TEMPLATE_EVENTS)(entry.eventCode),
        appliedWorkflows: count(entry.appliedWorkflows),
        customOverrides: count(entry.customOverrides),
        totalWorkflows: count(entry.totalWorkflows),
        globalTemplate: g
          ? Object.freeze({
              templateId: id(g.templateId),
              templateCode: string(g.templateCode),
              templateName: string(g.templateName),
              versionNo: count(g.versionNo),
              isActive: bool(g.isActive),
            })
          : null,
      })
    }),
  })
}

export function readGlobalApplyResult(value) {
  check(isObject(value))
  return Object.freeze({
    appliedEvents: optionalCount(value.appliedEvents),
    createdTemplates: optionalCount(value.createdTemplates),
    updatedTemplates: optionalCount(value.updatedTemplates),
    updatedVersions: count(value.updatedVersions),
    updatedWorkflows: count(value.updatedWorkflows),
    templateId: optionalId(value.templateId),
    eventCode: optionalOneOf(TEMPLATE_EVENTS)(value.eventCode),
    templateCode: text(value.templateCode),
  })
}

export function readTemplateVocabulary(value) {
  check(isObject(value))
  return Object.freeze({
    events: list(value.events, string),
    placeholders: list(value.placeholders, (p) => {
      check(isObject(p))
      return Object.freeze({
        name: string(p.name),
        label: string(p.label),
        events: list(p.events, string),
      })
    }),
    contextRecipients: list(value.contextRecipients, (r) => {
      check(isObject(r))
      return Object.freeze({
        who: string(r.who),
        label: string(r.label),
        events: list(r.events, string),
      })
    }),
  })
}

export function readRenderedEmail(value) {
  check(isObject(value))
  return Object.freeze({
    subject: string(value.subject),
    text: string(value.text),
    html: string(value.html),
  })
}

export function readReview(value) {
  check(isObject(value))
  return Object.freeze({
    reviewId: id(value.reviewId),
    action: string(value.action),
    fromState: optionalOneOf(LIFECYCLE_STATES)(value.fromState),
    toState: oneOf(LIFECYCLE_STATES)(value.toState),
    comment: text(value.comment),
    actorName: text(value.actorName),
    actedAt: instant(value.actedAt),
  })
}

// --- delegations (M5) ---------------------------------------------------------------------------
export const DELEGATION_SCOPES = Object.freeze(['ALL', 'FORM', 'WORKFLOW'])
export const DELEGATION_PHASE_CODES = Object.freeze(['UPCOMING', 'ACTIVE', 'EXPIRED', 'REVOKED'])
export const DELEGATION_ACTION_CODES = Object.freeze([
  'APPROVE',
  'REJECT',
  'RETURN',
  'FORWARD',
  'REASSIGN',
  'RFI',
])

export function readDelegation(value) {
  check(isObject(value))
  return Object.freeze({
    delegationId: id(value.delegationId),
    delegatorUserId: id(value.delegatorUserId),
    delegatorName: text(value.delegatorName),
    delegateUserId: id(value.delegateUserId),
    delegateName: text(value.delegateName),
    scopeType: oneOf(DELEGATION_SCOPES)(value.scopeType),
    formId: optionalId(value.formId),
    formName: text(value.formName),
    workflowId: optionalId(value.workflowId),
    workflowName: text(value.workflowName),
    allowedActions: list(value.allowedActions, oneOf(DELEGATION_ACTION_CODES)),
    startAt: string(instant(value.startAt)),
    endAt: string(instant(value.endAt)),
    reason: text(value.reason),
    phase: oneOf(DELEGATION_PHASE_CODES)(value.phase),
    revokedAt: instant(value.revokedAt),
    revokedByName: text(value.revokedByName),
    revokeReason: text(value.revokeReason),
    createdAt: instant(value.createdAt),
    createdBy: optionalId(value.createdBy),
    createdByName: text(value.createdByName),
    rowVersion: count(value.rowVersion),
  })
}

export function readDelegationPerson(value) {
  check(isObject(value))
  return Object.freeze({
    userId: id(value.userId),
    employeeNumber: string(value.employeeNumber),
    fullName: text(value.fullName),
    jobTitle: text(value.jobTitle),
    department: text(value.department),
  })
}

export function readDelegationOptions(value) {
  check(isObject(value))
  return Object.freeze({
    actions: list(value.actions, oneOf(DELEGATION_ACTION_CODES)),
    scopeTypes: list(value.scopeTypes, oneOf(DELEGATION_SCOPES)),
    maxDurationDays: count(value.maxDurationDays),
    forms: list(value.forms, (f) => {
      check(isObject(f))
      return Object.freeze({
        formId: id(f.formId),
        formCode: string(f.formCode),
        formName: string(f.formName),
      })
    }),
    workflows: list(value.workflows, (w) => {
      check(isObject(w))
      return Object.freeze({
        workflowId: id(w.workflowId),
        workflowCode: string(w.workflowCode),
        workflowName: string(w.workflowName),
      })
    }),
  })
}

// --- simulation (M6) -----------------------------------------------------------------------------
const optionalHours = (value) => (value === null || value === undefined ? null : count(value))
const names = (value) => list(value, (n) => text(n))

const readDelegationApplied = (value) => {
  if (value === null || value === undefined) return null
  check(isObject(value))
  return Object.freeze({
    holderUserId: id(value.holderUserId),
    holderName: text(value.holderName),
    chain: list(value.chain, (step) => {
      check(isObject(step))
      return Object.freeze({ fromName: text(step.fromName), toName: text(step.toName) })
    }),
    allowedActions: list(value.allowedActions, string),
  })
}

const readSimEmail = (value) => {
  check(isObject(value))
  const recipients = isObject(value.recipients) ? value.recipients : {}
  const readList = (entries) =>
    list(entries ?? [], (r) => {
      check(isObject(r))
      return Object.freeze({
        label: string(r.label),
        people: names(r.people),
        decidedLater: bool(r.decidedLater),
      })
    })
  return Object.freeze({
    event: oneOf(TEMPLATE_EVENTS)(value.event),
    templateCode: string(value.templateCode),
    versionNo: optionalCount(value.versionNo),
    problem: text(value.problem),
    subject: text(value.subject),
    text: text(value.text),
    html: text(value.html),
    recipients: Object.freeze({
      to: readList(recipients.to),
      cc: readList(recipients.cc),
      bcc: readList(recipients.bcc),
    }),
  })
}

/** The "who would approve" result plus delegations, actions, timings and rendered emails. */
export function readSimulationResult(value) {
  const base = readResolveResult(value)
  check(isObject(value) && Array.isArray(value.emails))
  return Object.freeze({
    ...base,
    at: string(instant(value.at)),
    levels: Object.freeze(
      base.levels.map((level, i) => {
        const raw = value.levels[i]
        check(isObject(raw) && isObject(raw.sla))
        return Object.freeze({
          ...level,
          approvers: Object.freeze(
            level.approvers.map((p, j) =>
              Object.freeze({
                ...p,
                delegation: readDelegationApplied(raw.approvers[j].delegation),
              }),
            ),
          ),
          actions: list(raw.actions, string),
          commentRequired: list(raw.commentRequired ?? [], string),
          sla: Object.freeze({
            dueHours: optionalHours(raw.sla.dueHours),
            reminderEveryHours: optionalHours(raw.sla.reminderEveryHours),
            escalateAfterHours: optionalHours(raw.sla.escalateAfterHours),
            dueAt: text(raw.sla.dueAt),
            firstReminderAt: text(raw.sla.firstReminderAt),
            escalationAt: text(raw.sla.escalationAt),
            escalateTo: list(raw.sla.escalateTo ?? [], readPerson),
          }),
        })
      }),
    ),
    emails: list(value.emails, readSimEmail),
  })
}

// --- runtime problems (E1) ------------------------------------------------------------------------
export const EXCEPTION_STATUSES = Object.freeze(['OPEN', 'RESOLVED', 'DISMISSED'])

export function readRuntimeException(value) {
  check(isObject(value))
  check(value.recordKey === null || value.recordKey === undefined || isObject(value.recordKey))
  return Object.freeze({
    exceptionId: id(value.exceptionId),
    formId: id(value.formId),
    formCode: text(value.formCode),
    formName: text(value.formName),
    instanceId: optionalId(value.instanceId),
    eventCode: text(value.eventCode),
    recordKey: value.recordKey ? Object.freeze({ ...value.recordKey }) : null,
    errorCode: string(value.errorCode),
    message: string(value.message),
    detail: isObject(value.detail) ? structuredClone(value.detail) : null,
    status: oneOf(EXCEPTION_STATUSES)(value.status),
    createdAt: instant(value.createdAt),
    createdByName: text(value.createdByName),
    resolvedAt: instant(value.resolvedAt),
    resolvedByName: text(value.resolvedByName),
    resolutionNote: text(value.resolutionNote),
    rowVersion: optionalCount(value.rowVersion),
  })
}

// --- approvals portal (E2) ------------------------------------------------------------------------
// WITHDRAWN: the requester pulled it back; SUPERSEDED: returned, corrected and resubmitted as a
// new round from level 1. Both are closed rounds.
export const REQUEST_STATUSES = Object.freeze([
  'IN_PROCESS',
  'RETURNED',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
  'WITHDRAWN',
  'SUPERSEDED',
])
export const WORKLIST_TABS = Object.freeze([
  'APPROVALS',
  'INFO_REQUESTED',
  'WAITING_INFO',
  'REQUESTS',
  'FYI',
  'HISTORY',
])
export const DECISION_ACTIONS = Object.freeze(['APPROVE', 'REJECT', 'RETURN'])
const NOTIFICATION_EVENT_CODE = /^[A-Z][A-Z0-9_]{0,23}$/

function notificationEventCode(value) {
  // Event codes can be extended by feature modules. Unknown well-formed codes
  // are rendered with the generic notification presentation instead of
  // invalidating the entire notification list.
  check(typeof value === 'string' && NOTIFICATION_EVENT_CODE.test(value))
  return value
}

export function readWorklistItem(value) {
  check(isObject(value))
  return Object.freeze({
    instanceId: id(value.instanceId),
    formName: string(value.formName),
    formCode: string(value.formCode),
    cycleNo: count(value.cycleNo),
    status: oneOf(REQUEST_STATUSES)(value.status),
    reference: text(value.reference),
    currentLevel: text(value.currentLevel),
    requesterName: text(value.requesterName),
    submittedAt: instant(value.submittedAt),
    completedAt: instant(value.completedAt),
    taskId: optionalId(value.taskId),
    assignedAt: instant(value.assignedAt),
    dueAt: instant(value.dueAt),
    onBehalfOfName: text(value.onBehalfOfName),
    informedAt: instant(value.informedAt),
    fyiLevel: text(value.fyiLevel),
    readAt: instant(value.readAt),
    outcome: text(value.outcome),
    decidedAt: instant(value.decidedAt),
    rfiId: optionalId(value.rfiId),
    askedAt: instant(value.askedAt),
    question: text(value.question),
    askedByName: text(value.askedByName),
    askedToName: text(value.askedToName),
  })
}

const readPersonRef = (p) => {
  check(isObject(p))
  return Object.freeze({
    employeeNumber: string(p.employeeNumber),
    fullName: text(p.fullName),
    userId: optionalId(p.userId),
  })
}

export function readNotification(value) {
  check(isObject(value))
  return Object.freeze({
    notificationId: id(value.notificationId),
    instanceId: id(value.instanceId),
    stageId: optionalId(value.stageId),
    taskId: optionalId(value.taskId),
    eventCode: notificationEventCode(value.eventCode),
    createdAt: instant(value.createdAt),
    readAt: instant(value.readAt),
    formName: string(value.formName),
    reference: text(value.reference),
    levelName: text(value.levelName),
    cycleNo: count(value.cycleNo),
  })
}

export function readNotificationRead(value) {
  check(isObject(value))
  return Object.freeze({
    notificationId: id(value.notificationId),
    readAt: instant(value.readAt),
  })
}

export function readRequest(value) {
  check(
    isObject(value) &&
      Array.isArray(value.stages) &&
      Array.isArray(value.tasks) &&
      Array.isArray(value.actions),
  )
  const myTask = value.myTask
  return Object.freeze({
    instanceId: id(value.instanceId),
    formName: string(value.formName),
    formCode: string(value.formCode),
    cycleNo: count(value.cycleNo),
    eventCode: string(value.eventCode),
    status: oneOf(REQUEST_STATUSES)(value.status),
    reference: text(value.reference),
    recordLink:
      typeof value.recordLink === 'string' &&
      value.recordLink.startsWith('/') &&
      !value.recordLink.startsWith('//')
        ? value.recordLink
        : null,
    requesterName: text(value.requesterName),
    requesterNumber: text(value.requesterNumber),
    submittedAt: instant(value.submittedAt),
    submittedByName: text(value.submittedByName),
    completedAt: instant(value.completedAt),
    fields: list(value.fields ?? [], (f) => {
      check(isObject(f))
      return Object.freeze({
        key: string(f.key),
        label: string(f.label),
        value: f.value === null || f.value === undefined ? null : String(f.value),
      })
    }),
    route: isObject(value.route)
      ? Object.freeze({ id: string(value.route.id), name: string(value.route.name) })
      : null,
    originalHierarchy: list(value.originalHierarchy ?? [], (l) => {
      check(isObject(l))
      return Object.freeze({
        levelId: string(l.levelId),
        levelName: string(l.levelName),
        skipped: bool(l.skipped),
        skipReason: text(l.skipReason),
        approvers: list(l.approvers ?? [], readPersonRef),
        fyi: list(l.fyi ?? [], readPersonRef),
      })
    }),
    stages: list(value.stages, (s) => {
      check(isObject(s))
      return Object.freeze({
        stageId: id(s.stageId),
        stageNo: count(s.stageNo),
        iterationNo: optionalCount(s.iterationNo) ?? 1,
        levelName: string(s.levelName),
        mode: string(s.mode),
        status: string(s.status),
        activatedAt: instant(s.activatedAt),
        completedAt: instant(s.completedAt),
      })
    }),
    tasks: list(value.tasks, (t) => {
      check(isObject(t))
      return Object.freeze({
        taskId: id(t.taskId),
        stageId: id(t.stageId),
        holderName: text(t.holderName),
        originalName: text(t.originalName),
        originalNumber: text(t.originalNumber),
        status: string(t.status),
        outcome: text(t.outcome),
        assignedAt: instant(t.assignedAt),
        dueAt: instant(t.dueAt),
        completedAt: instant(t.completedAt),
        rowVersion: optionalCount(t.rowVersion),
      })
    }),
    actions: list(value.actions, (a) => {
      check(isObject(a))
      return Object.freeze({
        actionId: id(a.actionId),
        actionCode: string(a.actionCode),
        actorName: text(a.actorName),
        toName: text(a.toName),
        comment: text(a.comment),
        detail: isObject(a.detail) ? structuredClone(a.detail) : null,
        actedAt: instant(a.actedAt),
      })
    }),
    canReassignAny: value.canReassignAny === true,
    canCancel: value.canCancel === true,
    // Stopping it is a withdrawal for the requester, a cancellation for an administrator.
    cancelAs: value.cancelAs === 'CANCEL' ? 'CANCEL' : 'WITHDRAW',
    rowVersion: optionalCount(value.rowVersion),
    requesterUserId: optionalId(value.requesterUserId),
    unreadFyiIds: list(value.unreadFyiIds ?? [], id),
    rfis: list(value.rfis ?? [], (q) => {
      check(isObject(q))
      return Object.freeze({
        rfiId: id(q.rfiId),
        askedByName: text(q.askedByName),
        askedToName: text(q.askedToName),
        question: string(q.question),
        answer: text(q.answer),
        status: oneOf(['OPEN', 'ANSWERED', 'CANCELLED'])(q.status),
        askedAt: instant(q.askedAt),
        answeredAt: instant(q.answeredAt),
      })
    }),
    openRfi:
      value.openRfi === null || value.openRfi === undefined
        ? null
        : (check(isObject(value.openRfi)),
          Object.freeze({
            rfiId: id(value.openRfi.rfiId),
            rowVersion: count(value.openRfi.rowVersion),
            canAnswer: bool(value.openRfi.canAnswer),
            canWithdraw: bool(value.openRfi.canWithdraw),
          })),
    myTask:
      myTask === null || myTask === undefined
        ? null
        : (check(isObject(myTask)),
          Object.freeze({
            taskId: id(myTask.taskId),
            rowVersion: count(myTask.rowVersion),
            levelName: string(myTask.levelName),
            decisions: list(myTask.decisions, oneOf(DECISION_ACTIONS)),
            transfers: list(myTask.transfers ?? [], oneOf(['FORWARD', 'REASSIGN'])),
            commentRequired: list(myTask.commentRequired ?? [], string),
            waitingForInformation: bool(myTask.waitingForInformation),
            canRequestInfo: myTask.canRequestInfo === true,
            // The form's own page for this step (an audit); null: decided on the request page.
            decideOn:
              typeof myTask.decideOn === 'string' && /^\/(?![/\\])/.test(myTask.decideOn)
                ? myTask.decideOn
                : null,
          })),
  })
}

// --- e-mails and recovery (E5) --------------------------------------------------------------------
// SENDING: claimed by a sender right now (only one sender can deliver an e-mail).
export const OUTBOX_STATUSES = Object.freeze(['PENDING', 'SENDING', 'FAILED', 'SENT', 'CANCELLED'])

export function readOutboxItem(value) {
  check(isObject(value))
  return Object.freeze({
    outboxId: id(value.outboxId),
    instanceId: id(value.instanceId),
    eventCode: string(value.eventCode),
    to: list(value.to ?? [], string),
    subject: string(value.subject),
    status: oneOf(OUTBOX_STATUSES)(value.status),
    attempts: count(value.attempts),
    lastError: text(value.lastError),
    createdAt: instant(value.createdAt),
    lastAttemptAt: instant(value.lastAttemptAt),
    sentAt: instant(value.sentAt),
    rowVersion: count(value.rowVersion),
    formName: text(value.formName),
    reference: text(value.reference),
  })
}

export function readSlaRun(value) {
  check(isObject(value))
  return Object.freeze(
    Object.fromEntries(
      [
        'checked',
        'reminders',
        'escalations',
        'waitingForInformation',
        'problems',
        'emailsSent',
        'emailsFailed',
      ].map((k) => [k, count(value[k])]),
    ),
  )
}

// --- monitoring (E6) -------------------------------------------------------------------------------
export function readMonitoredRequest(value) {
  check(isObject(value))
  return Object.freeze({
    ...readWorklistItem(value),
    requesterNumber: text(value.requesterNumber),
    waitingFor: text(value.waitingFor),
    nextDueAt: instant(value.nextDueAt),
    overdue: value.overdue === true,
    waitingForInformation: value.waitingForInformation === true,
  })
}

export function readMonitorSummary(value) {
  check(isObject(value) && isObject(value.byStatus))
  return Object.freeze({
    byStatus: Object.freeze(
      Object.fromEntries(Object.entries(value.byStatus).map(([k, n]) => [k, count(n)])),
    ),
    openTasks: count(value.openTasks),
    overdueTasks: count(value.overdueTasks),
    openQuestions: count(value.openQuestions),
    failedEmails: count(value.failedEmails),
    openProblems: count(value.openProblems),
    forms: list(value.forms ?? [], (f) => {
      check(isObject(f))
      return Object.freeze({
        formId: id(f.formId),
        formName: string(f.formName),
        running: count(f.running),
        total: count(f.total),
      })
    }),
  })
}

export function readExport(value) {
  check(isObject(value))
  check(typeof value.filename === 'string' && /^[\w.-]{1,100}\.csv$/.test(value.filename))
  return Object.freeze({
    filename: value.filename,
    rows: count(value.rows),
    truncated: bool(value.truncated),
    csv: string(value.csv),
  })
}
