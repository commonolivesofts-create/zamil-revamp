// Contractor Summary (CI3 /report/contractor-summary): hours and cost per contractor employee for a
// date range, the daily punches behind them and the rollup per contractor. Runs on open for the
// current month; Division, Contractor Name, Department, From and To apply on Run. Same frame as the
// InsightReport pages, but its three tabs come from one request and carry subtotals and totals,
// which InsightReport's server-paged table does not have. Read only: it follows the module's
// switch, not the contractors one. The punches come from the ADW copy of the biometric tables;
// until it exists the server answers `ebsAvailable: false` and the page shows its message.
import { useId, useMemo, useRef, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { toast } from '@/components/feedback/toastStore.js'
import EmptyState, { EmptyTableRow } from '@/components/feedback/EmptyState.jsx'
import { emptyCopy } from '@/components/feedback/emptyStateCopy.js'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { ReportPager } from '@/features/hr/recruitment/shared/components/ReportPager.jsx'
import AttExportButton from '../components/AttExportButton.jsx'
import AttPage from '../components/AttPage.jsx'
import { CONTRACTOR_DIVISIONS } from '../attContractors.js'
import {
  cellText,
  SUMMARY_VIEWS,
  summaryDefaults,
  summaryPrintHtml,
  summaryTableOf,
  tablePage,
  validateSummaryFilters,
} from '../attContractorSummary.js'
import { ATT_BREADCRUMB, display, formatStoredDate } from '../attFormat.js'
import { attendanceContractorService } from '../attendanceContractorService.js'
import '@/styles/hr-insight-report.css'
import '@/styles/report-table.css'
import '@/styles/attendance-contractor-summary.css'

const EXPORT = 'ATTENDANCE.CONTRACTOR_SUMMARY:EXPORT'
const PAGE_SIZE = 50
const NO_NAMES = Object.freeze([])
/** Whole-number columns: aligned like the amounts, which the Excel files format as decimals. */
const COUNTS = new Set(['Total Employees'])

/** Total cells that hold a figure; in the card layout they carry their column's name. */
const isFigure = (cell) => cell !== '' && Number.isFinite(Number(cell))

/** A record's cell on screen: a missing value is a dash and dates read as everywhere else. */
const recordText = (cell, label) => (label === 'Date' ? formatStoredDate(cell) : display(cell))

function printTable(title, table) {
  const view = window.open('', '_blank')
  if (!view) {
    toast.error('The print window was blocked. Allow pop-ups for this site and try again.')
    return
  }
  view.document.write(summaryPrintHtml(title, table))
  view.document.close()
  view.focus()
  view.print()
}

export default function AttContractorSummaryPage() {
  const id = useId()
  const [draft, setDraft] = useState(() => summaryDefaults())
  const [applied, setApplied] = useState(draft)
  const [errors, setErrors] = useState({})
  const [tab, setTab] = useState(0)
  const [page, setPage] = useState(1)
  const tabRefs = useRef([])

  const options = useResource('attendance:contractor-summary-options', (signal) =>
    attendanceContractorService.summaryOptions(signal),
  )
  const run = useResource(
    `attendance:contractor-summary:${JSON.stringify(applied)}`,
    (signal) => attendanceContractorService.runSummary(applied, signal),
    { keepPreviousData: true },
  )
  const running = run.status === 'loading' || run.refreshing
  const view = SUMMARY_VIEWS[tab]
  const available = run.status === 'ready' && run.data?.ebsAvailable !== false
  const table = useMemo(
    () => (available ? summaryTableOf(view.value, run.data) : null),
    [available, view, run.data],
  )

  const change = (key) => (event) => {
    setDraft((current) => ({ ...current, [key]: event.target.value }))
    setErrors({})
  }
  const apply = (filters) => {
    setPage(1)
    // The same filters again: Run asks the server again, as CI3 did.
    if (JSON.stringify(filters) === JSON.stringify(applied)) run.reload()
    else setApplied(filters)
  }
  const submit = (event) => {
    event.preventDefault()
    const found = validateSummaryFilters(draft)
    setErrors(found)
    const [first] = Object.keys(found)
    if (first) document.getElementById(`${id}-${first}`)?.focus()
    else apply({ ...draft, cont: draft.cont.trim(), dept: draft.dept.trim() })
  }
  const reset = () => {
    const defaults = summaryDefaults()
    setErrors({})
    setDraft(defaults)
    apply(defaults)
  }
  const choose = (next, focus = false) => {
    const index = (next + SUMMARY_VIEWS.length) % SUMMARY_VIEWS.length
    setTab(index)
    setPage(1)
    if (focus) tabRefs.current[index]?.focus()
  }
  const onTabKey = (event) => {
    const moves = {
      ArrowRight: tab + 1,
      ArrowLeft: tab - 1,
      Home: 0,
      End: SUMMARY_VIEWS.length - 1,
    }
    if (!(event.key in moves)) return
    event.preventDefault()
    choose(moves[event.key], true)
  }

  // Exports use the filters of the report shown, like the other attendance pages.
  const csv = {
    exportCsv: () => attendanceContractorService.exportSummary({ filters: applied, format: 'csv' }),
  }
  const excel = {
    exportCsv: () =>
      attendanceContractorService.exportSummary({
        filters: applied,
        format: 'xlsx',
        view: view.value,
      }),
  }

  const names = (key, label, placeholder, list) => (
    <label className="zrv-ir-field" htmlFor={`${id}-${key}`}>
      <span>{label}</span>
      <input
        id={`${id}-${key}`}
        type="text"
        maxLength={250}
        list={`${id}-${key}-list`}
        placeholder={placeholder}
        value={draft[key]}
        onChange={change(key)}
      />
      <datalist id={`${id}-${key}-list`}>
        {(list ?? NO_NAMES).map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </label>
  )
  const day = (key, label) => (
    <label className="zrv-ir-field" htmlFor={`${id}-${key}`}>
      <span>{label}</span>
      <input
        id={`${id}-${key}`}
        type="date"
        value={draft[key]}
        onChange={change(key)}
        aria-invalid={Boolean(errors[key]) || undefined}
        aria-describedby={errors[key] ? `${id}-${key}-error` : undefined}
      />
      {errors[key] && (
        <small id={`${id}-${key}-error`} className="zrv-auth-field-error" role="alert">
          {errors[key]}
        </small>
      )}
    </label>
  )

  return (
    <AttPage title="Contractor Summary" bare>
      <div className="zrv-hr zrv-hr--att-contractor-summary zrv-hr--compact zrv-ir zrv-ir--fitted zrv-ir--responsive">
        <header className="zrv-ir-head">
          <div className="zrv-ir-head__title">
            <nav aria-label="Breadcrumb">
              <ol className="zrv-ir-crumb">
                {ATT_BREADCRUMB.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ol>
            </nav>
            <h1 className="zrv-hr-title">Contractor Summary</h1>
            <p className="zrv-hr-sub">
              Hours and cost per contractor employee for the selected dates.
            </p>
          </div>
          <div className="zrv-ir-head__actions">
            <button
              type="button"
              className="zrv-ir-btn zrv-ir-btn--utility"
              title="Print"
              aria-label="Print"
              disabled={!table || running}
              onClick={() => printTable(`Contractor Summary: ${view.label}`, table)}
            >
              <OrvexaIcon name="printer" size={16} />
              <span className="zrv-ir-btn__label">Print</span>
            </button>
            {view.value === 'summary' && (
              <AttExportButton
                source={csv}
                permission={EXPORT}
                filePrefix="contractor_summary"
                disabled={!table || running}
              />
            )}
            <AttExportButton
              source={excel}
              permission={EXPORT}
              fileName={() => `${view.file}.xlsx`}
              label="Export Excel"
              icon="sheet"
              disabled={!table || running}
            />
          </div>
        </header>

        <form className="zrv-ir-filters" onSubmit={submit} aria-label="Filters" noValidate>
          <label className="zrv-ir-field" htmlFor={`${id}-div`}>
            <span>Division</span>
            <select id={`${id}-div`} value={draft.div} onChange={change('div')}>
              <option value="">Select</option>
              {CONTRACTOR_DIVISIONS.map((division) => (
                <option key={division.value} value={division.value}>
                  {division.label}
                </option>
              ))}
              <option value="ALL">ALL</option>
            </select>
          </label>
          {names('cont', 'Contractor Name', 'Any contractor', options.data?.contractors)}
          {names('dept', 'Department', 'Any department', options.data?.departments)}
          {day('from', 'From Date')}
          {day('to', 'To Date')}
          <div className="zrv-ir-filters__actions">
            <button type="submit" className="zrv-ir-btn zrv-ir-btn--primary" disabled={running}>
              <OrvexaIcon name="check" size={15} />
              {running ? 'Running…' : 'Run'}
            </button>
            <button type="button" className="zrv-ir-btn" onClick={reset} disabled={running}>
              <OrvexaIcon name="rotate-ccw" size={15} />
              Reset
            </button>
          </div>
        </form>
        {options.status === 'error' && (
          <p className="zrv-ir-error" role="alert">
            The contractor and department suggestions could not be loaded. You can still type a
            name.{' '}
            <button type="button" onClick={options.reload}>
              Retry
            </button>
          </p>
        )}

        <div
          className="zrv-hr-track att-sum-tabs"
          role="tablist"
          aria-label="Contractor summary views"
          style={{ '--step': tab, '--n': SUMMARY_VIEWS.length }}
          onKeyDown={onTabKey}
        >
          <span className="zrv-hr-track__fill" aria-hidden="true" />
          {SUMMARY_VIEWS.map((item, index) => (
            <button
              key={item.value}
              ref={(node) => {
                tabRefs.current[index] = node
              }}
              type="button"
              role="tab"
              id={`${id}-tab-${item.value}`}
              aria-selected={index === tab}
              aria-controls={`${id}-panel`}
              tabIndex={index === tab ? 0 : -1}
              className="zrv-hr-track__step"
              onClick={() => choose(index)}
            >
              <span className="zrv-hr-track__n" aria-hidden="true">
                <OrvexaIcon name={item.icon} size={15} />
              </span>
              <span className="zrv-hr-track__t">
                <b>{item.label}</b>
                <small>{item.hint}</small>
              </span>
            </button>
          ))}
        </div>

        <section
          id={`${id}-panel`}
          role="tabpanel"
          aria-labelledby={`${id}-tab-${view.value}`}
          className="zrv-ir-card zrv-ir-stream"
        >
          <header className="zrv-ir-card__head">
            <h2>{view.label}</h2>
            {run.refreshing && (
              <span className="zrv-ir-updating" role="status">
                <OrvexaIcon name="refresh-cw" size={13} />
                Updating…
              </span>
            )}
          </header>
          <ResourceState
            resource={run}
            label="contractor summary"
            isEmpty={(data) => data?.ebsAvailable === false}
            empty={
              <EmptyState
                role={null}
                icon="fingerprint"
                {...emptyCopy(run.data?.ebsMessage, 'empty')}
              />
            }
            loadingVariant="table"
            skeletonColumns={11}
            skeletonTableChrome={false}
            skeletonRows={8}
          >
            {() =>
              table && (
                <SummaryTable
                  view={view}
                  table={table}
                  page={page}
                  onPage={setPage}
                  busy={run.refreshing}
                />
              )
            }
          </ResourceState>
        </section>
      </div>
    </AttPage>
  )
}

function SummaryTable({ view, table, page: requested, onPage, busy }) {
  const { page, pages, rows } = tablePage(table.rows, requested, PAGE_SIZE)
  const start = (page - 1) * PAGE_SIZE
  const amount = (index) =>
    table.amounts.includes(index) || COUNTS.has(table.head[index]) ? 'att-num' : undefined
  return (
    <>
      <div
        className="zrv-ir-tablewrap"
        tabIndex={0}
        role="region"
        aria-label={view.label}
        aria-busy={busy || undefined}
      >
        <table
          className={`zrv-ir-table zrv-report-table att-sum-table${table.head.length > 10 ? ' zrv-ir-table--wide' : ''}`}
        >
          <caption className="zrv-hr-sr">{view.label}</caption>
          <thead>
            <tr>
              {table.head.map((label, index) => (
                <th key={label} scope="col" className={amount(index)}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <EmptyTableRow colSpan={table.head.length} {...emptyCopy(view.empty, 'filtered')} />
            )}
            {rows.map((row, rowIndex) => (
              <tr key={start + rowIndex} className={row.subtotal ? 'att-sum-subtotal' : undefined}>
                {row.cells.map((cell, index) => (
                  <td
                    key={table.head[index]}
                    className={amount(index)}
                    // The words of a subtotal row are their own labels; only its amounts need one.
                    data-label={
                      row.subtotal && !table.amounts.includes(index) ? undefined : table.head[index]
                    }
                  >
                    {row.subtotal ? cellText(cell) : recordText(cell, table.head[index])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              {table.foot.map((cell, index) => (
                <td
                  key={table.head[index]}
                  className={amount(index)}
                  data-label={isFigure(cell) ? table.head[index] : undefined}
                >
                  {cellText(cell)}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      <ReportPager
        page={page}
        pages={pages}
        total={table.records}
        disabled={busy}
        label={`${view.label} pages`}
        onPage={onPage}
      />
    </>
  )
}
