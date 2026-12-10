// Workflow Manager V2 endpoints over the single shared API client. Every request uses the
// HttpOnly session; state-changing requests carry the session CSRF token (the client's
// default). Unsafe requests are never retried automatically.
// Relative imports keep this module loadable by the Node-native tests.
import { ApiError, apiClient } from '../../services/api/apiClient.js'
import {
  ID_PATTERN,
  check,
  count,
  id,
  isObject,
  list,
  string,
  readColumnValue,
  readDelegation,
  readExport,
  readMonitorSummary,
  readMonitoredRequest,
  readOutboxItem,
  readSlaRun,
  readRequest,
  readNotification,
  readNotificationRead,
  readWorklistItem,
  readRuntimeException,
  readDelegationOptions,
  readDelegationPerson,
  readEmployee,
  readForm,
  readFormFields,
  readMappingDetail,
  readMappingVersion,
  readLookupCheck,
  readFormCodeOption,
  readModuleOption,
  readOverview,
  readPage,
  readPreview,
  readResolveResult,
  readResolver,
  readRenderedEmail,
  readReview,
  readRole,
  readSampleKey,
  readSimulationResult,
  readSourceDetail,
  readSourceObject,
  readTemplate,
  readTemplateDetail,
  readTemplateVersionDetail,
  readTemplateVocabulary,
  readGlobalApplyResult,
  readGlobalTemplatesSummary,
  readWorkflow,
  readWorkflowDetail,
  readWorkflowVersionDetail,
} from './wf2Contract.js'

export const BASE = '/workflow-v2'

/** Publication actions of a versioned object (path segment of the action route). */
export const PUBLICATION_PATHS = Object.freeze([
  'submit',
  'withdraw',
  'approve',
  'request-changes',
  'publish',
  'retire',
  'publish-now',
])

// Path identifiers are Oracle NUMBER(19,0) values kept as decimal strings.
export function segment(value, label = 'record') {
  // IDs are decimal strings on the wire. Some callers hold a numeric ID (URL parsing,
  // optimistic responses), so normalise it here instead of failing the whole action.
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value)
  const text = typeof value === 'string' ? value.trim() : ''
  if (!ID_PATTERN.test(text)) {
    throw new ApiError('The selected record is invalid.', {
      code: 'INVALID_ID',
      details: [{ detail: `Invalid ${label}: ${String(value)}` }],
    })
  }
  return text
}

