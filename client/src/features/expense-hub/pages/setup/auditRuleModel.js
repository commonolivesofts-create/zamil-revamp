import { amountIn } from './setupModel.js'

/** The audit triggers, in the order the page lists them. `unit`: the rule has a parameter. */
export const AUDIT_RULES = Object.freeze({
  ANY_WARNING: {
    icon: 'triangle-alert',
    name: 'Any policy warning',
    text: 'A line breaks a policy that only warns.',
  },
  MISSING_RECEIPT: {
    icon: 'receipt',
    name: 'Missing required receipt',
    text: 'A line needs a receipt and has none.',
  },
  TOTAL_GT: {
    icon: 'banknote',
    name: 'Large report',
    text: 'The report total is above this amount.',
    unit: 'SAR',
  },
  RANDOM_PCT: {
    icon: 'percent',
    name: 'Random sample',
    text: 'This share of reports, chosen the same way each time the check runs again.',
    unit: '%',
  },
  DUPLICATE: {
    icon: 'copy',
    name: 'Possible duplicate',
    text: 'Same employee, merchant, amount and date, or the same receipt image.',
  },
})
const ORDER = Object.keys(AUDIT_RULES)

export const sortAuditRules = (rules) =>
  [...rules].sort((a, b) => ORDER.indexOf(a.ruleCode) - ORDER.indexOf(b.ruleCode))

const MAX_TOTAL = 1_000_000

/** The parameter as a number, or the message why it is not one. */
export function readParam(ruleCode, input) {
  if (!AUDIT_RULES[ruleCode]?.unit) return { value: null }
  const amount = amountIn(input)
  const value = amount ? Number(amount) : Number.NaN
  if (ruleCode === 'RANDOM_PCT')
    return value <= 100 ? { value } : { problem: 'Enter a percentage from 0 to 100.' }
  return value <= MAX_TOTAL ? { value } : { problem: 'Enter an amount from 0 to 1,000,000 SAR.' }
}
