// Audit of a report: the accountant's queue and what they may do to one report. Every action
// answers with the whole report.
import { ehApi, ehId } from '../ehClient.js'

export const createAuditService = (api = ehApi) => {
  const act = (reportId, action, body = {}) => api.post(`/audit/${ehId(reportId)}/${action}`, body)
  return Object.freeze({
    queue: (signal) => api.items('/audit/queue', undefined, signal),
    verifyReceipt: (reportId, receiptId) => act(reportId, `receipts/${ehId(receiptId)}/verify`),
    adjustLine: (reportId, expenseId, { approvedAmount, reason }) =>
      act(reportId, `lines/${ehId(expenseId)}/adjust`, { approvedAmount, reason }),
    release: (reportId) => act(reportId, 'release'),
    reject: (reportId, comment) => act(reportId, 'reject', { comment }),
  })
}

export const auditService = createAuditService()
