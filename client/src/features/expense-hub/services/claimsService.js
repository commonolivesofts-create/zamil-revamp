// The employee's own work: expenses, receipts and reports.
import { ehApi, ehId } from '../ehClient.js'

// Reading the QR code and text of a large photo takes longer than a normal request.
const UPLOAD_TIMEOUT_MS = 90_000

export const createClaimsService = (api = ehApi) =>
  Object.freeze({
    // Expenses
    unreported: (signal) => api.items('/expenses', { unreported: 'true' }, signal),
    expense: (expenseId, signal) => api.get(`/expenses/${ehId(expenseId)}`, undefined, signal),
    /** Dry run of the policy checks: nothing is saved. */
    evaluate: (input, expenseId = null, signal) =>
      api.post('/expenses/validate', { ...input, expenseId }, { signal, retryRead: true }),
    createExpense: (input) => api.post('/expenses', input),
    updateExpense: (expenseId, input, version) =>
      api.patch(`/expenses/${ehId(expenseId)}`, { ...input, version }),
    deleteExpense: (expenseId) => api.del(`/expenses/${ehId(expenseId)}`),

    // Receipts (the file is always read through the API client, with the session)
    uploadReceipt: (file) => {
      const form = new FormData()
      form.append('file', file)
      return api.post('/receipts', form, { timeout: UPLOAD_TIMEOUT_MS })
    },
    receiptFile: (receiptId, signal) => api.blob(`/receipts/${ehId(receiptId)}/file`, signal),

    // Reports
    reports: (signal) => api.items('/reports', undefined, signal),
    report: (reportId, signal) => api.get(`/reports/${ehId(reportId)}`, undefined, signal),
    accountingPreview: (reportId, signal) =>
      api.get(`/reports/${ehId(reportId)}/accounting-preview`, undefined, signal),
    createReport: (purpose, expenseIds) => api.post('/reports', { purpose, expenseIds }),
    updateReport: (reportId, { purpose, expenseIds, version }) =>
      api.patch(`/reports/${ehId(reportId)}`, {
        purpose,
        version,
        ...(expenseIds && { expenseIds }),
      }),
    deleteReport: (reportId) => api.del(`/reports/${ehId(reportId)}`),
    submitReport: (reportId, version) => api.post(`/reports/${ehId(reportId)}/submit`, { version }),
    withdrawReport: (reportId, version) =>
      api.post(`/reports/${ehId(reportId)}/withdraw`, { version }),
    correctReport: (reportId, version) =>
      api.post(`/reports/${ehId(reportId)}/correct`, { version }),
    replyInfo: (reportId, comment) =>
      api.post(`/reports/${ehId(reportId)}/reply-info`, { comment }),
  })

export const claimsService = createClaimsService()
