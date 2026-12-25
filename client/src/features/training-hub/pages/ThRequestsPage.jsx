import { useMemo, useState } from 'react'
import usePermissions from '@/features/access/usePermissions.js'
import { initials } from '@/features/hr/recruitment/shared/hrFormat.js'
import { monthRanges } from '@/features/hr/recruitment/shared/insightDates.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import {
  Card,
  Columns,
  Donut,
  Foot,
  Hero,
  Hint,
  Twin,
} from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import { DetailSection } from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import { inRange, localList } from '@/features/hr/employee-services/shared/localList.js'
import ThPage from '../components/ThPage.jsx'
import { useTrainingHub } from '../TrainingHubContext.js'
import { TH_PATHS } from '../trainingHubPaths.js'
import { trainingHubService } from '../trainingHubService.js'
import {
  REQUEST_STATUS_LABEL,
  SESSION_TYPE_LABEL,
  TH_BREADCRUMB,
  fmtDate,
  fmtDateY,
  fmtRange,
  fmtSar,
  todayIso,
} from '../thFormat.js'
import { ApprovalTimeline, RequestPill, RequestSections } from './requester/RequesterBits.jsx'
import {
  REQUEST_STATES,
  currentStep,
  inState,
  isOpenRequest,
  isWf2Managed,
  requestStatusText,
  riyadhDay,
} from './requester/requesterShared.js'

const TITLE = 'My training requests'
const MONTHS = 6
const SCOPES = Object.freeze({
  mine: { label: 'My requests', icon: 'user-round', tone: 'mint' },
  team: { label: 'My team', icon: 'users', tone: 'amber' },
  all: { label: 'All requests', icon: 'building-2', tone: 'primary' },
})
const CREATE = Object.freeze({ permission: null, path: TH_PATHS.newRequest, label: 'New request' })
const INITIAL = Object.freeze({
  scope: 'mine',
  state: '',
  status: '',
  sessionType: '',
  cost: '',
  search: '',
  dateFrom: '',
  dateTo: '',
})
// Opens on the requests still under way; Reset shows them all.
const OPENING = Object.freeze({ ...INITIAL, state: 'open' })
const FIELDS = [
  {
    key: 'search',
    label: 'Search',
    type: 'search',
    placeholder: 'Request no., employee, session or skill',
  },
  {
    key: 'state',
    label: 'Stage',
    type: 'select',
    options: [
      { value: 'open', label: 'Open (not finished)' },
      ...REQUEST_STATES.map((state) => ({ value: state.key, label: state.label })),
    ],
  },
  {
    key: 'status',
    label: 'Status',
    type: 'select',
    options: Object.entries(REQUEST_STATUS_LABEL).map(([value, label]) => ({ value, label })),
  },
  {
    key: 'sessionType',
    label: 'Training type',
    type: 'select',
    options: Object.entries(SESSION_TYPE_LABEL).map(([value, label]) => ({ value, label })),
  },
  { key: 'dateFrom', label: 'Requested from', type: 'date' },
  { key: 'dateTo', label: 'Requested to', type: 'date' },
]

/** Where a request is now: the waiting step, Workflow Manager V2, or done. */
const stageText = (row) => {
  if (isWf2Managed(row)) return ['Workflow Manager V2', 'Approval in progress']
  const step = currentStep(row)
  if (step) return [step.label, step.approverName ?? 'Approval pool']
  return [isOpenRequest(row) ? 'Approval complete' : 'Closed', '']
}

const COLUMNS = [
  {
    key: 'requestNo',
    label: 'Request no.',
    sort: 'requestNo',
    render: (row) => row.requestNo,
    sub: (row) => fmtDateY(row.createdAt),
    subLabel: 'Requested on',
  },
  {
    key: 'employee',
    label: 'Employee',
    sort: 'personName',
    text: (row) => row.personName,
    render: (row) => (
      <>
        <b>{row.personName}</b>
        <small>{row.positionName || 'Position not listed'}</small>
      </>
    ),
  },
  {
    key: 'session',
    label: 'Training session',
    sort: 'title',
    text: (row) => row.session.title,
    render: (row) => (
      <>
        <b>{row.session.title}</b>
        <small>{[row.session.skillName, row.session.provider].filter(Boolean).join(' · ')}</small>
      </>
    ),
  },
  {
    key: 'startDate',
    label: 'Training date',
    sort: 'startDate',
    render: (row) => fmtRange(row.session.startDate, row.session.endDate),
  },
  { key: 'cost', label: 'Cost', sort: 'cost', render: (row) => fmtSar(row.session.costSar) },
  {
    key: 'pendingAt',
    label: 'Current stage',
    text: (row) => stageText(row).filter(Boolean).join(' · '),
    render: (row) => {
      const [stage, who] = stageText(row)
      return (
        <>
          <b>{stage}</b>
          {who && <small>{who}</small>}
        </>
      )
    },
  },
  {
    key: 'status',
    label: 'Status',
    sort: 'status',
    text: (row) => requestStatusText(row.status),
    render: (row) => <RequestPill status={row.status} />,
  },
]

