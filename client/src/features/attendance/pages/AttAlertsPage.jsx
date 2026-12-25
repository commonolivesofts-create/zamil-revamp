// Alerts & Exceptions (CI3 /alerts-exceptions): summary figures and the exception queue for a date
// range. Opens (and resets) on the 1st of this month to today, 15 rows a page, as in CI3. The
// summary comes with every list response (POST /attendance/alerts/list); the CSV (UTF-8 BOM,
// header-only when empty) from the server's export.
import { useState } from 'react'
import { Badge } from '@/features/security-administration/components/AdminUi.jsx'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import {
  Card,
  Distribution,
  Donut,
  Hero,
  Hint,
} from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import AttExportButton from '../components/AttExportButton.jsx'
import AttPage from '../components/AttPage.jsx'
import { ATT_BREADCRUMB, display, monthToDate } from '../attFormat.js'
import { ATT_REPORTS } from '../attendanceService.js'
import { attReportSource } from '../attReportSource.js'

const PAGE_SIZE = 15
const ALERT_TYPES = Object.freeze([
  { value: 'missing_punch', label: 'Missing Punch', summary: 'missingPunch', tone: 'bad' },
  { value: 'same_punch', label: 'Same Punch', summary: 'samePunch', tone: 'amber' },
  { value: 'missing_shift', label: 'Missing Shift', summary: 'missingShift', tone: 'primary' },
  {
    value: 'missing_occasion',
    label: 'Missing Occasion',
    summary: 'missingOccasion',
    tone: 'idle',
  },
  { value: 'high_overtime', label: 'High Overtime', summary: 'highOvertime', tone: 'mint' },
  {
    value: 'missing_timetable',
    label: 'Missing Timetable',
    summary: 'missingTimetable',
    tone: 'progress',
  },
])
const ALERT_SEVERITIES = Object.freeze([
  { value: 'high', label: 'High', tone: 'bad' },
  { value: 'medium', label: 'Medium', tone: 'amber' },
  { value: 'low', label: 'Low', tone: 'mint' },
])
const SEVERITY_TONE = Object.freeze({ HIGH: 'bad', MEDIUM: 'warn' })
const FIELDS = [
  { key: 'fromDate', label: 'From Date', type: 'date' },
  { key: 'toDate', label: 'To Date', type: 'date' },
  { key: 'type', label: 'Exception Type', type: 'select', options: ALERT_TYPES },
  { key: 'severity', label: 'Severity', type: 'select', options: ALERT_SEVERITIES },
]
const FILTER_KEYS = FIELDS.map((f) => f.key)
const NO_SORT = Object.freeze({ key: '', order: 'asc' })

const COLUMNS = [
  {
    key: 'exception',
    label: 'Exception',
    width: 150,
    render: (r) => <b>{display(r.exceptionLabel)}</b>,
  },
  {
    key: 'severity',
    label: 'Severity',
    width: 104,
    render: (r) => (
      <Badge tone={SEVERITY_TONE[String(r.severity ?? '').toUpperCase()] ?? 'good'}>
        {r.severity || '-'}
      </Badge>
    ),
  },
  {
    key: 'employee',
    label: 'Employee',
    render: (r) => (
      <>
        <b>{r.empName ?? 'Employee'}</b>
        <small>Emp # {r.empNo ?? '-'}</small>
      </>
    ),
  },
  { key: 'date', label: 'Date', width: 104, render: (r) => display(r.attDateDisplay) },
  { key: 'details', label: 'Details', render: (r) => display(r.details) },
]

function createSource() {
  const source = attReportSource(ATT_REPORTS.alerts, { filterKeys: FILTER_KEYS, search: false })
  // The summary of one filter set: a one-row list call, shared by the overview cards.
  const summaries = new Map()
  const summary = (query) => {
    const key = JSON.stringify(source.filtersOf(query))
    if (!summaries.has(key)) {
      const loading = source.list({ ...query, page: 1, limit: 1 }).then(
        (page) => ({ summary: page.summary ?? {}, generatedAt: page.generatedAt ?? '' }),
        (error) => {
          summaries.delete(key)
          throw error
        },
      )
      summaries.set(key, loading)
    }
    return summaries.get(key)
  }
  return { ...source, summary, reset: () => summaries.clear() }
}

