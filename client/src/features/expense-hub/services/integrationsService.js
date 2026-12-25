// The integration monitor: interfaces, sync jobs and the log of calls to Oracle Fusion.
import { ehApi } from '../ehClient.js'

/** The API runs a job while the request waits; a full employee sync takes minutes. */
export const RUN_TIMEOUT_MS = 10 * 60_000
export const LOG_LIMIT = 500

export const createIntegrationsService = (api = ehApi) =>
  Object.freeze({
    monitor: (signal) => api.get('/admin/integrations', undefined, signal),
    log: (filters, signal) =>
      api.items('/admin/integrations/log', { ...filters, limit: LOG_LIMIT }, signal),
    runJob: (jobName) =>
      api
        .post(`/admin/jobs/${encodeURIComponent(jobName)}/run`, {}, { timeout: RUN_TIMEOUT_MS })
        .then(({ run }) => run),
  })

export const integrationsService = createIntegrationsService()
