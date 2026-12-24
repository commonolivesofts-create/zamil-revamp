import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { enDate, initials } from '@/features/hr/recruitment/shared/hrFormat.js'
import { addDays, dayWindows } from '@/features/hr/recruitment/shared/insightDates.js'
import { Pill } from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import {
  Card,
  Delta,
  Hero,
  Hint,
  Rank,
  Sparkline,
  Steps,
} from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import { STATUS_TEXT, STATUS_TONE } from '@/features/hr/employee-services/shared/formRecords.js'
import '@/styles/quality-technical.css'
import { QT_BREADCRUMB, permissionOf } from './qtConfig.js'
import { waitingOptions, waitingText } from './qtAccess.js'
import { displayValue, headlineOf, reference } from './qtSpec.js'
import { QtDetails } from './QtDetails.jsx'

const WEEKS = 8
const STEP = Object.freeze({
  DRAFT: ['file-pen-line', 'draft'],
  INPROCESS: ['hourglass', 'progress'],
  APPROVED: ['circle-check', 'ok'],
  REJECTED: ['circle-x', 'bad'],
})
const statusPill = (row) => <Pill tone={STATUS_TONE[row.status]}>{STATUS_TEXT[row.status]}</Pill>
const step = (status, count, pick) => ({
  key: status,
  label: STATUS_TEXT[status],
  icon: STEP[status][0],
  tone: STEP[status][1],
  count,
  ...pick({ status }),
})

