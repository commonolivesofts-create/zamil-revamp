// Contractor Summary helpers (CI3 contractor_summary/summary.js and the standalone
// ContractorSummaryPage): the default month, the Run checks, the three tables with their subtotals
// and totals, their pages and the print document. Pure, so node tests can import it. The server
// builds the same tables for the Excel files (server/src/modules/attendance/domain/
// contractorSummary.js); tests/attendance-contractor-summary.test.mjs compares the two.
import { toIsoDate } from './attFormat.js'

/** The CI3 tabs. `file`: name of the tab's Excel file. */
export const SUMMARY_VIEWS = Object.freeze([
  {
    value: 'summary',
    label: 'Summary',
    hint: 'Hours and cost per employee',
    icon: 'users',
    file: 'Contractor_Summary',
    empty: 'No summary data for the selected filters.',
  },
  {
    value: 'report',
    label: 'Report',
    hint: 'First and last punch per day',
    icon: 'calendar-days',
    file: 'Contractor_Report',
    empty: 'No punch detail for the selected filters.',
  },
  {
    value: 'group',
    label: 'Summary Group Wise',
    hint: 'Employees and cost per contractor',
    icon: 'chart-column',
    file: 'Contractor_Group_Summary',
    empty: 'No contractor rollup for the selected filters.',
  },
])

/** CI3 opens the report on the current month, every other filter empty. */
export function summaryDefaults(date = new Date()) {
  return {
    div: '',
    cont: '',
    dept: '',
    from: toIsoDate(new Date(date.getFullYear(), date.getMonth(), 1)),
    to: toIsoDate(new Date(date.getFullYear(), date.getMonth() + 1, 0)),
  }
}

/** The CI3 checks before Run (the range message is the server's): { field: message }. */
export function validateSummaryFilters({ from, to }) {
  if (!from || !to) return { [from ? 'to' : 'from']: 'Please select both From and To dates.' }
  if (from > to) return { from: 'From date must be less than or equal to To date.' }
  return {}
}

const number = (value) => parseFloat(value ?? '') || 0
/** CI3 formatNumber: always two decimals, 0.00 for anything that is not a number. */
const fixed = (value) => number(value).toFixed(2)

/** One row per employee, with a subtotal each time the contractor or division changes. */
function summaryTable(rows) {
  const out = []
  const total = { hrs: 0, cost: 0 }
  let group = null
  const flush = () => {
    if (!group) return
    out.push({
      subtotal: true,
      cells: [
        ...['', '', '', '', 'Employees:', group.employees, '', 'Subtotal', ''],
        fixed(group.hrs),
        fixed(group.cost),
      ],
    })
  }
  rows.forEach((r, index) => {
    if (!group || group.conNo !== r.conNo || group.division !== r.division) {
      flush()
      group = { conNo: r.conNo, division: r.division, employees: 0, hrs: 0, cost: 0 }
    }
    const hrs = number(r.totHrs)
    const cost = number(r.totCost)
    group.employees += 1
    group.hrs += hrs
    group.cost += cost
    total.hrs += hrs
    total.cost += cost
    out.push({
      cells: [
        ...[index + 1, r.conNo, r.conName, r.division, r.dep, r.employeeNumber, r.employeeName],
        ...[r.iqamah, r.rate, fixed(hrs), fixed(cost)],
      ],
    })
  })
  flush()
  return {
    head: [
      ...['#', 'Con No', 'Contractor Name', 'Div', 'Department', 'Emp No', 'Emp Name'],
      ...['Iqamah', 'Rate', 'Tot Hrs', 'Tot Cost'],
    ],
    rows: out,
    foot: ['', '', '', '', '', '', '', '', 'Total', fixed(total.hrs), fixed(total.cost)],
    amounts: [8, 9, 10],
  }
}

const reportTable = (rows) => ({
  head: [
    ...['#', 'Date', 'Con #', 'Con Name', 'Dep ID', 'Dept', 'Emp #', 'Emp Name'],
    ...['Punch In', 'Punch Out', 'Act Hrs'],
  ],
  rows: rows.map((r, index) => ({
    cells: [
      ...[index + 1, r.tDate, r.conNo, r.conName, r.depId, r.dep, r.empNo, r.employeeName],
      ...[r.innPIn, r.outtPOut, fixed(r.actHrs)],
    ],
  })),
  foot: [
    ...['', '', '', '', '', '', '', '', '', 'Total'],
    fixed(rows.reduce((sum, r) => sum + number(r.actHrs), 0)),
  ],
  amounts: [10],
})

const employees = (row) => parseInt(row.totalEmp ?? '', 10) || 0
const groupTable = (rows) => ({
  head: ['#', 'Con No', 'Contractor Name', 'Total Employees', 'Total Cost'],
  rows: rows.map((r, index) => ({
    cells: [index + 1, r.conNo, r.conName, employees(r), fixed(r.totalCost)],
  })),
  foot: [
    ...['', '', 'Total', rows.reduce((sum, r) => sum + employees(r), 0)],
    fixed(rows.reduce((sum, r) => sum + number(r.totalCost), 0)),
  ],
  amounts: [4],
})

/**
 * The table of one tab from the run result (CI3 keeps the totals row, 0.00, when it is empty).
 * @returns {{ head: string[], rows: { cells: (string|number|null)[], subtotal?: boolean }[],
 *   foot: (string|number)[], amounts: number[], records: number }} `amounts`: decimal columns;
 *   `records`: rows without the subtotals
 */
export function summaryTableOf(view, data = {}) {
  const records =
    { summary: data.summary, report: data.records, group: data.stats }[view]?.slice() ?? []
  const build = { summary: summaryTable, report: reportTable, group: groupTable }[view]
  return { ...build(records), records: records.length }
}

/** Rows of one page (a month of punches is too long to draw at once) and the page count. */
export function tablePage(rows, page, size) {
  const pages = Math.max(1, Math.ceil(rows.length / size))
  const current = Math.min(Math.max(1, page), pages)
  return { page: current, pages, rows: rows.slice((current - 1) * size, current * size) }
}

export const cellText = (cell) => (cell === null || cell === undefined ? '' : String(cell))

const escapeHtml = (value) =>
  value.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  )

/** CI3 printSummaryTable: the whole table of the tab alone, subtotals and totals included. */
export function summaryPrintHtml(title, table) {
  const line = (cells, tag) =>
    `<tr>${cells.map((c) => `<${tag}>${escapeHtml(cellText(c))}</${tag}>`).join('')}</tr>`
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
@page { size: A4 landscape; margin: 12mm; }
body { font: 11px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; color: #111; margin: 0; }
table { width: 100%; border-collapse: collapse; }
th, td { border: 1px solid #ccc; padding: 4px 6px; text-align: left; }
th { background: #f1f3f5; }
thead { display: table-header-group; }
tfoot { display: table-row-group; }
tr { break-inside: avoid; }
</style></head><body><table><thead>${line(table.head, 'th')}</thead><tbody>${table.rows
    .map((row) => line(row.cells, row.subtotal ? 'th' : 'td'))
    .join('')}</tbody><tfoot>${line(table.foot, 'th')}</tfoot></table></body></html>`
}
