// One service per form over /api/v1/quality-technical/<form>.
import { apiClient } from '../../../services/api/apiClient.js'
import {
  invalidResponse,
  pageOf,
  params,
  segment,
  text,
} from '../../hr/employee-services/shared/formRecords.js'
import { fileChanges, restorePending } from './qtFiles.js'
import { formBody, readMeta, readRecord } from './qtSpec.js'

const UPLOAD_TIMEOUT_MS = 120_000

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
const fileSegment = (value) => encodeURIComponent(text(value))

export function createQualityService({ spec, client = apiClient }) {
  const at = (id, action) => `${spec.base}/${segment(id)}${action ? `/${action}` : ''}`
  const read = async (request) => readRecord(spec, (await request).data)
  const getById = (id, { signal } = {}) => read(client.get(at(id), { signal }))
  const upload = (id, { field, code, file }) => {
    const body = new FormData()
    body.append('field', field)
    if (code) body.append('code', code)
    body.append('file', file.file, file.fileName)
    return client.post(at(id, 'files'), body, { timeout: UPLOAD_TIMEOUT_MS })
  }
  return Object.freeze({
    getLookups: async ({ signal } = {}) =>
      readLookups((await client.get(`${spec.base}/lookups`, { signal })).data),
    getById,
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
    // Only the answers of the sections the user may edit are sent.
    save: (id, form, keys) => {
      const body = formBody(spec, form, keys)
      return read(id ? client.put(at(id), body) : client.post(spec.base, body))
    },
    // After the answers are saved: uploads the new files and deletes the removed ones. The
    // record stays saved when a file fails: `failed` names those files, and `form` keeps the
    // ones still to upload. `record` is null when there was nothing to do.
    async syncFiles(id, before, form, keys) {
      const { added, removed } = fileChanges(spec, before, form, keys)
      if (!added.length && !removed.length) return { record: null, form: null, failed: [] }
      const failed = []
      const pending = []
      const attempt = async (fileName, work, onFail) => {
        try {
          await work()
        } catch (error) {
          const reason = text(error?.details?.[0]?.message) || text(error?.message) || 'not saved'
          failed.push(`${fileName}: ${reason}`)
          onFail?.()
        }
      }
      for (const item of added)
        await attempt(
          item.file.fileName,
          () => upload(id, item),
          () => pending.push(item),
        )
      for (const file of removed)
        await attempt(file.fileName, () =>
          client.delete(at(id, `files/${fileSegment(file.fileId)}`)),
        )
      const record = await getById(id)
      return { record, form: restorePending(record.form, pending), failed }
    },
    downloadFile: async (id, fileId) =>
      (
        await client.get(at(id, `files/${fileSegment(fileId)}`), {
          responseType: 'blob',
          timeout: UPLOAD_TIMEOUT_MS,
        })
      ).data,
    submit: (id) => read(client.post(at(id, 'submit'), {})),
    // Redo trial / new validation version: a draft copy under the same number.
    revise: (id) => read(client.post(at(id, 'revisions'), {})),
    saveConsumption: (id, rows) => read(client.put(at(id, 'consumption'), { rows })),
  })
}

export const qualityService = (spec) => createQualityService({ spec })
