import { useState } from 'react'
import { inRange, localList } from '@/features/hr/employee-services/shared/localList.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import {
  Card,
  Columns,
  Donut,
  Foot,
  Hero,
  Hint,
} from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import { monthRanges } from '@/features/hr/recruitment/shared/insightDates.js'
import EhPage from '../components/EhPage.jsx'
import { QuestionPill, StageTrack, StatusPill } from '../components/EhBits.jsx'
import ReportRecord from '../components/ReportRecord.jsx'
import {
  EH_BREADCRUMB,
  REPORT_STATUS_LABEL,
  fmtDate,
  fmtMoney,
  fmtRelative,
  namesText,
  plural,
  reportTitle,
} from '../ehFormat.js'
import { REPORT_GROUPS, STAGES, groupOf, parseSar, stageOf } from '../ehRules.js'
import { EH_PATHS } from '../expenseHubPaths.js'
import { claimsService } from '../services/claimsService.js'

const TITLE = 'My expense reports'
const MONTHS = 6
const INITIAL = Object.freeze({ group: '', status: '', search: '', dateFrom: '', dateTo: '' })
const FIELDS = [
  { key: 'search', label: 'Search', type: 'search', placeholder: 'Report number or purpose' },
  {
    key: 'status',
    label: 'Status',
    type: 'select',
    options: Object.entries(REPORT_STATUS_LABEL).map(([value, label]) => ({ value, label })),
  },
  { key: 'dateFrom', label: 'Report date from', type: 'date' },
  { key: 'dateTo', label: 'Report date to', type: 'date' },
]
const stageText = (row) =>
  row.waitingOn
    ? [row.waitingOn.levelName, namesText(row.waitingOn.approvers)].filter(Boolean).join(' · ')
    : `${stageOf(row.status).done} of ${STAGES.length} steps complete`

const COLUMNS = [
  {
    key: 'reportNumber',
    label: 'Report',
    sort: 'reportNumber',
    width: 150,
    render: reportTitle,
    sub: (row) => plural(row.lineCount, 'expense'),
    subLabel: 'Expenses',
  },
  { key: 'position', label: 'Business purpose', sort: 'purpose', render: (row) => row.purpose },
  {
    key: 'reportDate',
    label: 'Report date',
    sort: 'reportDate',
    width: 120,
    render: (row) => fmtDate(row.reportDate),
  },
  {
    key: 'pendingAt',
    label: 'Progress',
    text: stageText,
    render: (row) => (
      <>
        <StageTrack status={row.status} compact />
        <small>
          {row.waitingOn
            ? `${namesText(row.waitingOn.approvers) || row.waitingOn.levelName}, ${fmtRelative(row.waitingOn.since)}`
            : row.status === 'DRAFT'
              ? 'Not submitted'
              : ''}
        </small>
      </>
    ),
  },
  {
    key: 'total',
    label: 'Total',
    sort: 'total',
    width: 140,
    align: 'end',
    render: (row) => fmtMoney(row.totalSar),
  },
  {
    key: 'state',
    label: 'Status',
    sort: 'status',
    width: 170,
    text: (row) => REPORT_STATUS_LABEL[row.status] ?? row.status,
    render: (row) => (
      <>
        <StatusPill status={row.status} /> <QuestionPill report={row} />
      </>
    ),
  },
]

const createSource = () =>
  localList(() => claimsService.reports().then((items) => ({ items })), {
    match: (row, query) =>
      (!query.group || groupOf(row.status) === query.group) &&
      (!query.status || row.status === query.status) &&
      inRange(row.reportDate, query.dateFrom, query.dateTo),
    searchText: (row) => `${row.reportNumber ?? ''} ${row.purpose}`,
    valueFor: (row, key) =>
      key === 'total' ? parseSar(row.totalSar) : key === 'reportNumber' ? row.reportId : row[key],
  })

const CARDS = [
  {
    key: 'total',
    load: async ({ omit, count }) => {
      const base = omit(['group', 'status'])
      const [all, waiting] = await Promise.all([
        count(base),
        count({ ...base, group: 'inApproval' }),
      ])
      return { all, waiting }
    },
    render: (data) => (
      <Card index={0} icon="files" label="My reports" theme="mint">
        <Hero value={data?.all} unit={data?.all === 1 ? 'expense report' : 'expense reports'} />
        <Foot>{data && `${data.waiting} in approval now`}</Foot>
      </Card>
    ),
  },
  {
    key: 'group',
    load: async ({ omit, count }) => {
      const base = omit(['group', 'status'])
      const [all, ...parts] = await Promise.all([
        count(base),
        ...REPORT_GROUPS.map((group) => count({ ...base, group: group.key })),
      ])
      return { all, parts }
    },
    render: (data, { pick }) => (
      <Card index={1} icon="list-checks" label="Status" theme="primary">
        <Donut
          total={data?.all}
          all={pick({ group: '' }).onPick}
          unit="reports"
          unitBelow
          items={REPORT_GROUPS.map((group, index) => ({
            key: group.key,
            label: group.label,
            tone: group.tone,
            count: data?.parts[index],
            ...pick({ group: group.key }),
          }))}
        />
      </Card>
    ),
  },
  {
    key: 'months',
    load: async ({ query, today, countIn }) => {
      const months = monthRanges(today, MONTHS)
      const counts = await Promise.all(months.map((month) => countIn(query, month)))
      return months.map((month, index) => ({ ...month, count: counts[index] }))
    },
    render: (data) => (
      <Card
        index={2}
        icon="calendar-check"
        label="Reports by month"
        theme="amber"
        aside={<Hint>{data && `${data.at(-1).count} this month`}</Hint>}
      >
        <Columns items={data} count={MONTHS} />
      </Card>
    ),
  },
]

const CREATE = Object.freeze({ permission: null, path: EH_PATHS.expenses, label: 'New report' })

export default function EhReportsPage() {
  const [source] = useState(createSource)
  return (
    <EhPage title={TITLE} bare>
      <InsightReport
        variant="eh-reports"
        title={TITLE}
        subtitle="Group expenses into a report, submit it for approval and follow every step."
        heading="Expense reports"
        breadcrumb={EH_BREADCRUMB}
        resourceKey="expense-reports"
        list={source.list}
        onRefresh={source.reset}
        create={CREATE}
        openLabel="Open report"
        empty="No expense reports match these filters. Choose expenses on My expenses and create a report."
        initial={INITIAL}
        fields={FIELDS}
        columns={COLUMNS}
        cards={CARDS}
        defaultSort={{ key: 'reportNumber', order: 'desc' }}
        numberOf={reportTitle}
        rowKey={(row) => row.reportId}
        renderDetail={(row, { onChanged, onClose }) => (
          <ReportRecord
            key={row.reportId}
            reportId={row.reportId}
            layout="drawer"
            onChanged={() => onChanged({})}
            onGone={() => {
              onChanged({})
              onClose()
            }}
          />
        )}
      />
    </EhPage>
  )
}