function cards(source) {
  return [
    {
      key: 'total',
      // The server counts the dates only (CI3 get_summary): a severity or type filter keeps these.
      load: ({ query }) => source.summary(query),
      render: (data, { pick }) => (
        <Card
          index={0}
          icon="triangle-alert"
          label="Total Exceptions"
          theme="mint"
          aside={<Hint>{data?.generatedAt && `Generated ${data.generatedAt}`}</Hint>}
        >
          <Hero value={data ? (data.summary.total ?? 0) : undefined} unit="issues" />
          <Distribution
            total={data?.summary.total}
            all={pick({ severity: '' }).onPick}
            items={ALERT_SEVERITIES.map((s) => ({
              key: s.value,
              label: s.label,
              tone: s.tone,
              count: data ? (data.summary[s.value] ?? 0) : undefined,
              ...pick({ severity: s.value }),
            }))}
          />
        </Card>
      ),
    },
    {
      key: 'types',
      load: ({ omit }) => source.summary(omit(['type'])),
      render: (data, { pick }) => (
        <Card index={1} icon="list-filter" label="By exception type" theme="amber" wide>
          <Donut
            total={data ? (data.summary.total ?? 0) : undefined}
            all={pick({ type: '' }).onPick}
            unit="issues"
            unitBelow
            items={ALERT_TYPES.map((t) => ({
              key: t.value,
              label: t.label,
              tone: t.tone,
              count: data ? (data.summary[t.summary] ?? 0) : undefined,
              ...pick({ type: t.value }),
            }))}
          />
        </Card>
      ),
    },
  ]
}

export default function AttAlertsPage() {
  const [source] = useState(createSource)
  const [overview] = useState(() => cards(source))
  const [initial] = useState(() => {
    const range = monthToDate(new Date())
    return { fromDate: range.from, toDate: range.to, type: '', severity: '' }
  })
  return (
    <AttPage title="Alerts & Exceptions" bare>
      <InsightReport
        variant="att-alerts"
        title="Alerts & Exceptions"
        subtitle="Review attendance setup and processing problems requiring HR, payroll or attendance-team action."
        heading="Exception Queue"
        breadcrumb={ATT_BREADCRUMB}
        resourceKey="attendance-alerts"
        list={source.list}
        onRefresh={source.reset}
        pageSize={PAGE_SIZE}
        empty="No exceptions found. Change the selected dates or filters."
        initial={initial}
        fields={FIELDS}
        columns={COLUMNS}
        cards={overview}
        defaultSort={NO_SORT}
        exportable={false}
        tools={
          <AttExportButton
            source={source}
            permission="ATTENDANCE.ALERTS:EXPORT"
            filePrefix="attendance_exceptions"
          />
        }
        numberOf={(r) => display(r.exceptionLabel)}
        rowKey={(r) => `${r.exceptionType}-${r.empNo ?? ''}-${r.attDate ?? ''}`}
        summary={(r) => ({
          heading: display(r.exceptionLabel),
          eyebrow: display(r.severity),
          meta: `${r.empName ?? 'Employee'} · Emp # ${r.empNo ?? '-'}`,
          facts: [
            ['Employee', display(r.empName)],
            ['Emp #', display(r.empNo)],
            ['Department', display(r.department)],
            ['Shift', display(r.shift)],
            ['Date', display(r.attDateDisplay)],
            ['Punch in', display(r.punchIn)],
            ['Punch out', display(r.punchOut)],
            ['Overtime', display(r.overtime)],
            ['Absence', display(r.absence)],
            ['Details', display(r.details)],
          ],
        })}
      />
    </AttPage>
  )
}
