// Response readers for the Workflow Manager V2 API (server/docs/openapi/openapi.yaml:
// /api/v1/workflow-v2). Only documented fields are kept, identifiers stay decimal
// strings, and a response that does not match is rejected as a whole rather than guessed at.
// Relative imports keep this module loadable by the Node-native tests.
import { ApiError } from '../../services/api/apiClient.js'

export const ID_PATTERN = /^[1-9][0-9]{0,18}$/
export const LIFECYCLE_STATES = Object.freeze(['DRAFT', 'REVIEW', 'APPROVED', 'PUBLISHED', 'RETIRED'])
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
export const optionalCount = (value) => (value === null || value === undefined ? null : count(value))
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
  return Object.freeze(
    Object.fromEntries(Object.entries(value).map(([key, n]) => [key, count(n)])),
  )
}

export function readPage(result, reader) {
  check(isObject(result?.pagination))
  return Object.freeze({ items: list(result.data, reader), pagination: result.pagination })
}

// --- forms -------------------------------------------------------------------------------------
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