function buildReport(spec, lookups) {
  const facet = spec.fields[spec.facet]
  const unit = spec.fields[spec.unitField]
  const show = (row, name) => displayValue(spec.fields[name], row.form[name], lookups) || '—'
  const cards = [
    {
      key: 'workflow',
      load: async ({ omit, count }) => {
        const base = omit(['status'])
        const statuses = Object.keys(STEP)
        const [all, ...parts] = await Promise.all([
          count(base),
          ...statuses.map((status) => count({ ...base, status })),
        ])
        return {
          all,
          ...Object.fromEntries(statuses.map((status, index) => [status, parts[index]])),
        }
      },
      render: (data, { pick }) => (
        <Card
          index={0}
          icon="flask-conical"
          label="Workflow"
          theme="mint"
          className="zrv-ir-ov--steps-featured"
          aside={<Hint>{data && `${data.all} requests`}</Hint>}
        >
          <Steps
            items={['DRAFT', 'INPROCESS', 'APPROVED'].map((status) =>
              step(status, data?.[status], pick),
            )}
            branch={step('REJECTED', data?.REJECTED, pick)}
          />
        </Card>
      ),
    },
    {
      key: 'facet',
      load: ({ omit, count }) => {
        const base = omit([spec.facet])
        return Promise.all(
          facet.options.map((option) => count({ ...base, [spec.facet]: option.value })),
        )
      },
      render: (data, { pick }) => (
        <Card index={1} icon="layers" label={facet.label} theme="primary">
          <Rank
            items={facet.options.map((option, index) => ({
              key: option.value,
              label: option.label,
              count: data?.[index],
              ...pick({ [spec.facet]: option.value }),
            }))}
          />
        </Card>
      ),
    },
    {
      key: 'momentum',
      load: async ({ query, today, countIn }) => {
        const weeks = dayWindows(today, 7, WEEKS)
        const counts = await Promise.all(weeks.map((week) => countIn(query, week)))
        return weeks.map((week, index) => ({ ...week, count: counts[index] }))
      },
      render: (data) => (
        <Card
          index={2}
          icon="sparkles"
          label="New requests"
          theme="amber"
          aside={
            data && <Delta value={data.at(-1).count - data.at(-2).count} label="previous week" />
          }
        >
          <Hero value={data?.at(-1).count} unit="in the last 7 days" />
          <Sparkline points={data} />
        </Card>
      ),
    },
  ]
  const waits = waitingOptions(spec)
  const groups = (today) => [
    {
      key: 'unit',
      title: unit.label,
      tone: 'mint',
      items: unit.options.map((option) => ({
        key: option.value,
        label: option.label,
        patch: { [spec.unitField]: option.value },
      })),
    },
    {
      key: 'created',
      title: 'Created',
      tone: 'amber',
      items: [
        {
          key: 'month',
          label: 'Last 30 days',
          patch: { dateFrom: addDays(today, -29), dateTo: today },
        },
        {
          key: 'year',
          label: 'This year',
          patch: { dateFrom: `${today.slice(0, 4)}-01-01`, dateTo: today },
        },
      ],
    },
  ]
  const choices = spec.filters.filter((name) => spec.fields[name])
  const fields = [
    { key: 'q', label: 'Search', type: 'search', placeholder: 'Number, product or person' },
    ...choices.map((name) => ({
      key: name,
      label: spec.fields[name].label,
      type: 'select',
      options: spec.fields[name].options.map(({ value, label }) => ({ value, label })),
    })),
    { key: 'waitingOn', label: 'Waiting for', type: 'select', options: waits },
    { key: 'dateFrom', label: 'Created from', type: 'date' },
    { key: 'dateTo', label: 'Created to', type: 'date' },
  ]
  const columns = [
    { key: 'number', label: `${spec.short} no.`, render: reference },
    {
      key: 'subject',
      label: 'Request',
      render: (row) => {
        const headline = headlineOf(spec, row.form, lookups)
        return (
          <>
            <b>{headline.title || '—'}</b>
            <small>{headline.sub || '—'}</small>
          </>
        )
      },
    },
    ...spec.columns.map((name) => ({
      key: name,
      label: spec.fields[name].label,
      render: (row) => show(row, name),
    })),
    {
      key: 'created',
      label: 'Created',
      render: (row) => (row.createdAt ? enDate(row.createdAt) : '—'),
    },
    {
      key: 'waitingOn',
      label: 'Waiting for',
      render: (row) => (row.waitingOn ? waitingText(row.waitingOn) : '—'),
    },
    { key: 'status', label: 'Status', render: statusPill },
  ]
  const summary = (row) => {
    const headline = headlineOf(spec, row.form, lookups)
    return {
      heading: headline.title || spec.noun,
      eyebrow: spec.noun,
      avatar: initials(row.createdBy),
      meta: reference(row),
      pill: statusPill(row),
      facts: [
        ['Created by', row.createdBy],
        ['Created', row.createdAt ? enDate(row.createdAt) : ''],
        [unit.label, show(row, spec.unitField)],
        ...headline.facts,
        ['Waiting for', row.waitingOn ? waitingText(row.waitingOn) : ''],
      ],
    }
  }
  const initial = Object.fromEntries(
    ['status', ...fields.map((field) => field.key)].map((key) => [key, '']),
  )
  return { cards, groups, fields, columns, summary, initial }
}

export default function QtReportPage({ spec, service }) {
  const lookups = useResource(`${spec.key}-report-lookups`, (signal) =>
    service.getLookups({ signal }),
  )
  return (
    <ResourceState
      resource={lookups}
      label="report filters"
      empty="The report filters could not be loaded."
      isEmpty={() => false}
    >
      {(options) => (
        <InsightReport
          {...buildReport(spec, options)}
          variant={`${spec.key}-report`}
          title={`${spec.title} report`}
          heading={`${spec.noun}s`}
          breadcrumb={QT_BREADCRUMB}
          resourceKey={`${spec.key}-report`}
          list={service.list}
          create={{
            path: spec.path,
            label: `New ${spec.noun.toLowerCase()}`,
            permission: permissionOf(spec, 'CREATE'),
          }}
          openLabel={`Open ${spec.noun.toLowerCase()}`}
          empty="No requests match these filters."
          resizableDrawer
          renderDetail={(row) => <QtDetails spec={spec} service={service} row={row} />}
          defaultSort={{ key: '', order: '' }}
          numberOf={reference}
          rowKey={(row) => row.id}
          pathOf={(row) => `${spec.path}/${row.id}`}
        />
      )}
    </ResourceState>
  )
}
