import { fmtDate, fmtMoney } from '../../ehFormat.js'
import { formatHalalas } from '../../ehRules.js'
import { AUDIT_RULES } from './auditRuleModel.js'
import { CHAINS, CONDITION_LABEL, SOURCE_LABEL } from './approvalRuleModel.js'
import { CATEGORY_LABEL, LIMIT_ACTION_LABEL } from './expenseTypeModel.js'
import { describeOption } from './optionModel.js'
import { ROLE_LABEL, unitLabel } from './setupModel.js'

export const TABLE_LABEL = Object.freeze({
  EH_EXPENSE_TYPES: 'Expense type',
  EH_SYSTEM_OPTIONS: 'Option',
  EH_APPROVAL_RULES: 'Approval step',
  EH_AUDIT_RULES: 'Audit rule',
  EH_ROLE_ASSIGNMENTS: 'Role',
  EH_USER_BU_SCOPE: 'Business-unit scope',
})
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

const chainTitle = (code) => CHAINS.find((chain) => chain.code === code)?.title ?? code
const CODES = Object.freeze({
  category: CATEGORY_LABEL,
  limitAction: LIMIT_ACTION_LABEL,
  approverSource: SOURCE_LABEL,
  conditionType: CONDITION_LABEL,
  roleCode: ROLE_LABEL,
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

const personName = (people, personId) => people.get(personId) ?? `Person ${personId}`

/** A stored value in words. `people`: Map of person id to name. */
export function fieldValue(key, value, people = new Map()) {
  if (key === 'businessUnit') return value === '*' ? unitLabel(null) : unitLabel(value)
  if (value === null || value === undefined || value === '') return 'None'
  if (MONEY.has(key) && Number.isSafeInteger(value)) return fmtMoney(formatHalalas(value))
  if (FLAGS.has(key)) return value === 'Y' || value === true ? 'Yes' : 'No'
  if (key === 'personId') return personName(people, value)
  if (key === 'chainCode') return chainTitle(value)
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
export function recordText({ tableName, rowKey, oldJson, newJson }, people = new Map()) {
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
      return `${row.stepName ?? rowKey}, ${chainTitle(row.chainCode).toLowerCase().replace('ceo', 'CEO')}`
    case 'EH_AUDIT_RULES':
      return AUDIT_RULES[rowKey]?.name ?? rowKey
    case 'EH_ROLE_ASSIGNMENTS':
      return `${personName(people, row.personId)}, ${ROLE_LABEL[row.roleCode] ?? row.roleCode}`
    case 'EH_USER_BU_SCOPE':
      return `${personName(people, row.personId)}, ${unitLabel(row.businessUnit ?? null)}`
    default:
      return rowKey
  }
}

/** One line per change: "Default limit: None to SAR 500.00". */
export const changeLines = (entry, people) =>
  changedFields(entry).map(
    ({ key, from, to }) =>
      `${fieldLabel(key)}: ${fieldValue(key, from, people)} to ${fieldValue(key, to, people)}`,
  )