const matches = (row, query) =>
  inState(row, query.state) &&
  (!query.status || row.status === query.status) &&
  (!query.sessionType || row.session.sessionType === query.sessionType) &&
  (!query.cost || (query.cost === 'paid') === Boolean(row.session.costSar)) &&
  inRange(riyadhDay(row.createdAt), query.dateFrom, query.dateTo)

const VALUE_FOR = (row, key) => {
  if (key === 'requestNo') return row.id
  if (key === 'title') return row.session.title
  if (key === 'startDate') return row.session.startDate
  if (key === 'cost') return Number(row.session.costSar) || 0
  return row[key]
}

// The requests API returns every request of a scope at once; each scope is its own local list,
// loaded on first use and shared by the table and every overview count.
function createSources() {
  const sources = new Map()
  const of = (scope) => {
    if (!sources.has(scope))
      sources.set(
        scope,
        localList(
          () => trainingHubService.requests(scope).then((items) => ({ items: items ?? [] })),
          {
            match: matches,
            searchText: (row) =>
              `${row.requestNo} ${row.personName} ${row.session.title} ${row.session.skillName ?? ''} ${row.session.provider ?? ''}`,
            valueFor: VALUE_FOR,
          },
        ),
      )
    return sources.get(scope)
  }
  return {
    list: ({ scope = 'mine', ...query } = {}, options) => of(scope).list(query, options),
    reset: () => sources.forEach((source) => source.reset()),
  }
}

