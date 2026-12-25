import { fmtMoney, trimRate } from '../../ehFormat.js'
import { parseSar } from '../../ehRules.js'
import { amountIn, amountOut } from './setupModel.js'

export const CATEGORY_LABEL = Object.freeze({ STANDARD: 'Standard', MILEAGE: 'Mileage' })
export const LIMIT_ACTION_LABEL = Object.freeze({ WARN: 'Warn', BLOCK: 'Block' })
export const STATUSES = Object.freeze([
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'placeholder', label: 'Placeholder' },
])
/** Fields the server may answer a problem for. */
export const TYPE_FIELDS = Object.freeze([
  'typeCode',
  'name',
  'nameAr',
  'naturalAccount',
  'defaultLimitSar',
  'receiptOverSar',
  'unitRateSar',
  'sortOrder',
])

export const receiptText = ({ receiptOverSar }) => {
  if (receiptOverSar === null) return 'Never'
  return parseSar(receiptOverSar) === 0 ? 'Always' : `Above ${fmtMoney(receiptOverSar)}`
}
export const rateText = (type) =>
  type.category === 'MILEAGE' && type.unitRateSar ? `SAR ${trimRate(type.unitRateSar)}/km` : ''
export const rulesOf = (type) =>
  [
    type.justificationReq && 'Justification',
    type.attendeesReq && 'Attendees',
    type.vatEligible && 'VAT',
  ].filter(Boolean)

export function matchType(type, { category, status }) {
  if (category && type.category !== category) return false
  if (status === 'placeholder') return type.isPlaceholder
  return !status || type.active === (status === 'active')
}

/** The form's values for a row, or for a new type. */
export function typeDraft(type) {
  if (!type)
    return {
      typeCode: '',
      name: '',
      nameAr: '',
      category: 'STANDARD',
      naturalAccount: '',
      defaultLimitSar: '',
      limitAction: 'WARN',
      receipt: 'always',
      receiptOverSar: '',
      justificationReq: false,
      attendeesReq: false,
      vatEligible: true,
      unitRateSar: '',
      icon: 'receipt',
      sortOrder: '100',
      isPlaceholder: false,
      active: true,
    }
  const receipt =
    type.receiptOverSar === null
      ? 'never'
      : parseSar(type.receiptOverSar) === 0
        ? 'always'
        : 'above'
  return {
    ...type,
    nameAr: type.nameAr ?? '',
    defaultLimitSar: amountOut(type.defaultLimitSar),
    receipt,
    receiptOverSar: receipt === 'above' ? amountOut(type.receiptOverSar) : '',
    unitRateSar: type.unitRateSar ? trimRate(type.unitRateSar) : '',
    sortOrder: String(type.sortOrder),
  }
}

const RATE = /^\d{1,6}(\.\d{1,4})?$/

export function typeProblems(values, creating) {
  const problems = {}
  if (creating && !/^[A-Z][A-Z0-9_]{1,29}$/.test(values.typeCode.trim()))
    problems.typeCode = 'Use capitals, digits and _ (for example MEALS).'
  if (!values.name.trim()) problems.name = 'Enter a name.'
  if (!/^\d{5}$/.test(values.naturalAccount)) problems.naturalAccount = 'Choose an account.'
  if (amountIn(values.defaultLimitSar) === undefined)
    problems.defaultLimitSar = 'Enter an amount in SAR, or leave it empty for no limit.'
  if (values.receipt === 'above' && !amountIn(values.receiptOverSar))
    problems.receiptOverSar = 'Enter the amount in SAR above which a receipt is needed.'
  if (
    values.category === 'MILEAGE' &&
    !(RATE.test(values.unitRateSar.trim()) && Number(values.unitRateSar) > 0)
  )
    problems.unitRateSar = 'Enter the rate per km, with at most 4 decimals.'
  if (!/^\d{1,4}$/.test(String(values.sortOrder).trim()))
    problems.sortOrder = 'Enter a whole number from 0 to 9999.'
  return problems
}

/** The full request body: the API needs every editable field, also for a change. */
export function typeBody(values, type) {
  const mileage = values.category === 'MILEAGE'
  return {
    ...(type ? { version: type.version } : { typeCode: values.typeCode.trim() }),
    name: values.name.trim(),
    nameAr: values.nameAr.trim() || null,
    category: values.category,
    naturalAccount: values.naturalAccount,
    defaultLimitSar: amountIn(values.defaultLimitSar),
    limitAction: values.limitAction,
    receiptOverSar:
      values.receipt === 'never'
        ? null
        : values.receipt === 'always'
          ? '0'
          : amountIn(values.receiptOverSar),
    justificationReq: values.justificationReq,
    attendeesReq: values.attendeesReq,
    vatEligible: values.vatEligible,
    unit: mileage ? 'KM' : null,
    unitRateSar: mileage ? values.unitRateSar.trim() : null,
    icon: values.icon,
    sortOrder: Number(values.sortOrder),
    isPlaceholder: values.isPlaceholder,
    active: values.active,
  }
}

/**
 * Accounts to choose from: enabled expense accounts (they start with 5). The type's own account
 * stays in the list even when it is no longer enabled, so the form shows what is stored.
 */
export function accountChoices(accounts, current) {
  const choices = accounts
    .filter((account) => account.enabled && account.value.startsWith('5'))
    .map(({ value, description }) => ({ value, label: `${value} · ${description}` }))
  if (current && !choices.some(({ value }) => value === current))
    choices.unshift({ value: current, label: `${current} · not enabled in the chart of accounts` })
  return choices
}
