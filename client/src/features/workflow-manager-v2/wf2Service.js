// Workflow Manager V2 endpoints over the single shared API client. Every request uses the
// HttpOnly session; state-changing requests carry the session CSRF token (the client's
// default). Unsafe requests are never retried automatically.
// Relative imports keep this module loadable by the Node-native tests.
import { ApiError, apiClient } from '../../services/api/apiClient.js'
import { ID_PATTERN, list, readForm, readModuleOption, readOverview, readPage } from './wf2Contract.js'

export const BASE = '/workflow-v2'

// Path identifiers are Oracle NUMBER(19,0) values kept as decimal strings.
export function segment(value) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw new ApiError('The selected record is invalid.', { code: 'INVALID_ID' })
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
  const form = (formId) => `${BASE}/forms/${segment(formId)}`

  return Object.freeze({
    async getOverview({ signal } = {}) {
      const { data } = await client.get(`${BASE}/overview`, { signal })
      return readOverview(data)
    },

    // --- Forms ---------------------------------------------------------------------------------
    async listForms({ page, pageSize, search, moduleCode, status, sortBy, sortDir } = {}, { signal } = {}) {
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
    async createForm(values) {
      const { data } = await client.post(`${BASE}/forms`, values)
      return readForm(data)
    },
    async updateForm(formId, values, rowVersion) {
      const { data } = await client.put(form(formId), { ...values, rowVersion: rowVersionOf(rowVersion) })
      return readForm(data)
    },
    async setFormActive(formId, active, rowVersion) {
      const { data } = await client.post(`${form(formId)}/${active ? 'activate' : 'deactivate'}`, {
        rowVersion: rowVersionOf(rowVersion),
      })
      return readForm(data)
    },
    async setFormRuntime(formId, enabled, { rowVersion, confirmation = false, note = null }) {
      const body = { rowVersion: rowVersionOf(rowVersion), note }
      if (enabled) body.confirmation = confirmation === true
      const { data } = await client.post(`${form(formId)}/runtime/${enabled ? 'enable' : 'disable'}`, body)
      return readForm(data)
    },
  })
}

export const wf2Service = createWf2Service({ client: apiClient })