// Overview: whose requests (or this scope's total), where they are, and requests per month.
function createCards(scopes) {
  const whose =
    scopes.length > 1
      ? {
          key: 'scope',
          load: ({ omit, count }) => {
            const base = omit(['scope'])
            return Promise.all(scopes.map((scope) => count({ ...base, scope })))
          },
          render: (data, { pick }) => (
            <Card index={0} icon="users-round" label="Requests for" theme="mint">
              <Twin
                items={scopes.map((scope, index) => ({
                  key: scope,
                  label: SCOPES[scope].label,
                  icon: SCOPES[scope].icon,
                  tone: SCOPES[scope].tone,
                  count: data?.[index],
                  ...pick({ scope }),
                }))}
              />
            </Card>
          ),
        }
      : {
          key: 'total',
          load: async ({ omit, count }) => {
            const base = omit(['state', 'status'])
            const [all, open] = await Promise.all([
              count(base),
              count({ ...base, state: 'approval' }),
            ])
            return { all, open }
          },
          render: (data) => (
            <Card index={0} icon="clipboard-list" label="My requests" theme="mint">
              <Hero value={data?.all} unit="training requests" />
              <Foot>{data && `${data.open} waiting for approval`}</Foot>
            </Card>
          ),
        }
  return [
    whose,
    {
      key: 'state',
      load: async ({ omit, count }) => {
        const base = omit(['state', 'status'])
        const [all, ...parts] = await Promise.all([
          count(base),
          ...REQUEST_STATES.map((state) => count({ ...base, state: state.key })),
        ])
        return { all, parts }
      },
      render: (data, { pick }) => (
        <Card
          index={1}
          icon="list-checks"
          label="Status"
          theme="primary"
          aside={<Hint>{data && `${data.all} requests`}</Hint>}
        >
          <Donut
            total={data?.all}
            all={pick({ state: '' }).onPick}
            unit="requests"
            unitBelow
            items={REQUEST_STATES.map((state, index) => ({
              key: state.key,
              label: state.label,
              tone: state.tone,
              count: data?.parts[index],
              ...pick({ state: state.key }),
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
        return months.map((month, index) => ({
          key: month.key,
          label: month.label,
          count: counts[index],
        }))
      },
      render: (data) => (
        <Card
          index={2}
          icon="calendar-check"
          label="Requested by month"
          theme="amber"
          aside={<Hint>{data && `${data.at(-1).count} this month`}</Hint>}
        >
          <Columns items={data} count={MONTHS} />
        </Card>
      ),
    },
  ]
}
const GROUPS = [
  {
    key: 'sessionType',
    title: 'Training type',
    tone: 'mint',
    items: Object.entries(SESSION_TYPE_LABEL).map(([value, label]) => ({
      key: value,
      label,
      patch: { sessionType: value },
    })),
  },
  {
    key: 'cost',
    title: 'Cost',
    tone: 'amber',
    items: [
      { key: 'free', label: 'No cost', patch: { cost: 'free' } },
      { key: 'paid', label: 'Paid', patch: { cost: 'paid' } },
    ],
  },
]

/** Days from today to the session start, as the drawer's timing line (open requests only). */
function timingOf(row) {
  if (!isOpenRequest(row) || !row.session.startDate) return null
  const today = todayIso()
  const days = Math.round(
    (Date.parse(`${row.session.startDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) /
      86_400_000,
  )
  if (days < 0) return { tone: 'calm', text: `Started ${fmtDate(row.session.startDate)}` }
  if (days === 0) return { tone: 'warn', text: 'Training starts today' }
  return {
    tone: days <= 7 ? 'warn' : 'calm',
    text: `Training starts in ${days} day${days === 1 ? '' : 's'}`,
  }
}

export default function ThRequestsPage() {
  return (
    <ThPage title={TITLE} bare>
      <RequestsReport />
    </ThPage>
  )
}

function RequestsReport() {
  const { me } = useTrainingHub()
  const { can } = usePermissions()
  const seeAll = can('TRAINING_HUB.REQUESTS:VIEW')
  const scopes = ['mine', ...(me.hasTeam ? ['team'] : []), ...(seeAll ? ['all'] : [])]
  const scopeKey = scopes.join(',')
  const [sources] = useState(createSources)
  // The overview depends only on which scopes the caller may see.
  const cards = useMemo(() => createCards(scopeKey.split(',')), [scopeKey])

  return (
    <InsightReport
      key={scopeKey}
      variant="th-requests"
      title={TITLE}
      subtitle={
        scopes.length > 1
          ? 'Training you asked for, nominations for your team, and where each one is in approval.'
          : 'Training you asked for and where each request is in approval.'
      }
      heading="Training requests"
      breadcrumb={TH_BREADCRUMB}
      resourceKey="th-requests"
      list={sources.list}
      onRefresh={sources.reset}
      create={CREATE}
      openLabel="Open request"
      empty="No training requests match these filters. Clear the filters to see finished ones, or raise a new request."
      initial={OPENING}
      resetQuery={INITIAL}
      required={['scope']}
      fields={FIELDS}
      columns={COLUMNS}
      cards={cards}
      groups={GROUPS}
      defaultSort={{ key: 'createdAt', order: 'desc' }}
      numberOf={(row) => row.requestNo}
      rowKey={(row) => row.id}
      pathOf={(row) => TH_PATHS.request(row.id)}
      resizableDrawer
      summary={(row) => ({
        heading: row.session.title,
        eyebrow: 'Training request',
        avatar: initials(row.personName),
        meta: `${row.requestNo} · ${row.personName}`,
        pill: <RequestPill status={row.status} />,
        facts: [
          ['Employee', row.personName],
          ['Position', row.positionName],
          ['Training dates', fmtRange(row.session.startDate, row.session.endDate)],
          ['Cost', fmtSar(row.session.costSar)],
          ['Requested on', fmtDateY(row.createdAt)],
          ['Raised by', row.createdByName],
        ],
        timing: timingOf(row),
      })}
      renderDetail={(row) => <RequestDrawerDetail row={row} />}
    />
  )
}

/** Drawer body: the request record and its approval route. */
function RequestDrawerDetail({ row }) {
  return (
    <>
      <DetailSection
        label="Approval route"
        icon="route"
        title="Approval route"
        description={
          row.steps?.length
            ? `${row.steps.filter((step) => step.status === 'APPROVED').length} of ${row.steps.length} steps approved`
            : 'Workflow Manager V2'
        }
        bare
      >
        <ApprovalTimeline request={row} />
      </DetailSection>
      <RequestSections request={row} first={false} />
    </>
  )
}
