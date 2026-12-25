// Expense Hub setup: expense types, options, approval and audit rules, approval roles,
// business-unit scope, the change history and employee readiness.
import { ehApi, ehId } from '../ehClient.js'

/** The API returns the newest changes only; the original page shows 200 too. */
export const HISTORY_LIMIT = 200

export const createSetupService = (api = ehApi) =>
  Object.freeze({
    expenseTypes: (signal) => api.items('/setup/expense-types', undefined, signal),
    createExpenseType: (body) => api.post('/setup/expense-types', body),
    updateExpenseType: (typeId, body) => api.patch(`/setup/expense-types/${ehId(typeId)}`, body),
    /** Natural accounts of the Fusion chart of accounts. */
    accounts: (signal) => api.items('/ref/coa', { segment: 'ACCOUNT' }, signal),

    options: (signal) => api.items('/setup/options', undefined, signal),
    /** `businessUnit`: "*" for all, or one unit. */
    updateOption: ({ optionKey, businessUnit, version }, optionValue) =>
      api.patch(
        `/setup/options/${encodeURIComponent(optionKey)}/${encodeURIComponent(businessUnit)}`,
        { optionValue, version },
      ),

    approvalRules: (signal) => api.items('/setup/approval-rules', undefined, signal),
    createApprovalRule: (body) => api.post('/setup/approval-rules', body),
    updateApprovalRule: (ruleId, body) => api.patch(`/setup/approval-rules/${ehId(ruleId)}`, body),

    auditRules: (signal) => api.items('/setup/audit-rules', undefined, signal),
    updateAuditRule: (code, body) =>
      api.patch(`/setup/audit-rules/${encodeURIComponent(code)}`, body),

    roles: (signal) => api.items('/setup/role-assignments', undefined, signal),
    assignRole: (body) => api.post('/setup/role-assignments', body),
    endRole: (assignmentId) => api.del(`/setup/role-assignments/${ehId(assignmentId)}`),
    scopes: (signal) => api.items('/setup/bu-scope', undefined, signal),
    addScope: (body) => api.post('/setup/bu-scope', body),
    removeScope: (scopeId) => api.del(`/setup/bu-scope/${ehId(scopeId)}`),

    history: (table, signal) =>
      api.items('/admin/setup-history', { table, limit: HISTORY_LIMIT }, signal),

    readiness: (params, signal) => api.items('/setup/prerequisites', params, signal),
  })

export const setupService = createSetupService()
