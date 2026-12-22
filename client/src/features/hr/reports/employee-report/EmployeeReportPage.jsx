import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import ContentSkeleton from '@/components/feedback/ContentSkeleton.jsx'
import { Feedback, ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { COMMON_TEXT } from '../../recruitment/shared/text/commonText.js'
import { EMPLOYEE_REPORT_TEXT as T } from '../../recruitment/shared/text/employeeReportText.js'
import {
  EMPLOYEE_REPORT_PAGE_SIZE as PAGE_SIZE,
  hrRecruitmentServices,
} from '../../recruitment/shared/hrRecruitmentService.js'
import { businessToday, enDate } from '../../recruitment/shared/hrFormat.js'
import { ReportPager } from '../../recruitment/shared/components/ReportPager.jsx'
import { downloadCsv, printPdf } from '../../recruitment/shared/reportExport.js'
import {
  ALL_DEPARTMENTS,
  csvFileName,
  filterRows,
  quickRanges,
  validateParams,
} from './employeeReportModel.js'
import '@/styles/hr-recruitment.css'
import '@/styles/hr-insight-report.css'
import '@/styles/report-table.css'

// CI3 HR Employee report (reports/employee) over XX_DIGI_EMP_MASTER. The table columns and
// employee-report scope matches the CI3 screen; only the UI is modern.
const service = hrRecruitmentServices.reports
const C = T.columns
const COLUMNS = Object.freeze([
  { key: 'index', label: C.index, fixed: true },
  { key: 'employeeNumber', label: C.employeeNumber, sort: true, numeric: true },
  { key: 'name', label: C.name, sort: true },
  {
    key: 'birthDate',
    label: C.birthDate,
    sort: true,
    show: (row) => (row.birthDate ? enDate(row.birthDate) : ''),
  },
  { key: 'age', label: C.age, sort: true, numeric: true },
  { key: 'nationality', label: C.nationality, sort: true },
  { key: 'jobTitle', label: C.job, sort: true },
  { key: 'departmentName', label: C.department, sort: true },
  { key: 'position', label: C.position, sort: true },
  { key: 'nationalId', label: C.nationalId, show: (row) => row.nationalId ?? '' },
  { key: 'startDate', label: C.startDate, sort: true, show: (row) => enDate(row.startDate) },
  { key: 'years', label: C.years, sort: true, numeric: true, show: (row) => row.years.toFixed(2) },
  {
    key: 'endDate',
    label: C.endDate,
    sort: true,
    show: (row) => (row.endDate ? enDate(row.endDate) : ''),
  },
  { key: 'leavingReason', label: C.leavingReason, sort: true },
])
const valueOf = (column, row) => (column.show ? column.show(row) : (row[column.key] ?? ''))

export default function EmployeeReportPage() {
  const departments = useResource('hr-employee-report-departments', (signal) =>
    service.departments({ signal }),
  )
  return (
    <div className="zrv-hr zrv-hr--report zrv-ir">
      {departments.status === 'ready' ? (
        <Report departments={departments.data} />
      ) : (
        <div className="zrv-admin-panel">
          <ResourceState
            resource={departments}
            label={COMMON_TEXT.loadingLookups}
            empty={T.table.noData}
          >
            {() => null}
          </ResourceState>
        </div>
      )}
    </div>
  )
}

function Report({ departments }) {
  const navigate = useNavigate()
  const today = businessToday()
  const initial = () => ({
    department: ALL_DEPARTMENTS,
    from: quickRanges(today).SINCE_2000[0],
    to: today,
    search: '',
  })
  const departmentName = (code) => departments.find((item) => item.code === code)?.name ?? code
  const [params, setParams] = useState(initial)
  const [ran, setRan] = useState(initial)
  const [errors, setErrors] = useState({})
  const [version, setVersion] = useState(0)
  // CI3 orders by employee number descending.
  const [sort, setSort] = useState({ key: 'employeeNumber', direction: -1 })
  const [page, setPage] = useState(0)
  const [notice, setNotice] = useState(null)
  const [printRows, setPrintRows] = useState(null)
  const [busy, setBusy] = useState(null)

  const query = {
    dateFrom: ran.from,
    dateTo: ran.to,
    department: ran.department,
    status: 'ALL',
    sortBy: sort.key,
    sortDir: sort.direction > 0 ? 'asc' : 'desc',
  }
  const searching = Boolean(ran.search.trim())
  const report = useResource(
    searching ? null : `hr-employee-report:${version}:${JSON.stringify(query)}:${page}`,
    (signal) =>
      service.employeeReport({ ...query, page: page + 1, pageSize: PAGE_SIZE }, { signal }),
    { keepPreviousData: true },
  )
  // When searching, load all rows once for the run so matches on any page are found.
  const allReport = useResource(
    searching ? `hr-employee-report-all:${version}:${JSON.stringify(query)}` : null,
    (signal) => service.allRows(query, { signal }),
    { keepPreviousData: true },
  )

  useEffect(() => {
    const after = () => setPrintRows(null)
    window.addEventListener('afterprint', after)
    return () => window.removeEventListener('afterprint', after)
  }, [])

  const run = () => {
    const found = validateParams(params)
    setErrors(found)
    if (Object.keys(found).length) return
    setRan({ ...params, search: params.search.trim() })
    setVersion((value) => value + 1)
    setPage(0)
    setNotice(null)
  }

  const activeReport = searching ? allReport : report
  const loading =
    activeReport.status === 'loading' ||
    Boolean(activeReport.refreshing) ||
    Boolean(activeReport.stale)
  const ready = activeReport.status === 'ready' && !loading

  let allMatched = []
  if (ready) {
    allMatched = searching
      ? filterRows(allReport.data ?? [], { search: ran.search })
      : (report.data?.rows ?? [])
  }
  const total = searching ? allMatched.length : (report.data?.pagination?.total ?? 0)
  const pages = Math.max(
    1,
    searching ? Math.ceil(total / PAGE_SIZE) : (report.data?.pagination?.totalPages ?? 1),
  )
  const current = Math.min(page, pages - 1)
  const rows = searching
    ? allMatched.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE)
    : allMatched
  const view = printRows ?? rows

  const sortBy = (key) => {
    setSort((value) =>
      value.key === key ? { key, direction: -value.direction } : { key, direction: 1 },
    )
    setPage(0)
  }

  const loadAll = async (message) => {
    setBusy(message)
    try {
      return await service.allRows(query)
    } finally {
      setBusy(null)
    }
  }
  const exportColumns = (all) => {
    const numbers = new Map(all.map((row, index) => [row, index + 1]))
    return COLUMNS.map((column) => ({
      label: column.label,
      value: (row) => (column.key === 'index' ? numbers.get(row) : valueOf(column, row)),
    }))
  }
  const exportCsv = async () => {
    try {
      const all = searching ? allMatched : await loadAll(T.exporting)
      downloadCsv(all, exportColumns(all), csvFileName(ran).replace(/\.csv$/, ''))
      setNotice({ kind: 'success', message: T.exported(all.length), details: [] })
    } catch (error) {
      setNotice({ kind: 'error', message: error?.message || T.exportFailed, details: [] })
    }
  }
  const exportPdf = async () => {
    try {
      const all = searching ? allMatched : await loadAll(T.exporting)
      printPdf(all, exportColumns(all), T.title)
    } catch (error) {
      setNotice({ kind: 'error', message: error?.message || T.exportFailed, details: [] })
    }
  }
  const printAll = async () => {
    try {
      const all = searching ? allMatched : await loadAll(T.printing)
      flushSync(() => setPrintRows(all))
      window.print()
    } catch (error) {
      setNotice({ kind: 'error', message: error?.message || T.exportFailed, details: [] })
    }
  }

  return (
    <>
      <header className="zrv-ir-head">
        <div className="zrv-ir-head__title">
          <nav aria-label="Breadcrumb">
            <ol className="zrv-ir-crumb">
              {T.breadcrumb.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ol>
          </nav>
          <h1 className="zrv-hr-title">{T.title}</h1>
          <p className="zrv-hr-sub">{T.subtitle}</p>
        </div>
        <div className="zrv-ir-head__actions">
          <button
            type="button"
            className="zrv-ir-btn"
            onClick={() => navigate('/dashboard')}
            title={T.tools.home}
          >
            <OrvexaIcon name="house" size={16} />
            <span>{T.tools.home}</span>
          </button>
          <button
            type="button"
            className="zrv-ir-btn"
            onClick={exportCsv}
            disabled={!ready || !total || Boolean(busy)}
            title={T.tools.export}
          >
            <OrvexaIcon name="download" size={16} />
            <span>{T.tools.export}</span>
          </button>
          <button
            type="button"
            className="zrv-ir-btn"
            onClick={exportPdf}
            disabled={!ready || !total || Boolean(busy)}
            title={T.tools.exportPdf}
          >
            <OrvexaIcon name="file-text" size={16} />
            <span>{T.tools.exportPdf}</span>
          </button>
          <button
            type="button"
            className="zrv-ir-btn"
            onClick={printAll}
            disabled={!ready || Boolean(busy)}
            title={T.tools.print}
          >
            <OrvexaIcon name="printer" size={16} />
            <span>{T.tools.print}</span>
          </button>
        </div>
      </header>

      <Feedback feedback={notice} onDismiss={() => setNotice(null)} />
      {busy && (
        <p className="zrv-admin-state" role="status">
          {busy}
        </p>
      )}
      <section className="zrv-ir-card" aria-labelledby="er-filter-title">
        <header className="zrv-ir-card__head">
          <span className="zrv-hr-bubble">
            <OrvexaIcon name="sliders-horizontal" size={18} />
          </span>
          <div>
            <h2 id="er-filter-title">{T.setup.title}</h2>
            <p className="zrv-hr-sub">{T.setup.desc}</p>
          </div>
        </header>
        <form
          className="zrv-ir-filters zrv-ir-filters--plain"
          onSubmit={(event) => {
            event.preventDefault()
            run()
          }}
        >
          <label className="zrv-ir-field" htmlFor="er-dept">
            <span>{T.setup.department}</span>
            <select
              id="er-dept"
              value={params.department}
              onChange={(event) =>
                setParams((value) => ({ ...value, department: event.target.value }))
              }
            >
              <option value={ALL_DEPARTMENTS}>{T.summary.all}</option>
              {departments.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="zrv-ir-field" htmlFor="er-from">
            <span>{T.setup.from}</span>
            <input
              id="er-from"
              type="date"
              value={params.from}
              required
              aria-invalid={errors.from ? 'true' : undefined}
              aria-describedby={errors.from ? 'er-from-error' : undefined}
              onChange={(event) => {
                const value = event.target.value
                setParams((current) => ({ ...current, from: value }))
                setErrors((current) => ({ ...current, from: undefined }))
              }}
            />
            {errors.from && (
              <small id="er-from-error" className="zrv-auth-field-error">
                {errors.from}
              </small>
            )}
          </label>
          <label className="zrv-ir-field" htmlFor="er-to">
            <span>{T.setup.to}</span>
            <input
              id="er-to"
              type="date"
              value={params.to}
              required
              aria-invalid={errors.to ? 'true' : undefined}
              aria-describedby={errors.to ? 'er-to-error' : undefined}
              onChange={(event) => {
                const value = event.target.value
                setParams((current) => ({ ...current, to: value }))
                setErrors((current) => ({ ...current, to: undefined }))
              }}
            />
            {errors.to && (
              <small id="er-to-error" className="zrv-auth-field-error">
                {errors.to}
              </small>
            )}
          </label>
          <label className="zrv-ir-field zrv-ir-field--search" htmlFor="er-search">
            <span>{T.setup.search}</span>
            <span className="zrv-ir-search">
              <OrvexaIcon name="search" size={16} />
              <input
                id="er-search"
                type="text"
                value={params.search}
                onChange={(event) => setParams((p) => ({ ...p, search: event.target.value }))}
                placeholder="Search by emp no or name"
                aria-label={T.setup.search}
                autoComplete="off"
                spellCheck={false}
              />
              {params.search ? (
                <button
                  type="button"
                  className="zrv-ir-search__clear"
                  onClick={() => setParams((p) => ({ ...p, search: '' }))}
                  aria-label={T.setup.clearSearch}
                  title={T.setup.clearSearch}
                >
                  <OrvexaIcon name="x" size={14} />
                </button>
              ) : null}
            </span>
          </label>
          <div className="zrv-ir-filters__actions">
            <button type="submit" className="zrv-ir-btn zrv-ir-btn--primary">
              <OrvexaIcon name="chart-column" size={15} /> {T.setup.run}
            </button>
          </div>
        </form>
      </section>

      {report.status === 'error' && (
        <div className="zrv-admin-panel">
          <ResourceState resource={report} label={T.loading} empty={T.table.noData}>
            {() => null}
          </ResourceState>
        </div>
      )}

      {report.status !== 'error' && (
        <section
          className="zrv-ir-card zrv-ir-stream"
          aria-labelledby="er-table-title"
          aria-busy={loading || undefined}
        >
          <header className="zrv-ir-card__head">
            <h2 id="er-table-title">
              {T.title}{' '}
              <small>
                {ran.department === ALL_DEPARTMENTS
                  ? T.summary.all
                  : departmentName(ran.department)}{' '}
                · {enDate(ran.from)} – {enDate(ran.to)} ·{' '}
                {loading ? T.loading : T.table.count(view.length, total)}
              </small>
            </h2>
          </header>
          {loading ? (
            <ContentSkeleton
              variant="table"
              label={T.loading}
              pageChrome={false}
              stats={false}
              tableChrome={false}
              columns={COLUMNS.length}
              rows={8}
            />
          ) : (
            <>
              <div
                className="zrv-ir-tablewrap"
                tabIndex={0}
                role="region"
                aria-label={T.table.caption}
              >
                <table className="zrv-ir-table zrv-report-table">
                  <caption className="zrv-hr-sr">{T.table.caption}</caption>
                  <thead>
                    <tr>
                      {COLUMNS.map((column) => (
                        <th
                          key={column.key}
                          scope="col"
                          className={column.numeric ? 'zrv-hr-is-num' : undefined}
                          aria-sort={
                            sort.key === column.key
                              ? sort.direction > 0
                                ? 'ascending'
                                : 'descending'
                              : column.sort
                                ? 'none'
                                : undefined
                          }
                        >
                          {column.sort ? (
                            <button type="button" onClick={() => sortBy(column.key)}>
                              {column.label}
                              <OrvexaIcon
                                name={
                                  sort.key !== column.key
                                    ? 'chevrons-up-down'
                                    : sort.direction > 0
                                      ? 'chevron-up'
                                      : 'chevron-down'
                                }
                                size={13}
                              />
                            </button>
                          ) : (
                            column.label
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {view.map((row, index) => (
                      <tr key={row.employeeNumber} style={{ '--i': index }}>
                        {COLUMNS.map((column) => (
                          <td
                            key={column.key}
                            className={column.numeric ? 'zrv-hr-is-num' : undefined}
                          >
                            {column.key === 'index'
                              ? printRows
                                ? index + 1
                                : current * PAGE_SIZE + index + 1
                              : valueOf(column, row)}
                          </td>
                        ))}
                      </tr>
                    ))}
                    {!view.length && (
                      <tr>
                        <td colSpan={COLUMNS.length} className="zrv-hr-rp-empty">
                          {total ? T.table.empty : T.table.noData}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <ReportPager
                page={current + 1}
                pages={pages}
                total={total}
                label={T.title}
                onPage={(next) => setPage(next - 1)}
              />
            </>
          )}
        </section>
      )}
    </>
  )
}
