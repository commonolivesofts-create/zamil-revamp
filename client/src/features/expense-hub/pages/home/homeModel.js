// What the Expense dashboard shows, derived from the API's figures (pure, tested).
import { parseSar } from '../../ehRules.js'
import { EH_PATHS } from '../../expenseHubPaths.js'

const n = (count, one, many = `${one}s`) => (count === 1 ? one : many)

/**
 * The to-do list: only what needs the signed-in person, most urgent first. `undefined` while the
 * figures it is built from are still loading.
 */
export function attentionItems({ reports, employee, approver, finance, payables = false }) {
  if (
    reports === undefined ||
    employee === undefined ||
    approver === undefined ||
    finance === undefined
  )
    return undefined
  const items = []
  const add = (count, item) => count > 0 && items.push({ count, ...item })
  const asked = reports.filter((report) => report.infoRequested)
  const rejected = reports.filter((report) => report.status === 'REJECTED')
  const one = (list) => (list.length === 1 ? EH_PATHS.report(list[0].reportId) : EH_PATHS.status)
  add(asked.length, {
    key: 'info',
    area: 'team',
    to: one(asked),
    label: `${n(asked.length, 'report needs', 'reports need')} your reply`,
    detail: asked[0]?.purpose,
    tag: 'An approver asked a question',
  })
  add(rejected.length, {
    key: 'rejected',
    area: 'team',
    to: one(rejected),
    label: `rejected ${n(rejected.length, 'report')}`,
    detail: rejected[0]?.purpose,
    tag: 'Correct and submit again',
  })
  add(approver?.pending.count ?? 0, {
    key: 'approvals',
    area: 'rewards',
    to: EH_PATHS.approvals,
    label: `${n(approver?.pending.count, 'report')} waiting for your approval`,
    detail: approver?.flagged ? `${approver.flagged} flagged` : undefined,
    tag: 'Expense approvals',
  })
  add(approver?.audit.count ?? 0, {
    key: 'audit',
    area: 'rewards',
    to: EH_PATHS.audit,
    label: `${n(approver?.audit.count, 'report')} in your audit`,
    tag: 'Expense audit',
  })
  if (payables)
    add(finance?.sendErrors ?? 0, {
      key: 'send-errors',
      area: 'team',
      to: EH_PATHS.payablesTab('ERROR'),
      label: `${n(finance?.sendErrors, 'report')} not accepted by Oracle Fusion`,
      tag: 'Payables',
    })
  add(employee?.drafts.count ?? 0, {
    key: 'drafts',
    area: 'matrix',
    to: EH_PATHS.reports,
    label: `draft ${n(employee?.drafts.count, 'report')} to submit`,
    tag: 'My expense reports',
  })
  add(employee?.unreported.count ?? 0, {
    key: 'unreported',
    area: 'appraisals',
    to: EH_PATHS.expenses,
    label: `${n(employee?.unreported.count, 'expense')} not on a report`,
    tag: 'My expenses',
  })
  return items
}

/** Largest categories first, the rest as "Other"; `share` is a percent of the largest bar. */
export function topCategories(categories, keep = 5) {
  const sorted = categories
    .map((item) => ({ name: item.typeName, amount: parseSar(item.amountSar) }))
    .sort((a, b) => b.amount - a.amount)
  const top = sorted.slice(0, keep)
  const rest = sorted.slice(keep)
  if (rest.length)
    top.push({ name: 'Other', amount: rest.reduce((sum, item) => sum + item.amount, 0) })
  const peak = Math.max(1, ...top.map((item) => item.amount))
  return top.map((item) => ({ ...item, share: (item.amount / peak) * 100 }))
}

const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })
/** The months as chart columns: { month, label, amountSar, height (percent) }. */
export function monthColumns(trend) {
  const amounts = trend.map((item) => parseSar(item.amountSar))
  const peak = Math.max(1, ...amounts)
  return trend.map((item, index) => ({
    month: item.month,
    label: MONTH.format(new Date(`${item.month.slice(0, 7)}-01T00:00:00Z`)),
    amountSar: item.amountSar,
    height: (amounts[index] / peak) * 100,
  }))
}

/** "SAR 12.4k" for the small chart labels; the full amount is in the title and for readers. */
export function shortSar(amountSar) {
  const value = parseSar(amountSar) / 100
  if (value === 0) return ''
  return value >= 1000
    ? `${(value / 1000).toFixed(value >= 10_000 ? 0 : 1)}k`
    : String(Math.round(value))
}

/** Riyadh hour to a greeting word. */
export const greeting = (hour) => (hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening')
/** Oracle names come as "LAST, FIRST MIDDLE" or "First Last". */
export function greetingName(fullName) {
  const [last, given] = String(fullName ?? '').split(',')
  return (given ?? last).trim().split(/\s+/)[0] || 'there'
}
