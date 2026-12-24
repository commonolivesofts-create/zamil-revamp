// Leave Requests (CI3 /leave-requests): leave records starting in the selected period, with the
// approved / pending / denied / total counts of the period. Opens (and resets) on the period of the
// latest processed date (GET /attendance/leave-requests/defaults). 10 rows a page; no export (CI3
// had none). Read only: decisions are made in the Manager View.
import { useState } from 'react'
import { Badge } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import { Card, Foot, Hero } from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import AttPage from '../components/AttPage.jsx'
import { ATT_BREADCRUMB, display } from '../attFormat.js'
import { ATT_REPORTS, attendanceService } from '../attendanceService.js'
import { attReportSource } from '../attReportSource.js'

const PAGE_SIZE = 10
const FIELDS = [
  { key: 'fromDate', label: 'From Date', type: 'date' },
  { key: 'toDate', label: 'To Date', type: 'date' },
]
const FILTER_KEYS = FIELDS.map((f) => f.key)
const NO_SORT = Object.freeze({ key: '', order: 'asc' })
const STATUS_TONES = Object.freeze({
  APPROVED: 'good',
  AWAITING: 'warn',
  PENDING: 'warn',
  DENIED: 'bad',
  UNPLANNED: 'bad',
})
const statusTone = (status) =>
  STATUS_TONES[
    String(status ?? '')
      .trim()
      .toUpperCase()
  ] ?? 'neutral'

const COLUMNS = [
  { key: 'empName', label: 'Employee', render: (r) => <b>{display(r.empName)}</b> },
  { key: 'leaveType', label: 'Type', render: (r) => display(r.leaveType) },
  { key: 'leaveStartDate', label: 'From', render: (r) => display(r.leaveStartDate) },
  { key: 'leaveEndDate', label: 'To', render: (r) => display(r.leaveEndDate) },
  { key: 'totalDays', label: 'Days', render: (r) => r.totalDays ?? '0' },
  {
    key: 'approvalStatus',
    label: 'Status',
    render: (r) => <Badge tone={statusTone(r.approvalStatus)}>{display(r.approvalStatus)}</Badge>,
  },
]

/** CI3 checks before Apply: both dates, and From not after To. */
const validate = (draft) => {
  if (!draft.fromDate || !draft.toDate) return { fromDate: 'Please select From Date and To Date.' }
  if (draft.fromDate > draft.toDate)
    return { fromDate: 'From Date cannot be greater than To Date.' }
  return {}
}

function createSource() {
  const source = attReportSource(ATT_REPORTS.leaveRequests, {
    filterKeys: FILTER_KEYS,
    search: false,
  })
  // Every list response carries the period's counts: one one-row call per filter set feeds the cards.
  const summaries = new Map()
  const summary = (query) => {
    const key = JSON.stringify(source.filtersOf(query))
    if (!summaries.has(key)) {
      const loading = source.list({ ...query, page: 1, limit: 1 }).then(
        (page) => ({ summary: page.summary ?? {}, period: page.period ?? {} }),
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

const TILES = Object.freeze([
  { key: 'approved', label: 'Approved This Period', icon: 'circle-check', theme: 'mint' },
  { key: 'pending', label: 'Pending Manager Review', icon: 'hourglass', theme: 'amber' },
  { key: 'denied', label: 'Denied This Period', icon: 'circle-x', theme: 'primary' },
  { key: 'total', label: 'Total Requests This Period', icon: 'list', theme: 'progress' },
])

const cards = (source) =>
  TILES.map((tile, index) => ({
    key: tile.key,
    load: ({ query }) => source.summary(query),
    render: (data) => (
      <Card index={index} icon={tile.icon} label={tile.label} theme={tile.theme}>
        <Hero value={data?.summary[tile.key]} unit="requests" />
        {tile.key === 'total' && (
          <Foot>
            {data?.period.fromLabel &&
              `Selected Period: ${data.period.fromLabel} – ${data.period.toLabel}`}
          </Foot>
        )}
      </Card>
    ),
  }))

export default function AttLeaveRequestsPage() {
  const defaults = useResource('attendance:leave-requests:defaults', (signal) =>
    attendanceService.leaveRequestDefaults(signal),
  )
  if (defaults.status === 'error') {
    return (
      <AttPage title="Leave Requests">
        <div className="zrv-admin-state zrv-admin-state--error" role="alert">
          <p>The leave requests could not be loaded.</p>
          <button type="button" className="btn-secondary" onClick={defaults.reload}>
            Retry
          </button>
        </div>
      </AttPage>
    )
  }
  if (!defaults.data) {
    return (
      <AttPage title="Leave Requests">
        <p className="zrv-admin-state" role="status">
          Loading leave requests…
        </p>
      </AttPage>
    )
  }
  return <LeaveReport period={defaults.data} />
}

function LeaveReport({ period }) {
  const [source] = useState(createSource)
  const [overview] = useState(() => cards(source))
  const [initial] = useState(() => ({
    fromDate: period.fromDate ?? '',
    toDate: period.toDate ?? '',
  }))
  return (
    <AttPage title="Leave Requests" bare>
      <InsightReport
        variant="att-leave"
        title="Leave Requests"
        subtitle="Review employee leave requests, monitor approval status, and track pending, approved, and denied requests for the selected period."
        heading="Leave Requests"
        breadcrumb={ATT_BREADCRUMB}
        resourceKey="attendance-leave-requests"
        list={source.list}
        onRefresh={source.reset}
        pageSize={PAGE_SIZE}
        empty="No leave requests found for the selected dates."
        initial={initial}
        required={FILTER_KEYS}
        fields={FIELDS}
        columns={COLUMNS}
        cards={overview}
        defaultSort={NO_SORT}
        exportable={false}
        validate={validate}
        numberOf={(r) => display(r.leaveType)}
        rowKey={(r) =>
          `${r.empName ?? ''}-${r.leaveStartDate ?? ''}-${r.leaveEndDate ?? ''}-${r.leaveType ?? ''}-${r.approvalStatus ?? ''}`
        }
        summary={(r) => ({
          heading: display(r.empName),
          eyebrow: display(r.leaveType),
          meta: `${display(r.leaveStartDate)} – ${display(r.leaveEndDate)}`,
          facts: [
            ['Employee', display(r.empName)],
            ['Leave type', display(r.leaveType)],
            ['From', display(r.leaveStartDate)],
            ['To', display(r.leaveEndDate)],
            ['Days', r.totalDays ?? '0'],
            ['Status', display(r.approvalStatus)],
          ],
        })}
      />
    </AttPage>
  )
}
