// Audit of a report: the queue, and what the accountant may change on one report before deciding.
// Both actions answer with the whole report. Release and reject are the workflow's own decisions
// (requestActions.js).
import { ehApi, ehId } from '../ehClient.js'

export const createAuditService = (api = ehApi) => {
  const act = (reportId, action, body = {}) => api.post(`/audit/${ehId(reportId)}/${action}`, body)
  return Object.freeze({
    queue: (signal) => api.items('/audit/queue', undefined, signal),
    verifyReceipt: (reportId, receiptId) => act(reportId, `receipts/${ehId(receiptId)}/verify`),
    adjustLine: (reportId, expenseId, { approvedAmount, reason }) =>
      act(reportId, `lines/${ehId(expenseId)}/adjust`, { approvedAmount, reason }),
  })
}

export const auditService = createAuditService()