const ORACLE_NAME = /^[A-Z][A-Z0-9_$#]{0,127}$/
// A workflow step (decision, transfer, question, cancellation) writes the whole next level in one
// transaction; it is given longer than an ordinary call, so a slow database link is not reported
// as an unconfirmed save.
export const WORKFLOW_STEP_TIMEOUT_MS = 60_000
const STEP = { timeout: WORKFLOW_STEP_TIMEOUT_MS }
function oracleName(value) {
  if (typeof value !== 'string' || !ORACLE_NAME.test(value)) {
    throw new ApiError('The selected source is invalid.', { code: 'INVALID_ID' })
  }
  return value
}

// Only defined values are sent; empty strings mean "no filter".
export function query(values) {
  return Object.fromEntries(
    Object.entries(values).filter(
      ([, value]) => value !== undefined && value !== null && value !== '',
    ),
  )
}

export function rowVersionOf(rowVersion) {
  if (!Number.isInteger(rowVersion) || rowVersion < 1) {
    throw new ApiError('The record version is invalid. Reload and try again.', {
      code: 'INVALID_REQUEST',
    })
  }
  return rowVersion
}

export function createWf2Service({ client }) {
  const form = (formId) => `${BASE}/forms/${segment(formId, 'form')}`
  const mappings = (formId) => `${form(formId)}/mappings`
  const mapping = (formId, mappingId) => `${mappings(formId)}/${segment(mappingId, 'mapping')}`
  const workflow = (workflowId) => `${BASE}/workflows/${segment(workflowId, 'workflow')}`
  const workflowVersion = (workflowId, versionId) =>
    `${workflow(workflowId)}/versions/${segment(versionId, 'workflow version')}`
  const template = (templateId) => `${BASE}/templates/${segment(templateId, 'template')}`
  const templateVersion = (templateId, versionId) =>
    `${template(templateId)}/versions/${segment(versionId, 'template version')}`
  const delegations = (admin) => `${BASE}/${admin ? 'delegations' : 'my/delegations'}`
  const source = (objectName) => `${BASE}/lookups/source-objects/${oracleName(objectName)}`

  return Object.freeze({
    async getOverview({ signal } = {}) {
      const { data } = await client.get(`${BASE}/overview`, { signal })
      return readOverview(data)
    },

    // --- Forms ---------------------------------------------------------------------------------
    async listForms(
      { page, pageSize, search, moduleCode, status, sortBy, sortDir } = {},
      { signal } = {},
    ) {
      const result = await client.get(`${BASE}/forms`, {
        params: query({ page, pageSize, search, moduleCode, status, sortBy, sortDir }),
        signal,
      })
      return readPage(result, readForm)
    },
    async getForm(formId, { signal } = {}) {
      const { data } = await client.get(form(formId), { signal })
      return readForm(data)
    },
    async listModules({ signal } = {}) {
      const { data } = await client.get(`${BASE}/lookups/modules`, { signal })
      return list(data, readModuleOption)
    },
    async listFormCodes({ signal } = {}) {
      const { data } = await client.get(`${BASE}/lookups/form-codes`, { signal })
      return list(data, readFormCodeOption)
    },
    async createForm(values) {
      const { data } = await client.post(`${BASE}/forms`, values)
      return readForm(data)
    },
    async updateForm(formId, values, rowVersion) {
      const { data } = await client.put(form(formId), {
        ...values,
        rowVersion: rowVersionOf(rowVersion),
      })
      return readForm(data)
    },
    async setFormActive(formId, active, rowVersion) {
      const { data } = await client.post(`${form(formId)}/${active ? 'activate' : 'deactivate'}`, {
        rowVersion: rowVersionOf(rowVersion),
      })
      return readForm(data)
    },
    async deleteForm(formId) {
      await client.delete(form(formId))
    },
    async setFormRuntime(formId, enabled, { rowVersion, confirmation = false, note = null }) {
      const body = { rowVersion: rowVersionOf(rowVersion), note }
      if (enabled) body.confirmation = confirmation === true
      const { data } = await client.post(
        `${form(formId)}/runtime/${enabled ? 'enable' : 'disable'}`,
        body,
      )
      return readForm(data)
    },

    // --- Form data mapping (M2) ----------------------------------------------------------------
    async listSourceObjects(search, { signal } = {}) {
      const { data } = await client.get(`${BASE}/lookups/source-objects`, {
        params: query({ search }),
        signal,
      })
      return list(data, readSourceObject)
    },
    async describeSourceObject(objectName, { signal } = {}) {
      const { data } = await client.get(source(objectName), { signal })
      return readSourceDetail(data)
    },
    async columnValues(objectName, column, { signal } = {}) {
      const { data } = await client.get(
        `${source(objectName)}/columns/${oracleName(column)}/values`,
        {
          signal,
        },
      )
      return list(data, readColumnValue)
    },
    async listMappings(formId, { signal } = {}) {
      const { data } = await client.get(mappings(formId), { signal })
      return list(data, readMappingVersion)
    },
    async getMapping(formId, mappingId, { signal } = {}) {
      const { data } = await client.get(mapping(formId, mappingId), { signal })
      return readMappingDetail(data)
    },
    async createMapping(formId, { config, cloneFromMappingId } = {}) {
      const body = cloneFromMappingId
        ? { cloneFromMappingId: segment(cloneFromMappingId) }
        : { config }
      const { data } = await client.post(mappings(formId), body)
      return readMappingDetail(data)
    },
    async updateMapping(formId, mappingId, config, rowVersion) {
      const { data } = await client.put(mapping(formId, mappingId), {
        config,
        rowVersion: rowVersionOf(rowVersion),
      })
      return readMappingDetail(data)
    },
    async deleteMapping(formId, mappingId, rowVersion) {
      await client.delete(mapping(formId, mappingId), {
        params: { rowVersion: rowVersionOf(rowVersion) },
      })
    },
    async sampleKeys(formId, mappingId, { signal } = {}) {
      const { data } = await client.get(`${mapping(formId, mappingId)}/sample-keys`, { signal })
      return list(data, readSampleKey)
    },
    async previewMapping(formId, mappingId, key) {
      const { data } = await client.post(`${mapping(formId, mappingId)}/preview`, { key })
      return readPreview(data)
    },
    async mappingHistory(formId, mappingId, { signal } = {}) {
      const { data } = await client.get(`${mapping(formId, mappingId)}/history`, { signal })
      return list(data, readReview)
    },
    /** action: one of PUBLICATION_PATHS. */
    /** Publishes a data mapping directly (no review): DRAFT — or an old REVIEW/APPROVED — → PUBLISHED. */
    async publishMapping(formId, mappingId, rowVersion) {
      const { data } = await client.post(`${mapping(formId, mappingId)}/publish-now`, {
        rowVersion: rowVersionOf(rowVersion),
        comment: null,
      })
      return readMappingDetail(data)
    },
    async mappingAction(formId, mappingId, action, { rowVersion, comment = null }) {
      if (!PUBLICATION_PATHS.includes(action)) {
        throw new ApiError('The selected action is invalid.', { code: 'INVALID_REQUEST' })
      }
      const { data } = await client.post(`${mapping(formId, mappingId)}/${action}`, {
        rowVersion: rowVersionOf(rowVersion),
        comment,
      })
      return readMappingDetail(data)
    },

    // --- Workflow designer (M3) ----------------------------------------------------------------
    async resolvers({ signal } = {}) {
      const { data } = await client.get(`${BASE}/lookups/resolvers`, { signal })
      return list(data, readResolver)
    },
    async searchEmployees(search, { signal } = {}) {
      const { data } = await client.get(`${BASE}/lookups/employees`, { params: { search }, signal })
      return list(data, readEmployee)
    },
    async listRoles({ signal } = {}) {
      const { data } = await client.get(`${BASE}/lookups/roles`, { signal })
      return list(data, readRole)
    },
    async checkApproverList(lookupType, lookupCode = '', { signal } = {}) {
      const { data } = await client.get(`${BASE}/lookups/approver-list/check`, {
        params: query({ lookupType, lookupCode }),
        signal,
      })
      return readLookupCheck(data)
    },
    async formFields(formId, { signal } = {}) {
      const { data } = await client.get(`${BASE}/lookups/form-fields/${segment(formId)}`, {
        signal,
      })
      return readFormFields(data)
    },
    async listWorkflows(
      { page, pageSize, search, status, sortBy, sortDir, formId } = {},
      { signal } = {},
    ) {
      const result = await client.get(`${BASE}/workflows`, {
        params: query({ page, pageSize, search, status, sortBy, sortDir, formId }),
        signal,
      })
      return readPage(result, readWorkflow)
    },
    async getWorkflow(workflowId, { signal } = {}) {
      const { data } = await client.get(workflow(workflowId), { signal })
      return readWorkflowDetail(data)
    },
    async createWorkflow(values) {
      const { data } = await client.post(`${BASE}/workflows`, values)
      return readWorkflowDetail(data)
    },
    async updateWorkflow(workflowId, values, rowVersion) {
      const { data } = await client.put(workflow(workflowId), {
        ...values,
        rowVersion: rowVersionOf(rowVersion),
      })
      return readWorkflowDetail(data)
    },
    async deleteWorkflow(workflowId) {
      await client.delete(workflow(workflowId))
    },
    async setWorkflowActive(workflowId, active, rowVersion) {
      const { data } = await client.post(
        `${workflow(workflowId)}/${active ? 'activate' : 'deactivate'}`,
        {
          rowVersion: rowVersionOf(rowVersion),
        },
      )
      return readWorkflowDetail(data)
    },
    async cloneWorkflow(workflowId, { workflowCode, workflowName, fromVersionId }) {
      const { data } = await client.post(`${workflow(workflowId)}/clone`, {
        workflowCode,
        workflowName,
        fromVersionId: segment(fromVersionId),
      })
      return readWorkflowDetail(data)
    },
    async createWorkflowVersion(workflowId, cloneFromVersionId) {
      const { data } = await client.post(`${workflow(workflowId)}/versions`, {
        cloneFromVersionId: segment(cloneFromVersionId),
      })
      return readWorkflowVersionDetail(data)
    },
    async getWorkflowVersion(workflowId, versionId, { signal } = {}) {
      const { data } = await client.get(workflowVersion(workflowId, versionId), { signal })
      return readWorkflowVersionDetail(data)
    },
    async updateWorkflowVersion(
      workflowId,
      versionId,
      { designMode, config, bindings, effectiveFrom, effectiveTo },
      rowVersion,
    ) {
      const { data } = await client.put(workflowVersion(workflowId, versionId), {
        designMode,
        config,
        bindings: bindings.map(({ formId, eventCode, scopeKey, fieldMap }) => ({
          formId,
          eventCode,
          scopeKey,
          fieldMap,
        })),
        effectiveFrom: effectiveFrom ?? null,
        effectiveTo: effectiveTo ?? null,
        rowVersion: rowVersionOf(rowVersion),
      })
      return readWorkflowVersionDetail(data)
    },
    async deleteWorkflowVersion(workflowId, versionId, rowVersion) {
      await client.delete(workflowVersion(workflowId, versionId), {
        params: { rowVersion: rowVersionOf(rowVersion) },
      })
    },
    /** Who would approve: { formId, key } (a real record) or { values } (typed workflow values). */
    async resolveWorkflowVersion(workflowId, versionId, body) {
      const { data } = await client.post(
        `${workflowVersion(workflowId, versionId)}/resolve`,
        body,
        {
          retryRead: true,
        },
      )
      return readResolveResult(data)
    },
    /** Read-only simulation (M6): nothing is saved or sent. `at` is an optional ISO moment. */
    async simulateWorkflowVersion(workflowId, versionId, body) {
      const { data } = await client.post(
        `${workflowVersion(workflowId, versionId)}/simulate`,
        body,
        {
          retryRead: true,
        },
      )
      return readSimulationResult(data)
    },
    async workflowHistory(workflowId, versionId, { signal } = {}) {
      const { data } = await client.get(`${workflowVersion(workflowId, versionId)}/history`, {
        signal,
      })
      return list(data, readReview)
    },
    // --- Email templates (M4b) ------------------------------------------------------------------
    async templateVocabulary({ signal } = {}) {
      const { data } = await client.get(`${BASE}/lookups/template-vocabulary`, { signal })
      return readTemplateVocabulary(data)
    },
    async listTemplates(
      { page, pageSize, search, status, eventCode, sortBy, sortDir } = {},
      { signal } = {},
    ) {
      const result = await client.get(`${BASE}/templates`, {
        params: query({ page, pageSize, search, status, eventCode, sortBy, sortDir }),
        signal,
      })
      return readPage(result, readTemplate)
    },
    async getTemplate(templateId, { signal } = {}) {
      const { data } = await client.get(template(templateId), { signal })
      return readTemplateDetail(data)
    },
    async createTemplate(values) {
      const { data } = await client.post(`${BASE}/templates`, values)
      return readTemplateDetail(data)
    },
    async setTemplateActive(templateId, active, rowVersion) {
      const { data } = await client.post(
        `${template(templateId)}/${active ? 'activate' : 'deactivate'}`,
        {
          rowVersion: rowVersionOf(rowVersion),
        },
      )
      return readTemplateDetail(data)
    },
    async deleteTemplate(templateId) {
      await client.delete(template(templateId))
    },
    async createTemplateVersion(templateId, cloneFromVersionId) {
      const { data } = await client.post(`${template(templateId)}/versions`, {
        cloneFromVersionId: segment(cloneFromVersionId),
      })
      return readTemplateVersionDetail(data)
    },
    async getTemplateVersion(templateId, versionId, { formId, signal } = {}) {
      const { data } = await client.get(templateVersion(templateId, versionId), {
        params: query({ formId }),
        signal,
      })
      return readTemplateVersionDetail(data)
    },
    async updateTemplateVersion(templateId, versionId, config, rowVersion, formId) {
      const { data } = await client.put(
        templateVersion(templateId, versionId),
        {
          config,
          rowVersion: rowVersionOf(rowVersion),
        },
        { params: query({ formId }) },
      )
      return readTemplateVersionDetail(data)
    },
    async deleteTemplateVersion(templateId, versionId, rowVersion) {
      await client.delete(templateVersion(templateId, versionId), {
        params: { rowVersion: rowVersionOf(rowVersion) },
      })
    },
    async previewDraftTemplate(config, fields = {}, history = [], eventCode = null) {
      const { data } = await client.post(`${BASE}/templates/preview-draft`, {
        config,
        fields,
        history,
        ...(eventCode ? { eventCode } : {}),
      })
      return readRenderedEmail(data)
    },
    async previewTemplate(templateId, versionId, fields = {}) {
      const { data } = await client.post(`${templateVersion(templateId, versionId)}/preview`, {
        fields,
      })
      return readRenderedEmail(data)
    },
    async testSendTemplate(templateId, versionId, fields = {}) {
      const { data } = await client.post(`${templateVersion(templateId, versionId)}/test-send`, {
        fields,
      })
      return {
        sent: data?.sent === true,
        redirectedToTestMailbox: data?.redirectedToTestMailbox === true,
      }
    },
    async templateHistory(templateId, versionId, { signal } = {}) {
      const { data } = await client.get(`${templateVersion(templateId, versionId)}/history`, {
        signal,
      })
      return list(data, readReview)
    },
    async templateAction(templateId, versionId, action, { rowVersion, comment = null, formId }) {
      if (!PUBLICATION_PATHS.includes(action)) {
        throw new ApiError('The selected action is invalid.', { code: 'INVALID_REQUEST' })
      }
      const { data } = await client.post(
        `${templateVersion(templateId, versionId)}/${action}`,
        {
          rowVersion: rowVersionOf(rowVersion),
          comment,
        },
        { params: query({ formId }) },
      )
      return readTemplateVersionDetail(data)
    },
    async getGlobalTemplates({ signal } = {}) {
      const { data } = await client.get(`${BASE}/templates/global`, { signal })
      return readGlobalTemplatesSummary(data)
    },
    async applyGlobalTemplate(templateId, { resetOverrides = true } = {}) {
      const { data } = await client.post(`${template(templateId)}/apply-global`, {
        resetOverrides: resetOverrides === true,
      })
      return readGlobalApplyResult(data)
    },
    async applyGlobalStandard({ resetOverrides = true, overwriteCustom = false } = {}) {
      const { data } = await client.post(`${BASE}/templates/global-standard`, {
        resetOverrides: resetOverrides === true,
        overwriteCustom: overwriteCustom === true,
      })
      return readGlobalApplyResult(data)
    },
    async workflowAction(workflowId, versionId, action, { rowVersion, comment = null }) {
      if (!PUBLICATION_PATHS.includes(action)) {
        throw new ApiError('The selected action is invalid.', { code: 'INVALID_REQUEST' })
      }
      const { data } = await client.post(`${workflowVersion(workflowId, versionId)}/${action}`, {
        rowVersion: rowVersionOf(rowVersion),
        comment,
      })
      return readWorkflowVersionDetail(data)
    },

    // --- Approvals portal (E2) ----------------------------------------------------------------------
    async worklist({ tab, page, pageSize } = {}, { signal } = {}) {
      const result = await client.get(`${BASE}/worklist`, {
        params: query({ tab, page, pageSize }),
        signal,
      })
      return readPage(result, readWorklistItem)
    },
    async listNotifications({ page, pageSize, readStatus, category } = {}, { signal } = {}) {
      const result = await client.get(`${BASE}/notifications`, {
        params: query({ page, pageSize, readStatus, category }),
        signal,
      })
      return readPage(result, readNotification)
    },
    async unreadNotificationCount({ signal } = {}) {
      const { data } = await client.get(`${BASE}/notifications/unread-count`, { signal })
      check(isObject(data))
      return count(data.unreadCount)
    },
    async markNotificationRead(notificationId) {
      const { data } = await client.post(
        `${BASE}/notifications/${segment(notificationId, 'notification')}/read`,
        {},
      )
      return readNotificationRead(data)
    },
    async markAllNotificationsRead() {
      const { data } = await client.post(`${BASE}/notifications/read-all`, {})
      check(isObject(data))
      return count(data.updatedCount)
    },
    async getRequest(instanceId, { signal } = {}) {
      const { data } = await client.get(`${BASE}/requests/${segment(instanceId)}`, { signal })
      return readRequest(data)
    },
    async decide(taskId, { action, comment = null, rowVersion }) {
      const { data } = await client.post(
        `${BASE}/tasks/${segment(taskId)}/decision`,
        {
          action,
          comment,
          rowVersion: rowVersionOf(rowVersion),
        },
        STEP,
      )
      return readRequest(data)
    },

    // --- Transfers (E3) ------------------------------------------------------------------------------
    async searchTaskPeople(search, { signal } = {}) {
      const { data } = await client.get(`${BASE}/worklist/people`, { params: { search }, signal })
      return list(data, readDelegationPerson)
    },
    async transfer(taskId, { kind, toUserId, comment = null, rowVersion }) {
      const { data } = await client.post(
        `${BASE}/tasks/${segment(taskId)}/transfer`,
        {
          kind,
          toUserId: segment(toUserId),
          comment,
          rowVersion: rowVersionOf(rowVersion),
        },
        STEP,
      )
      return readRequest(data)
    },

    // --- Requests for information and FYI (E4) -----------------------------------------------------
    async askInfo(taskId, { toUserId = null, question, rowVersion }) {
      const { data } = await client.post(
        `${BASE}/tasks/${segment(taskId)}/rfi`,
        {
          toUserId: toUserId ? segment(toUserId) : null,
          question,
          rowVersion: rowVersionOf(rowVersion),
        },
        STEP,
      )
      return readRequest(data)
    },
    async answerInfo(rfiId, { answer, rowVersion }) {
      const { data } = await client.post(
        `${BASE}/rfis/${segment(rfiId)}/answer`,
        { answer, rowVersion: rowVersionOf(rowVersion) },
        STEP,
      )
      return readRequest(data)
    },
    async withdrawInfo(rfiId, { rowVersion, comment = null }) {
      const { data } = await client.post(
        `${BASE}/rfis/${segment(rfiId)}/withdraw`,
        { rowVersion: rowVersionOf(rowVersion), comment },
        STEP,
      )
      return readRequest(data)
    },
    async markFyiRead(instanceId) {
      const { data } = await client.post(`${BASE}/requests/${segment(instanceId)}/fyi-read`, {})
      return readRequest(data)
    },

    // --- E-mails, reminders and recovery (E5) --------------------------------------------------------
    async listOutbox({ page, pageSize, status } = {}, { signal } = {}) {
      const result = await client.get(`${BASE}/outbox`, {
        params: query({ page, pageSize, status }),
        signal,
      })
      return readPage(result, readOutboxItem)
    },
    async outboxSummary({ signal } = {}) {
      const { data } = await client.get(`${BASE}/outbox/summary`, { signal })
      check(isObject(data))
      return Object.freeze(Object.fromEntries(Object.entries(data).map(([k, n]) => [k, count(n)])))
    },
    async sendPendingEmails() {
      const { data } = await client.post(`${BASE}/outbox/send-pending`, {})
      return { sent: count(data?.sent), failed: count(data?.failed) }
    },
    async retryEmail(outboxId) {
      const { data } = await client.post(`${BASE}/outbox/${segment(outboxId)}/retry`, {})
      return readOutboxItem(data)
    },
    async cancelEmail(outboxId, rowVersion) {
      const { data } = await client.post(`${BASE}/outbox/${segment(outboxId)}/cancel`, {
        rowVersion: rowVersionOf(rowVersion),
      })
      return readOutboxItem(data)
    },
    async runSla() {
      const { data } = await client.post(`${BASE}/recovery/run-sla`, {})
      return readSlaRun(data)
    },
    async closeException(exceptionId, { status, note = null, rowVersion }) {
      const { data } = await client.post(`${BASE}/exceptions/${segment(exceptionId)}/close`, {
        status,
        note,
        rowVersion: rowVersionOf(rowVersion),
      })
      return { exceptionId: id(data?.exceptionId), status: string(data?.status) }
    },

    // --- Monitoring, export and cancelling (E6) -------------------------------------------------------
    async monitorRequests(
      { page, pageSize, status, formId, overdue, search } = {},
      { signal } = {},
    ) {
      const result = await client.get(`${BASE}/monitor/requests`, {
        params: query({
          page,
          pageSize,
          status,
          formId,
          overdue: overdue ? 'true' : undefined,
          search,
        }),
        signal,
      })
      return readPage(result, readMonitoredRequest)
    },
    async monitorSummary({ signal } = {}) {
      const { data } = await client.get(`${BASE}/monitor/summary`, { signal })
      return readMonitorSummary(data)
    },
    async exportRequests({ status, formId, overdue, search } = {}) {
      const { data } = await client.get(`${BASE}/monitor/export`, {
        params: query({ status, formId, overdue: overdue ? 'true' : undefined, search }),
      })
      return readExport(data)
    },
    async cancelRequest(instanceId, { comment, rowVersion }) {
      const { data } = await client.post(
        `${BASE}/requests/${segment(instanceId)}/cancel`,
        {
          comment,
          rowVersion: rowVersionOf(rowVersion),
        },
        STEP,
      )
      return readRequest(data)
    },

    // --- Runtime problems (E1) ---------------------------------------------------------------------
    async listExceptions({ page, pageSize, status } = {}, { signal } = {}) {
      const result = await client.get(`${BASE}/exceptions`, {
        params: query({ page, pageSize, status }),
        signal,
      })
      return readPage(result, readRuntimeException)
    },

    // --- Delegations (M5): `admin` selects /delegations (anyone's) over /my/delegations -------------
    async delegationOptions(admin, { signal } = {}) {
      const { data } = await client.get(`${delegations(admin)}/options`, { signal })
      return readDelegationOptions(data)
    },
    async searchDelegationPeople(admin, search, { signal } = {}) {
      const { data } = await client.get(`${delegations(admin)}/people`, {
        params: { search },
        signal,
      })
      return list(data, readDelegationPerson)
    },
    async listDelegations(
      admin,
      { page, pageSize, direction, phase, search } = {},
      { signal } = {},
    ) {
      const result = await client.get(delegations(admin), {
        params: query(
          admin ? { page, pageSize, phase, search } : { page, pageSize, direction, phase },
        ),
        signal,
      })
      return readPage(result, readDelegation)
    },
    async createDelegation(admin, values) {
      const { data } = await client.post(delegations(admin), values)
      return readDelegation(data)
    },
    async updateDelegation(admin, delegationId, values, rowVersion) {
      const { data } = await client.put(`${delegations(admin)}/${segment(delegationId)}`, {
        ...values,
        rowVersion: rowVersionOf(rowVersion),
      })
      return readDelegation(data)
    },
    async revokeDelegation(admin, delegationId, rowVersion, reason = null) {
      const { data } = await client.post(`${delegations(admin)}/${segment(delegationId)}/revoke`, {
        rowVersion: rowVersionOf(rowVersion),
        reason,
      })
      return readDelegation(data)
    },
  })
}

export const wf2Service = createWf2Service({ client: apiClient })
