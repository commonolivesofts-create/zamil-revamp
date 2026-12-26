import { useEffect, useId, useState } from 'react'
import { flushSync } from 'react-dom'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import ContentSkeleton from '@/components/feedback/ContentSkeleton.jsx'
import { Feedback, ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { SearchableLookup } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { ReportPager } from '@/features/hr/recruitment/shared/components/ReportPager.jsx'
import { downloadCsv } from '@/features/hr/recruitment/shared/reportExport.js'
import { useSettled } from '@/features/hr/recruitment/shared/useSettled.js'
import { apiClient } from '@/services/api/apiClient.js'
import { readAllPages } from '@/services/api/readAllPages.js'
import {
  ALL,
  EXPORT_COLUMNS,
  EXPORT_MAX_PAGES,
  EXPORT_PAGE_SIZE,
  MONTHS,
  MONTH_LABEL,
  OVERTIME_REGISTER_BASE as BASE,
  PAGE_SIZE,
  SOURCE_UNAVAILABLE,
  currentYear,
  exportFileName,
  exportRows,
  formatAmount,
  formatHours,
  monthOf,
  reportParams,
  sumTotals,
  yearProblem,
} from './overtimeRegister.js'
import '@/styles/hr-recruitment.css'
import '@/styles/hr-insight-report.css'
import '@/styles/report-table.css'
import '@/styles/overtime-register.css'

// CI3 pmform "Employee Overtime Report" (Emp_overtime) over XXRPT_OVERTIME_REGISTER: Division
// (payroll), Emp# (or all), Year and Run; 32 columns with Basic and monthly pay-value totals.
const TITLE = 'Employee Overtime Register'
const BREADCRUMB = ['Operations', 'Overtime Register']

// The source view may be missing in an environment (503 REPORT_SOURCE_UNAVAILABLE): that is an
// expected state of this report, so it is returned as data instead of a connection failure.
async function readSource(path, params, signal) {
  try {
    return await apiClient.get(path, { params, signal, retryRead: false })
  } catch (error) {
    if (error?.code === SOURCE_UNAVAILABLE) return { unavailable: error.message }
    throw error
  }
}
const loadFilters = async (signal) => {
  const result = await readSource(`${BASE}/filters`, undefined, signal)
  return result.unavailable ? result : result.data
}
const loadPage = async (params, page, limit, signal) => {
  const result = await readSource(BASE, { ...params, page, limit }, signal)
  if (result.unavailable) return result
  return { ...result.data, pagination: result.pagination }
}
const searchEmployees = async (q, signal) =>
  (await apiClient.get(`${BASE}/employees`, { params: q ? { q } : undefined, signal })).data

export default function OvertimeRegisterPage() {
  const filters = useResource('overtime-register-filters', loadFilters)
  const initial = () => ({ payroll: ALL, employee: null, year: String(currentYear()) })
  const [form, setForm] = useState(initial)
  const [yearError, setYearError] = useState('')
  const [ran, setRan] = useState(null)
  const [version, setVersion] = useState(0)
  const [page, setPage] = useState(1)
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(null)
  const [printSet, setPrintSet] = useState(null)

  const params = ran && reportParams(ran)
  const report = useResource(
    params ? `overtime-register:${version}:${JSON.stringify(params)}:${page}` : null,
    (signal) => loadPage(params, page, PAGE_SIZE, signal),
    { keepPreviousData: true },
  )

  useEffect(() => {
    const after = () => setPrintSet(null)
    window.addEventListener('afterprint', after)
    return () => window.removeEventListener('afterprint', after)
  }, [])

  const sourceMissing = filters.data?.unavailable || report.data?.unavailable
  const payrolls =
    filters.status === 'ready' && !filters.data?.unavailable ? filters.data.payrolls : []
  const loading =
    Boolean(params) &&
    (report.status === 'loading' || Boolean(report.refreshing) || Boolean(report.stale))
  const ready =
    Boolean(params) && report.status === 'ready' && !loading && !report.data?.unavailable
  const rows = ready ? (report.data?.rows ?? []) : []
  const totals = ready ? report.data?.totals : null
  const total = ready ? (report.data?.pagination?.total ?? 0) : 0
  const pages = Math.max(1, report.data?.pagination?.totalPages ?? 1)

  const run = (event) => {
    event.preventDefault()
    const problem = yearProblem(form.year)
    setYearError(problem)
    if (problem) return
    setRan({
      payroll: form.payroll,
      employeeNumber: form.employee?.employeeNumber ?? ALL,
      employeeName: form.employee?.name ?? '',
      year: form.year.trim(),
    })
    setVersion((value) => value + 1)
    setPage(1)
    setNotice(null)
  }

  const loadAll = async (message) => {
    setBusy(message)
    try {
      const all = await readAllPages(
        async (number) => {
          const result = await loadPage(params, number, EXPORT_PAGE_SIZE)
          if (result.unavailable) throw new Error(result.unavailable)
          return { items: result.rows, pagination: result.pagination }
        },
        {
          maxPages: EXPORT_MAX_PAGES,
          tooLarge: () =>
            new Error(
              'The result is too large to export at once. Narrow the filters and try again.',
            ),
        },
      )
      return { rows: all, totals: sumTotals(all) }
    } finally {
      setBusy(null)
    }
  }
  const exportCsv = async () => {
    try {
      const all = await loadAll('Preparing the Excel export…')
      downloadCsv(exportRows(all.rows, all.totals), EXPORT_COLUMNS, exportFileName(params))
      setNotice({
        kind: 'success',
        message: `Exported ${all.rows.length} row${all.rows.length === 1 ? '' : 's'}.`,
        details: [],
      })
    } catch (error) {
      setNotice({ kind: 'error', message: error?.message || 'The export failed.', details: [] })
    }
  }
  const printAll = async () => {
    try {
      const all = await loadAll('Preparing the print view…')
      flushSync(() => setPrintSet(all))
      window.print()
    } catch (error) {
      setNotice({ kind: 'error', message: error?.message || 'Printing failed.', details: [] })
    }
  }

  const payrollLabel = (value) => (value ? value : 'All payrolls')
  const employeeLabel = (filter) =>
    filter.employeeNumber
      ? `${filter.employeeNumber}${filter.employeeName ? ` · ${filter.employeeName}` : ''}`
      : 'All employees'
  const scope = ran && `${payrollLabel(ran.payroll)} · ${employeeLabel(ran)} · ${ran.year}`

  return (
    <div className="zrv-hr zrv-hr--report zrv-ir zrv-otr">
      <header className="zrv-ir-head">
        <div className="zrv-ir-head__title">
          <nav aria-label="Breadcrumb">
            <ol className="zrv-ir-crumb">
              {BREADCRUMB.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ol>
          </nav>
          <h1 className="zrv-hr-title">{TITLE}</h1>
          <p className="zrv-hr-sub">
            Monthly overtime hours and pay values per employee for a payroll year.
          </p>
        </div>
        <div className="zrv-ir-head__actions">
          <button
            type="button"
            className="zrv-ir-btn"
            onClick={exportCsv}
            disabled={!ready || !total || Boolean(busy)}
            title="Export the full result for Excel (CSV)"
          >
            <OrvexaIcon name="download" size={16} />
            <span>Export to Excel</span>
          </button>
          <button
            type="button"
            className="zrv-ir-btn"
            onClick={printAll}
            disabled={!ready || !total || Boolean(busy)}
            title="Print the full result"
          >
            <OrvexaIcon name="printer" size={16} />
            <span>Print</span>
          </button>
        </div>
      </header>

      <Feedback feedback={notice} onDismiss={() => setNotice(null)} />
      {busy && (
        <p className="zrv-admin-state" role="status">
          {busy}
        </p>
      )}

      <section className="zrv-ir-card" aria-labelledby="otr-filter-title">
        <header className="zrv-ir-card__head">
          <span className="zrv-hr-bubble">
            <OrvexaIcon name="sliders-horizontal" size={18} />
          </span>
          <div>
            <h2 id="otr-filter-title">Report filters</h2>
            <p className="zrv-hr-sub">Choose the payroll, employee and year, then select Run.</p>
          </div>
        </header>
        <form className="zrv-ir-filters zrv-ir-filters--plain" onSubmit={run} noValidate>
          <label className="zrv-ir-field" htmlFor="otr-payroll">
            <span>Division (payroll)</span>
            <select
              id="otr-payroll"
              value={form.payroll}
              disabled={filters.status === 'loading'}
              onChange={(event) => {
                const payroll = event.target.value
                setForm((value) => ({ ...value, payroll }))
              }}
            >
              <option value={ALL}>All payrolls</option>
              {payrolls.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <EmployeePicker
            value={form.employee}
            onChange={(employee) => setForm((value) => ({ ...value, employee }))}
          />
          <label className="zrv-ir-field" htmlFor="otr-year">
            <span>Year</span>
            <input
              id="otr-year"
              type="number"
              inputMode="numeric"
              min="1990"
              max="2100"
              step="1"
              required
              value={form.year}
              aria-invalid={yearError ? 'true' : undefined}
              aria-describedby={yearError ? 'otr-year-error' : undefined}
              onChange={(event) => {
                const year = event.target.value
                setForm((value) => ({ ...value, year }))
                setYearError('')
              }}
            />
            {yearError && (
              <small id="otr-year-error" className="zrv-auth-field-error">
                {yearError}
              </small>
            )}
          </label>
          <div className="zrv-ir-filters__actions">
            <button type="submit" className="zrv-ir-btn zrv-ir-btn--primary" disabled={loading}>
              <OrvexaIcon name="chart-column" size={15} /> Run
            </button>
          </div>
        </form>
      </section>

      {sourceMissing ? (
        <StateCard
          icon="database-zap"
          title="Report source not available"
          text={`${sourceMissing} Ask the system administrator to make the overtime register reporting view available; no data can be shown until then.`}
        />
      ) : !params ? (
        <StateCard
          icon="clock"
          title="Run the report"
          text="Choose the filters above and select Run to load the overtime register."
        />
      ) : report.status === 'error' ? (
        <div className="zrv-admin-panel">
          <ResourceState resource={report} label="overtime register" empty="No rows">
            {() => null}
          </ResourceState>
        </div>
      ) : (
        <section
          className="zrv-ir-card zrv-ir-stream"
          aria-labelledby="otr-table-title"
          aria-busy={loading || undefined}
        >
          <header className="zrv-ir-card__head">
            <h2 id="otr-table-title">
              Overtime register{' '}
              <small>
                {scope} · {loading ? 'Loading…' : `${total} row${total === 1 ? '' : 's'}`}
              </small>
            </h2>
          </header>
          {loading ? (
            <ContentSkeleton
              variant="table"
              label="Loading the overtime register"
              pageChrome={false}
              stats={false}
              tableChrome={false}
              columns={10}
              rows={8}
            />
          ) : !total ? (
            <StateCard
              plain
              icon="search-x"
              title="No overtime found"
              text="No overtime is recorded for these filters. Try another payroll, employee or year."
            />
          ) : (
            <>
              <div
                className="zrv-ir-tablewrap zrv-otr-wrap"
                tabIndex={0}
                role="region"
                aria-label="Overtime register results"
              >
                <RegisterTable rows={rows} totals={totals} offset={(page - 1) * PAGE_SIZE} />
              </div>
              <ReportPager
                page={page}
                pages={pages}
                total={total}
                label="Overtime register pages"
                onPage={setPage}
              />
            </>
          )}
        </section>
      )}

      {printSet && (
        <div className="zrv-otr-print-cover" aria-hidden="true">
          <div className="zrv-otr-print">
            <h1>{TITLE}</h1>
            <p>
              {scope} · {printSet.rows.length} row{printSet.rows.length === 1 ? '' : 's'}
            </p>
            <RegisterTable rows={printSet.rows} totals={printSet.totals} offset={0} />
          </div>
        </div>
      )}
    </div>
  )
}

function StateCard({ icon, title, text, plain = false }) {
  const body = (
    <div className="zrv-otr-state" role="status">
      <span className="zrv-otr-state__icon" aria-hidden="true">
        <OrvexaIcon name={icon} size={22} />
      </span>
      <b className="zrv-otr-state__title">{title}</b>
      <span className="zrv-otr-state__text">{text}</span>
    </div>
  )
  return plain ? body : <section className="zrv-ir-card">{body}</section>
}

function RegisterTable({ rows, totals, offset }) {
  return (
    <table className="zrv-ir-table zrv-report-table zrv-otr-table">
      <caption className="zrv-hr-sr">
        Employee overtime register: hours and pay value for each month, with totals of Basic and
        monthly pay values.
      </caption>
      <thead>
        <tr>
          <th scope="col" rowSpan={2} className="zrv-otr-sticky zrv-otr-sticky--index">
            #
          </th>
          <th scope="col" rowSpan={2}>
            Organization name
          </th>
          <th scope="col" rowSpan={2}>
            Year
          </th>
          <th scope="col" rowSpan={2}>
            Payroll name
          </th>
          <th scope="col" rowSpan={2} className="zrv-otr-sticky zrv-otr-sticky--number">
            Employee number
          </th>
          <th scope="col" rowSpan={2} className="zrv-otr-sticky zrv-otr-sticky--name">
            Full name
          </th>
          <th scope="col" rowSpan={2} className="zrv-hr-is-num">
            Basic
          </th>
          {MONTHS.map((month) => (
            <th key={month} scope="colgroup" colSpan={2} className="zrv-otr-month">
              {MONTH_LABEL[month]}
            </th>
          ))}
          <th scope="col" rowSpan={2}>
            CC
          </th>
        </tr>
        <tr>
          {MONTHS.map((month) => (
            <MonthHeads key={month} month={month} />
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={`${row.organizationName}|${row.payrollName}|${row.employeeNumber}|${index}`}>
            <td className="zrv-otr-sticky zrv-otr-sticky--index zrv-hr-is-num">
              {offset + index + 1}
            </td>
            <td>{row.organizationName ?? ''}</td>
            <td className="zrv-hr-is-num">{row.year ?? ''}</td>
            <td>{row.payrollName ?? ''}</td>
            <td className="zrv-otr-sticky zrv-otr-sticky--number">{row.employeeNumber ?? ''}</td>
            <td className="zrv-otr-sticky zrv-otr-sticky--name">{row.fullName ?? ''}</td>
            <td className="zrv-hr-is-num">{formatAmount(row.basic)}</td>
            {MONTHS.map((month) => {
              const value = monthOf(row, month)
              return [
                <td key={`${month}-h`} className="zrv-hr-is-num zrv-otr-hours">
                  {formatHours(value.hours)}
                </td>,
                <td key={`${month}-p`} className="zrv-hr-is-num">
                  {formatAmount(value.payValue)}
                </td>,
              ]
            })}
            <td>{row.costCenter ?? ''}</td>
          </tr>
        ))}
      </tbody>
      {totals && (
        <tfoot>
          <tr className="zrv-otr-total">
            <td className="zrv-otr-sticky zrv-otr-sticky--index" />
            <td colSpan={3} />
            <td className="zrv-otr-sticky zrv-otr-sticky--number" />
            <th scope="row" className="zrv-otr-sticky zrv-otr-sticky--name">
              Total (all filtered rows)
            </th>
            <td className="zrv-hr-is-num">{formatAmount(totals.basic)}</td>
            {MONTHS.map((month) => [
              <td key={`${month}-h`} className="zrv-otr-hours" />,
              <td key={`${month}-p`} className="zrv-hr-is-num">
                {formatAmount(totals.payValues?.[month])}
              </td>,
            ])}
            <td />
          </tr>
        </tfoot>
      )}
    </table>
  )
}

function MonthHeads({ month }) {
  return (
    <>
      <th scope="col" className="zrv-hr-is-num zrv-otr-hours">
        <span className="zrv-hr-sr">{MONTH_LABEL[month]} </span>Hours
      </th>
      <th scope="col" className="zrv-hr-is-num">
        <span className="zrv-hr-sr">{MONTH_LABEL[month]} </span>Pay value
      </th>
    </>
  )
}

// Emp# filter: an active employee (server search) or, when cleared, all employees.
function EmployeePicker({ value, onChange }) {
  const id = useId()
  const statusId = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const search = useSettled(query.trim(), 250)
  const results = useResource(
    open ? `overtime-register-employees:${search.toLowerCase()}` : null,
    (signal) => searchEmployees(search, signal),
  )
  const pending = open && (search !== query.trim() || ['idle', 'loading'].includes(results.status))
  const items = !pending && results.status === 'ready' ? results.data : []
  const status = pending
    ? 'Searching…'
    : results.status === 'error'
      ? 'Employees could not be loaded.'
      : `${items.length} employee${items.length === 1 ? '' : 's'} found`
  return (
    <div className="zrv-ir-field zrv-otr-employee">
      <label htmlFor={id}>Employee</label>
      <SearchableLookup
        id={id}
        value={value?.employeeNumber ?? ''}
        customValue={value ? `${value.employeeNumber} · ${value.name ?? ''}` : ''}
        options={items.map((employee) => ({
          code: employee.employeeNumber,
          name: `${employee.employeeNumber} · ${employee.name ?? ''}`,
          employee,
        }))}
        onChange={(option) => onChange(option.employee)}
        onClear={() => onChange(null)}
        onSearch={setQuery}
        onOpenChange={setOpen}
        searchPending={pending}
        maxLength={100}
        describedBy={statusId}
        placeholder="All employees"
        noResults={pending || results.status === 'error' ? status : 'No matching active employee'}
      />
      <span id={statusId} className="zrv-hr-sr" role="status" aria-live="polite">
        {open ? status : ''}
      </span>
    </div>
  )
}
