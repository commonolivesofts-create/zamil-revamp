// Daily Attendance (CI3 /daily-attendance): first and last biometric punch per employee per day,
// with the CI3 summary figures. Opens (and resets) on today, 15 rows a page. The punches come from
// the ADW copy of the biometric tables (POST /attendance/daily-attendance/list); until that copy
// exists the server answers `ebsAvailable: false` and the page shows its message instead of rows.
// CSV (UTF-8 BOM, five CI3 columns, header-only when empty) from the server's export.
import { useState } from 'react'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import { Card, Foot, Hero } from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import AttExportButton from '../components/AttExportButton.jsx'
import AttPage from '../components/AttPage.jsx'
import { ATT_BREADCRUMB, display, numberFormat } from '../attFormat.js'
import {
  dailyAttendanceFileName,
  dailyAttendanceToday,
  validateDailyAttendance,
  workHours,
} from '../attDaily.js'
import { ATT_REPORTS } from '../attendanceService.js'
import { attReportSource } from '../attReportSource.js'

const PAGE_SIZE = 15
const EMPTY = 'No attendance found for the selected dates.'
const FIELDS = [
  { key: 'fromDate', label: 'From Date', type: 'date' },
  { key: 'toDate', label: 'To Date', type: 'date' },
  { key: 'search', label: 'Employee Search', type: 'text', placeholder: 'Number or employee name' },
]
const FILTER_KEYS = FIELDS.map((f) => f.key)
const REQUIRED = Object.freeze(['fromDate', 'toDate'])
const NO_SORT = Object.freeze({ key: '', order: 'asc' })

const COLUMNS = [
  { key: 'empNo', label: 'Employee Code', render: (r) => display(r.empNo) },
  { key: 'empName', label: 'Employee Name', render: (r) => <b>{display(r.empName)}</b> },
  { key: 'date', label: 'Attendance Date', render: (r) => display(r.attDateDisplay) },
  { key: 'punchIn', label: 'Clock In', render: (r) => display(r.punchIn) },
  { key: 'punchOut', label: 'Clock Out', render: (r) => display(r.punchOut) },
  { key: 'workTime', label: 'Work Hours', render: (r) => workHours(r.workTime) },
]

/**
 * The report source plus: the summary of a filter set (shared by the overview cards, taken from
 * the table's own response when it comes first), the filters of the shown table (export file
 * name) and the "biometric data not available" notice of the last table load.
 */
function createSource(onNotice) {
  const source = attReportSource(ATT_REPORTS.dailyAttendance, {
    filterKeys: FILTER_KEYS,
    search: false,
  })
  const summaries = new Map()
  let applied = {}
  const remember = (key, loading) => {
    const picked = loading.then(
      (page) => ({ summary: page.summary ?? {}, ebsAvailable: page.ebsAvailable !== false }),
      (error) => {
        summaries.delete(key)
        throw error
      },
    )
    summaries.set(key, picked)
    return picked
  }
  const list = async (query, options) => {
    const loading = source.list(query, options)
    if ((query.limit ?? PAGE_SIZE) > 1) {
      const key = JSON.stringify(source.filtersOf(query))
      applied = source.filtersOf(query)
      if (!summaries.has(key)) remember(key, loading).catch(() => {})
    }
    const page = await loading
    if ((query.limit ?? PAGE_SIZE) > 1)
      onNotice(page.ebsAvailable === false ? page.ebsMessage || EMPTY : null)
    return page
  }
  const summary = (query) => {
    const key = JSON.stringify(source.filtersOf(query))
    return summaries.get(key) ?? remember(key, source.list({ ...query, page: 1, limit: 1 }))
  }
  return {
    ...source,
    list,
    summary,
    fileName: () => dailyAttendanceFileName(applied),
    reset: () => summaries.clear(),
  }
}

const n = (value) => numberFormat(value ?? 0)

/** CI3 get_summary tiles; late, absent and leave are always 0 there and stay 0 here. */
const TILES = Object.freeze([
  {
    key: 'checkedIn',
    label: 'Checked In',
    icon: 'user-check',
    theme: 'mint',
    foot: (s) => `${n(s.onTime)} arrived on time · ${n(s.scheduledEmployees)} scheduled`,
  },
  {
    key: 'notCheckedIn',
    label: 'Not Checked In',
    icon: 'user-x',
    theme: 'amber',
    foot: (s) => `${n(s.absent)} marked absent`,
  },
  {
    key: 'missingPunch',
    label: 'Missing Punch',
    icon: 'fingerprint',
    theme: 'primary',
    foot: () => 'Only one punch is available',
  },
  {
    key: 'late',
    label: 'Late Arrivals',
    icon: 'timer',
    theme: 'mint',
    foot: (s) =>
      `${n(s.totalLateMinutes)} late minutes · ${n(s.approvedLeave)} on approved leave · ${n(
        (s.weekend ?? 0) + (s.occasion ?? 0),
      )} off-day or holiday`,
  },
])

const cards = (source) =>
  TILES.map((tile, index) => ({
    key: tile.key,
    load: ({ query }) => source.summary(query),
    render: (data) => (
      <Card index={index} icon={tile.icon} label={tile.label} theme={tile.theme}>
        <Hero value={data?.summary[tile.key]} unit="employees" />
        {data && <Foot>{data.ebsAvailable ? tile.foot(data.summary) : 'Not available'}</Foot>}
      </Card>
    ),
  }))

export default function AttDailyAttendancePage() {
  const [notice, setNotice] = useState(null)
  const [source] = useState(() => createSource(setNotice))
  const [overview] = useState(() => cards(source))
  const [initial] = useState(() => dailyAttendanceToday())
  return (
    <AttPage title="Daily Attendance" bare>
      <InsightReport
        variant="att-daily"
        title="Daily Attendance"
        subtitle="See who is present, late, missing a punch, absent, or on approved leave for the selected day."
        heading="Daily Employee Roster"
        breadcrumb={ATT_BREADCRUMB}
        resourceKey="attendance-daily"
        list={source.list}
        onRefresh={source.reset}
        pageSize={PAGE_SIZE}
        empty={notice ?? EMPTY}
        initial={initial}
        required={REQUIRED}
        fields={FIELDS}
        columns={COLUMNS}
        cards={overview}
        defaultSort={NO_SORT}
        exportable={false}
        validate={validateDailyAttendance}
        tools={
          <AttExportButton
            source={source}
            permission="ATTENDANCE.DAILY_ATTENDANCE:EXPORT"
            filePrefix="daily_attendance"
            fileName={source.fileName}
          />
        }
        numberOf={(r) => `Emp # ${display(r.empNo)}`}
        // The server groups by employee, name, day and duty hours: together they are unique.
        rowKey={(r) =>
          `${r.empNo ?? ''}-${r.empName ?? ''}-${r.attDateDisplay ?? ''}-${r.workTime ?? ''}`
        }
        summary={(r) => ({
          heading: display(r.empName),
          eyebrow: display(r.attDateDisplay),
          meta: `Emp # ${display(r.empNo)}`,
          facts: [
            ['Employee Code', display(r.empNo)],
            ['Employee Name', display(r.empName)],
            ['Attendance Date', display(r.attDateDisplay)],
            ['Clock In', display(r.punchIn)],
            ['Clock Out', display(r.punchOut)],
            ['Work Hours', workHours(r.workTime)],
          ],
        })}
      />
    </AttPage>
  )
}
