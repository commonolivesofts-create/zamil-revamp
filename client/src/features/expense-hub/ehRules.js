// Fixed lists and small pure rules of the Expense Hub, a minimal copy of
// server/src/modules/expense-hub/shared (money, status, access, permissions, constants). No
// imports, so it runs anywhere. The server stays the authority: amounts, policy checks and
// permissions always come from the API. tests/expense-hub-rules.test.mjs compares both sides.

export const PERMISSIONS = Object.freeze({
  HUB_VIEW: 'EXPENSE_HUB.HUB:VIEW',
  CLAIMS_VIEW: 'EXPENSE_HUB.CLAIMS:VIEW',
  FINANCE_DASHBOARD_VIEW: 'EXPENSE_HUB.FINANCE_DASHBOARD:VIEW',
  PAYABLES_MANAGE: 'EXPENSE_HUB.PAYABLES:MANAGE',
  QUICK_PAYS_MANAGE: 'EXPENSE_HUB.QUICK_PAYS:MANAGE',
  PREREQUISITES_VIEW: 'EXPENSE_HUB.PREREQUISITES:VIEW',
  SETUP_VIEW: 'EXPENSE_HUB.SETUP:VIEW',
  SETUP_MANAGE: 'EXPENSE_HUB.SETUP:MANAGE',
  INTEGRATIONS_VIEW: 'EXPENSE_HUB.INTEGRATIONS:VIEW',
  INTEGRATIONS_RUN: 'EXPENSE_HUB.INTEGRATIONS:RUN',
})

export const REPORT_STATUSES = Object.freeze([
  'DRAFT',
  'PENDING_APPROVAL',
  'PENDING_AUDIT',
  'READY_FOR_PAYMENT',
  'INVOICED',
  'PAID',
  'REJECTED',
  'SETTLED',
])
export const STEP_STATUSES = Object.freeze([
  'WAITING',
  'PENDING',
  'APPROVED',
  'REJECTED',
  'SKIPPED',
  'CANCELLED',
])
export const POLICY_LEVELS = Object.freeze(['PASS', 'WARN', 'BLOCK'])
export const POLICY_RULES = Object.freeze([
  'DETAILS',
  'DATE',
  'FX_RATE',
  'AMOUNT',
  'LIMIT',
  'RECEIPT',
  'VAT',
  'QR_TOTAL',
  'JUSTIFICATION',
  'ATTENDEES',
  'ACCOUNT',
  'TRIP',
  'DUPLICATE',
])
export const APPROVER_ROLES = Object.freeze([
  'APPROVER_HR',
  'APPROVER_FIN_MGR',
  'APPROVER_CEO',
  'ACCOUNTANT',
])
export const PREREQUISITE_CODES = Object.freeze([
  'ACTIVE_ASSIGNMENT',
  'LINE_MANAGER',
  'DEFAULT_ACCOUNT',
  'PAYEE',
])
export const PAYABLES_QUEUES = Object.freeze(['READY', 'INVOICED', 'PAID', 'ERROR'])

/** Icon names an expense type may use (named here so the bundled icon subset holds them). */
export const EXPENSE_TYPE_ICONS = Object.freeze([
  'utensils',
  'coffee',
  'bed-double',
  'plane',
  'train-front',
  'car-taxi-front',
  'car',
  'fuel',
  'parking-meter',
  'gauge',
  'calendar-days',
  'smartphone',
  'wifi',
  'graduation-cap',
  'briefcase',
  'gift',
  'package',
  'receipt',
])
export const typeIcon = (name) => (EXPENSE_TYPE_ICONS.includes(name) ? name : 'receipt')

/** Line managers and holders of an approval step (the Accountant audit is one). */
export const isApprover = (capabilities = []) =>
  capabilities.includes('LINE_MANAGER') ||
  APPROVER_ROLES.some((role) => capabilities.includes(role))
export const isAccountant = (capabilities = []) => capabilities.includes('ACCOUNTANT')

const SAR_PATTERN = /^(-)?(\d{1,12})(?:\.(\d{1,2}))?$/

/** "1,840.5" to whole halalas (184050); money is never added as a float. */
export function parseSar(input) {
  const match = SAR_PATTERN.exec(String(input).trim().replace(/,/g, ''))
  if (!match) throw new RangeError(`Invalid SAR amount: "${input}"`)
  const [, sign, whole, fraction = ''] = match
  const value = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return sign ? -value : value
}

/** 184000 halalas to the API's "1840.00". */
export function formatHalalas(amount) {
  const abs = Math.abs(amount)
  return `${amount < 0 ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
}

/** Adds API amounts ("12.50") exactly. */
export const sumSar = (amounts) =>
  formatHalalas(amounts.reduce((total, amount) => total + parseSar(amount), 0))

// The five stages a claim passes, and which statuses each filter covers.
export const STAGES = Object.freeze(['submitted', 'approved', 'audited', 'invoiced', 'paid'])
const STAGE_OF = Object.freeze({
  DRAFT: [0, null, false],
  PENDING_APPROVAL: [1, 1, false],
  PENDING_AUDIT: [2, 2, false],
  READY_FOR_PAYMENT: [3, 3, false],
  INVOICED: [4, 4, false],
  PAID: [5, null, false],
  SETTLED: [5, null, false],
  REJECTED: [1, 1, true],
})
/** { done, current, failed }: stages complete, the one in progress (or null), stopped there. */
export function stageOf(status) {
  const [done, current, failed] = STAGE_OF[status] ?? STAGE_OF.DRAFT
  return { done, current, failed }
}

export const REPORT_GROUPS = Object.freeze([
  { key: 'drafts', label: 'Drafts', tone: 'draft', statuses: ['DRAFT'] },
  {
    key: 'inApproval',
    label: 'In approval',
    tone: 'progress',
    statuses: ['PENDING_APPROVAL', 'PENDING_AUDIT'],
  },
  { key: 'rejected', label: 'Rejected', tone: 'bad', statuses: ['REJECTED'] },
  {
    key: 'approved',
    label: 'Approved',
    tone: 'primary',
    statuses: ['READY_FOR_PAYMENT', 'INVOICED'],
  },
  { key: 'paid', label: 'Paid', tone: 'ok', statuses: ['PAID', 'SETTLED'] },
])
export const groupOf = (status) =>
  REPORT_GROUPS.find((group) => group.statuses.includes(status))?.key ?? null

/** Reports on their way (Claim status): submitted and not finished yet. */
export const OPEN_STATUSES = Object.freeze([
  'PENDING_APPROVAL',
  'PENDING_AUDIT',
  'READY_FOR_PAYMENT',
  'INVOICED',
  'REJECTED',
])
export const isOpenReport = (report) => OPEN_STATUSES.includes(report.status)
