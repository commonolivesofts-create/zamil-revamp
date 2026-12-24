// One service per form over the proposed /api/v1/quality-technical/<form> resource. The paths
// are proposals until phase 2 agrees the API; the pages only use these functions.
import { apiClient } from '../../../services/api/apiClient.js'
import { createLazyClient } from '../../../services/api/lazyClient.js'
import {
  invalidResponse,
  pageOf,
  params,
  segment,
  text,
} from '../../hr/employee-services/shared/formRecords.js'
import { QT_DEMO } from './qtConfig.js'
import { formBody, readMeta, readRecord } from './qtSpec.js'

const readOption = (item) => {
  if (!text(item?.value)) throw invalidResponse('option list')
  return Object.freeze({
    ...item,
    value: text(item.value),
    label: text(item.label) || text(item.value),
  })
}
export const readLookups = (data) => {
  if (!data || typeof data !== 'object') throw invalidResponse('option list')
  return Object.freeze(
    Object.fromEntries(
      Object.entries(data).map(([name, list]) => {
        if (!Array.isArray(list)) throw invalidResponse('option list')
        return [name, Object.freeze(list.map(readOption))]
      }),
    ),
  )
}

export function createQualityService({ spec, client }) {
  const at = (id, action) => `${spec.base}/${segment(id)}${action ? `/${action}` : ''}`
  const read = async (request) => readRecord(spec, (await request).data)
  return Object.freeze({
    getLookups: async ({ signal } = {}) =>
      readLookups((await client.get(`${spec.base}/lookups`, { signal })).data),
    getById: (id, { signal } = {}) => read(client.get(at(id), { signal })),
    // A row is a record without its structured fields: { …meta, form }.
    async list({ page = 1, limit = 25, dateFrom, dateTo, ...filters } = {}, { signal } = {}) {
      const { data } = await client.get(spec.base, {
        params: params({
          page,
          pageSize: limit,
          from: dateFrom,
          to: dateTo,
          ...Object.fromEntries(spec.filters.map((name) => [name, filters[name]])),
        }),
        signal,
      })
      if (!Array.isArray(data?.items)) throw invalidResponse('list')
      return {
        items: data.items.map((item) =>
          Object.freeze({ ...readMeta(item), form: readRecord(spec, item).form }),
        ),
        pagination: pageOf(data),
      }
    },
    save: (id, form) => {
      const body = formBody(spec, form)
      return read(id ? client.put(at(id), body) : client.post(spec.base, body))
    },
    submit: (id) => read(client.post(at(id, 'submit'), {})),
    // Redo trial / new validation version: a draft copy under the same number.
    revise: (id) => read(client.post(at(id, 'revisions'), {})),
    saveConsumption: (id, rows) => read(client.put(at(id, 'consumption'), { rows })),
  })
}

// All forms share one demo store, so the dashboard and the forms agree.
const client = QT_DEMO
  ? createLazyClient(() =>
      import('./demo/qualityDemoClient.js').then((mod) => mod.createQualityDemoClient()),
    )
  : apiClient
export const qualityService = (spec) => createQualityService({ spec, client })
