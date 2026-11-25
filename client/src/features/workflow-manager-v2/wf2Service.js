// Workflow Manager V2 endpoints over the single shared API client. Every request uses the
// HttpOnly session; state-changing requests carry the session CSRF token (the client's
// default). Unsafe requests are never retried automatically.
// Relative imports keep this module loadable by the Node-native tests.
import { ApiError, apiClient } from '../../services/api/apiClient.js'
import {
  ID_PATTERN,
  list,
  readColumnValue,
  readForm,
  readMappingDetail,
  readMappingVersion,
  readModuleOption,
  readOverview,
  readPage,
  readPreview,
  readReview,
  readSampleKey,
  readSourceDetail,
  readSourceObject,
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
])

// Path identifiers are Oracle NUMBER(19,0) values kept as decimal strings.
export function segment(value) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw new ApiError('The selected record is invalid.', { code: 'INVALID_ID' })
  }
  return value
}

const ORACLE_NAME = /^[A-Z][A-Z0-9_$#]{0,127}$/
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
  const form = (formId) => `${BASE}/forms/${segment(formId)}`
  const mappings = (formId) => `${form(formId)}/mappings`
  const mapping = (formId, mappingId) => `${mappings(formId)}/${segment(mappingId)}`
  const source = (objectName) => `${BASE}/lookups/source-objects/${oracleName(objectName)}`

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
      const { data } = await client.get(`${source(objectName)}/columns/${oracleName(column)}/values`, {
        signal,
      })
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
      const body = cloneFromMappingId ? { cloneFromMappingId: segment(cloneFromMappingId) } : { config }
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
  })
}

export const wf2Service = createWf2Service({ client: apiClient })
