// Finance: approved reports and Quick Pays on their way through Oracle Fusion Payables.
import { ehApi, ehId } from '../ehClient.js'

// One send looks the invoice up, creates it and attaches every receipt; a status refresh asks
// Fusion about every open invoice. Both can outlast a normal request.
const FUSION = Object.freeze({ timeout: 180_000 })

export const createPayablesService = (api = ehApi) =>
  Object.freeze({
    /** { items, fusionPodUrl, fusionMode } */
    payables: (signal) => api.get('/payables', undefined, signal),
    /** One result for the report: { id, ok, invoiceNumber, reused, warnings } or { id, ok, error }. */
    send: (reportId) =>
      api
        .post('/payables/send', { ids: [ehId(reportId)] }, FUSION)
        .then((result) => result.items[0]),
    retry: (reportId) =>
      api.post(`/payables/${ehId(reportId)}/retry`, {}, FUSION).then((result) => result.items[0]),
    refreshStatus: () => api.post('/payables/refresh-status', {}, FUSION),

    quickPays: (signal) => api.items('/quick-pays', undefined, signal),
    invoiceQuickPay: (quickPayId) =>
      api
        .post('/quick-pays/invoice', { ids: [ehId(quickPayId)] }, FUSION)
        .then((result) => result.items[0]),
    excludeQuickPay: (quickPayId, reason) =>
      api.post(`/quick-pays/${ehId(quickPayId)}/exclude`, { reason }),
  })

export const payablesService = createPayablesService()
