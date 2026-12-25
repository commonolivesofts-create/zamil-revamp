import { fmtDate, fmtMoney } from '../../ehFormat.js'
import { formatHalalas } from '../../ehRules.js'
import { AUDIT_RULES } from './auditRuleModel.js'
import { CATEGORY_LABEL, LIMIT_ACTION_LABEL } from './expenseTypeModel.js'
import { describeOption } from './optionModel.js'
import { unitLabel } from './setupModel.js'

/** What the setup pages change, as the page's filter. */
export const SETUP_LABEL = Object.freeze({
  EH_EXPENSE_TYPES: 'Expense type',
  EH_SYSTEM_OPTIONS: 'Option',
  EH_AUDIT_RULES: 'Audit rule',
})
// Changes made before approvals moved to Workflow Manager V2 and access to Security Administration.
// Their settings are gone; the entries can still be read.
const OLD_LABEL = Object.freeze({
  EH_APPROVAL_RULES: 'Approval step',
  EH_ROLE_ASSIGNMENTS: 'Role',
  EH_USER_BU_SCOPE: 'Business-unit scope',
})
const OLD_ROLE = Object.freeze({
  APPROVER_HR: 'HR Manager',
  APPROVER_FIN_MGR: 'Finance Manager',
  APPROVER_CEO: 'CEO',
  ACCOUNTANT: 'Accountant',
})
const OLD_CHAIN = Object.freeze({
  STANDARD: 'standard chain',
  CEO_CLAIMANT: "the CEO's own claims",
})
export const tableLabel = (table) => SETUP_LABEL[table] ?? OLD_LABEL[table] ?? table

export const ACTION = Object.freeze({
  CREATED: { label: 'Created', tone: 'ok' },
  CHANGED: { label: 'Changed', tone: undefined },
  REMOVED: { label: 'Removed', tone: 'bad' },
})
export const actionOf = ({ oldJson, newJson }) =>
  oldJson === null ? 'CREATED' : newJson === null ? 'REMOVED' : 'CHANGED'

const FIELD_LABEL = Object.freeze({
  typeId: 'Type number',
  typeCode: 'Code',
  name: 'Name',
  nameAr: 'Arabic name',
  category: 'Category',
  naturalAccount: 'Account',
  defaultLimitSar: 'Default limit',
  limitAction: 'Above the limit',
  receiptOverSar: 'Receipt required above',
  justificationReq: 'Justification required',
  attendeesReq: 'Attendees required',
  vatEligible: 'Input VAT recoverable',
  unit: 'Unit',
  unitRateSar: 'Rate per km (SAR)',
  icon: 'Icon',
  sortOrder: 'Sort order',
  isPlaceholder: 'Placeholder value',
  active: 'Active',
  optionKey: 'Option',
  businessUnit: 'Business unit',
  optionValue: 'Value',
  valueType: 'Value type',
  description: 'Description',
  ruleId: 'Step number',
  chainCode: 'Chain',
  seq: 'Order',
  stepName: 'Step name',
  approverSource: 'Approver',
  roleCode: 'Role',
  conditionType: 'When',
  conditionAmountSar: 'Total above',
  isAuditStep: 'This step is the audit',
  ruleCode: 'Rule',
  paramNumber: 'Amount or percentage',
  assignmentId: 'Assignment number',
  personId: 'Employee',
  isBackup: 'Backup holder',
  startDate: 'Start date',
  endDate: 'End date',
  scopeId: 'Scope number',
})
export const fieldLabel = (key) => FIELD_LABEL[key] ?? key

const CODES = Object.freeze({
  category: CATEGORY_LABEL,
  limitAction: LIMIT_ACTION_LABEL,
  approverSource: {
    SUPERVISOR: 'Line manager',
    SUPERVISOR_HIERARCHY: 'Line-manager hierarchy, up to the top',
    ROLE: 'Role holder',
  },
  conditionType: { ALWAYS: 'Always', TOTAL_GT: 'Total above an amount' },
  roleCode: OLD_ROLE,
  chainCode: OLD_CHAIN,
})
// Stored as whole halalas; the parameter of an audit rule and the km rate are plain numbers.
const MONEY = new Set(['defaultLimitSar', 'receiptOverSar', 'conditionAmountSar'])
const FLAGS = new Set([
  'justificationReq',
  'attendeesReq',
  'vatEligible',
  'isPlaceholder',
  'active',
  'isAuditStep',
  'isBackup',
])

// The entries hold only the person's number in Expense Hub.
const personName = (personId) => `Person ${personId}`

/** A stored value in words. */
export function fieldValue(key, value) {
  if (key === 'businessUnit') return value === '*' ? unitLabel(null) : unitLabel(value)
  if (value === null || value === undefined || value === '') return 'None'
  if (MONEY.has(key) && Number.isSafeInteger(value)) return fmtMoney(formatHalalas(value))
  if (FLAGS.has(key)) return value === 'Y' || value === true ? 'Yes' : 'No'
  if (key === 'personId') return personName(value)
  if (key === 'startDate' || key === 'endDate') return fmtDate(value)
  if (CODES[key]) return CODES[key][value] ?? value
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

/** The fields that differ between the two versions of a row; every set field of a new or removed one. */
export function changedFields({ oldJson, newJson }) {
  const before = oldJson ?? {}
  const after = newJson ?? {}
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((key) => JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null))
    .map((key) => ({ key, from: before[key] ?? null, to: after[key] ?? null }))
}

/** What was changed, by name instead of by database key. */
export function recordText({ tableName, rowKey, oldJson, newJson }) {
  const row = newJson ?? oldJson ?? {}
  switch (tableName) {
    case 'EH_EXPENSE_TYPES':
      return row.name ? `${row.name} (${rowKey})` : rowKey
    case 'EH_SYSTEM_OPTIONS': {
      const [optionKey, businessUnit] = rowKey.split('|')
      const { label } = describeOption({ optionKey, description: row.description })
      return businessUnit === '*' ? label : `${label}, ${businessUnit}`
    }
    case 'EH_APPROVAL_RULES':
      return `${row.stepName ?? rowKey}, ${OLD_CHAIN[row.chainCode] ?? row.chainCode}`
    case 'EH_AUDIT_RULES':
      return AUDIT_RULES[rowKey]?.name ?? rowKey
    case 'EH_ROLE_ASSIGNMENTS':
      return `${personName(row.personId)}, ${OLD_ROLE[row.roleCode] ?? row.roleCode}`
    case 'EH_USER_BU_SCOPE':
      return `${personName(row.personId)}, ${unitLabel(row.businessUnit ?? null)}`
    default:
      return rowKey
  }
}

/** One line per change: "Default limit: None to SAR 500.00". */
export const changeLines = (entry) =>
  changedFields(entry).map(
    ({ key, from, to }) => `${fieldLabel(key)}: ${fieldValue(key, from)} to ${fieldValue(key, to)}`,
  )
