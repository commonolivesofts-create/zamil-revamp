// Expense Hub routes inside the Zamil app. The server's mail links use these same paths
// (server/src/modules/expense-hub, appBaseUrl + /reports/:id, /approvals?report=:id, /audit/:id).
export const EH_ROOT = '/hr/expense-hub'

const record = (base) => (id) => `${EH_ROOT}/${base}/${encodeURIComponent(id)}`

export const EH_PATHS = Object.freeze({
  home: EH_ROOT,
  expenses: `${EH_ROOT}/expenses`,
  newExpense: `${EH_ROOT}/expenses/new`,
  expense: record('expenses'),
  reports: `${EH_ROOT}/reports`,
  report: record('reports'),
  status: `${EH_ROOT}/status`,
  approvals: `${EH_ROOT}/approvals`,
  approval: (reportId) => `${EH_ROOT}/approvals?report=${encodeURIComponent(reportId)}`,
  audit: `${EH_ROOT}/audit`,
  auditReport: record('audit'),
  payables: `${EH_ROOT}/payables`,
  payablesTab: (tab) => `${EH_ROOT}/payables?tab=${encodeURIComponent(tab)}`,
  quickPays: `${EH_ROOT}/quick-pays`,
  readiness: `${EH_ROOT}/readiness`,
  expenseTypes: `${EH_ROOT}/setup/expense-types`,
  options: `${EH_ROOT}/setup/options`,
  approvalRules: `${EH_ROOT}/setup/approval-rules`,
  auditRules: `${EH_ROOT}/setup/audit-rules`,
  roles: `${EH_ROOT}/setup/roles`,
  setupHistory: `${EH_ROOT}/setup/history`,
  integrations: `${EH_ROOT}/integrations`,
  devMail: `${EH_ROOT}/dev/mail`,
  devFusion: `${EH_ROOT}/dev/fusion`,
})
