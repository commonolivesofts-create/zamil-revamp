import '@/styles/material-disposal.css'
import '@/styles/overtime-requisition.css'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { useNavigate } from 'react-router'
import usePermissions from '@/features/access/usePermissions.js'
import { apiClient } from '@/services/api/apiClient.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import {
  Card,
  Foot,
  Funnel,
  Hero,
  Hint,
  Ring,
} from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import { monthRanges } from '@/features/hr/recruitment/shared/insightDates.js'
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { Pill } from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import { OvertimeDetail } from './OvertimeDetail.jsx'
import {
  DIVISIONS,
  DIVISION_LABEL,
  OVERTIME,
  STATUSES,
  statusLabel,
} from './overtimeRequisition.js'

const { base } = OVERTIME
const FIELDS = [
  { key: 'q', type: 'search', label: 'Search', placeholder: 'Reference, from or to' },
  {
    key: 'division',
    label: 'Division',
    type: 'select',
    options: DIVISIONS.map((value) => ({ value, label: DIVISION_LABEL[value] })),
  },
  {
    key: 'status',
    label: 'Status',
    type: 'select',
    options: STATUSES.map((value) => ({ value, label: statusLabel(value) })),
  },
  { key: 'dateFrom', label: 'Created from', type: 'date' },
  { key: 'dateTo', label: 'Created to', type: 'date' },
]
const initial = Object.fromEntries(FIELDS.map(({ key }) => [key, '']))
const date = (value) => (value ? enDate(value) || value : '—')
const statusPill = (row) => (
  <Pill tone={row.status === 'Draft' ? 'warn' : row.status === 'Rejected' ? 'bad' : 'ok'}>
    {statusLabel(row.status)}
  </Pill>
)

const column = (key, label, format = (value) => value ?? '—') => ({
  key,
  label,
  render: (row) => format(row[key]),
})
// CI3 report columns (Header ID, Requested From, Requested To, Created By, Created On, Status,
// Division), then the employee count and workflow progress.
const columns = [
  column('reference', 'Reference'),
  column('from', 'Requested from'),
  column('to', 'Requested to'),
  column('createdBy', 'Created by'),
  column('created', 'Created on', date),
  { key: 'status', label: 'Status', render: statusPill },
  column('division', 'Division', (value) => DIVISION_LABEL[value] ?? value ?? '—'),
  column('employees', 'Employees'),
  column('pending', 'Pending at'),
  column('lastAction', 'Last action'),
]

async function list({ page, limit, ...filters }, { signal }) {
  const params = { page, limit }
  for (const { key } of FIELDS) if (filters[key]) params[key] = filters[key]
  const { data, pagination } = await apiClient.get(base, { params, signal })
  return { items: data, pagination }
}

const PIPELINE = [
  ['Draft', 'draft', 'Draft'],
  ['Inprocess', 'progress', 'In process'],
  ['Accepted', 'ok', 'Approved'],
]
const CARDS = [
  {
    key: 'pipeline',
    load: async ({ omit, count }) => {
      const rest = omit(['status'])
      const [rejected, ...parts] = await Promise.all([
        count({ ...rest, status: 'Rejected' }),
        ...PIPELINE.map(([status]) => count({ ...rest, status })),
      ])
      return { rejected, parts }
    },
    render: (data, { pick }) => (
      <Card
        index={0}
        icon="workflow"
        label="Approval pipeline"
        theme="mint"
        aside={<Hint>{data && `${data.rejected} rejected`}</Hint>}
      >
        <Funnel
          items={PIPELINE.map(([status, tone, label], index) => ({
            key: status,
            label,
            tone,
            count: data?.parts[index],
            ...pick({ status }),
          }))}
        />
      </Card>
    ),
  },
  {
    key: 'division',
    load: async ({ omit, count }) => {
      const rest = omit(['division'])
      const [aap, pkg] = await Promise.all([
        count({ ...rest, division: 'AAP' }),
        count({ ...rest, division: 'PKG' }),
      ])
      return { aap, pkg }
    },
    render: (data) => (
      <Card index={1} icon="factory" label="By division" theme="primary">
        <Ring value={data?.aap} of={data && data.aap + data.pkg} restTone="amber" />
        <Foot>
          {data && `${data.aap} ${DIVISION_LABEL.AAP} · ${data.pkg} ${DIVISION_LABEL.PKG}`}
        </Foot>
      </Card>
    ),
  },
  {
    key: 'total',
    load: async ({ query, today, count, countIn }) => {
      const [all, month] = await Promise.all([
        count(query),
        countIn(query, monthRanges(today, 1)[0]),
      ])
      return { all, month }
    },
    render: (data) => (
      <Card index={2} icon="users" label="Requisitions" theme="amber">
        <Hero value={data?.all} unit="overtime requisitions" />
        <Foot>{data ? `${data.month} created this month` : ''}</Foot>
      </Card>
    ),
  },
]
const NO_CARDS = []
const CREATE = Object.freeze({
  permission: `${OVERTIME.resource}:CREATE`,
  path: base,
  label: 'New requisition',
})

// My overtime requisitions (CI3 report_otr); a slip opens by its reference.
export default function OvertimeReportPage() {
  const navigate = useNavigate()
  const permissions = usePermissions()
  const canEdit = permissions.can(`${OVERTIME.resource}:UPDATE`)
  const canCreate = permissions.can(`${OVERTIME.resource}:CREATE`)
  const open = (id) => navigate(`${base}/${encodeURIComponent(id)}`)
  // Whether the user has any slip at all (unfiltered): a first-time user gets a
  // getting-started state instead of a row of zero-value stats.
  const any = useResource('overtime-requisition-any', (signal) =>
    list({ page: 1, limit: 1 }, { signal }).then((result) => result.pagination.total),
  )
  const none = any.status === 'success' && any.data === 0
  const empty = none ? (
    <span className="zrv-md-empty">
      <span className="zrv-md-empty__icon" aria-hidden="true">
        <OrvexaIcon name={OVERTIME.icon} size={22} />
      </span>
      <b className="zrv-md-empty__title">No overtime requisitions yet</b>
      <span className="zrv-md-empty__text">
        Requisitions you create appear here with their approval progress.
      </span>
      {canCreate && (
        <button type="button" className="btn-primary" onClick={() => navigate(base)}>
          <OrvexaIcon name="plus" size={16} /> New requisition
        </button>
      )}
    </span>
  ) : (
    <span className="zrv-md-empty">
      <span className="zrv-md-empty__icon" aria-hidden="true">
        <OrvexaIcon name="search-x" size={22} />
      </span>
      <b className="zrv-md-empty__title">No requisitions match these filters</b>
      <span className="zrv-md-empty__text">
        Change or clear the filters to see more requisitions.
      </span>
    </span>
  )
  return (
    <InsightReport
      variant="overtime-requisition-report"
      title={OVERTIME.title}
      heading="My overtime requisitions"
      breadcrumb={['Production & Planning', OVERTIME.short]}
      resourceKey="overtime-requisition-report"
      list={list}
      create={CREATE}
      openLabel="Open requisition"
      empty={empty}
      initial={initial}
      fields={FIELDS}
      columns={columns}
      cards={none ? NO_CARDS : CARDS}
      exportable={false}
      defaultSort={{ key: '', order: '' }}
      numberOf={(row) => row.reference || row.id}
      rowKey={(row) => row.id}
      pathOf={(row) => `${base}/${encodeURIComponent(row.id)}`}
      summary={(row) => ({
        heading: row.reference || `Requisition ${row.id}`,
        eyebrow: OVERTIME.short,
        avatar: 'OT',
        meta: `${DIVISION_LABEL[row.division] ?? row.division ?? '—'} · ${row.employees ?? 0} employee${row.employees === 1 ? '' : 's'}`,
        pill: statusPill(row),
        facts: [
          ['From', row.from || '—'],
          ['To', row.to || '—'],
          ['Created on', date(row.created)],
          ['Pending at', row.pending || '—'],
          ['Last action', row.lastAction || '—'],
        ],
      })}
      validate={({ dateFrom, dateTo }) =>
        dateFrom && dateTo && dateFrom > dateTo
          ? { dateTo: 'Choose an end date on or after the start date.' }
          : {}
      }
      resizableDrawer
      renderDetail={(row) => (
        <OvertimeDetail id={row.id} onEdit={canEdit ? (record) => open(record.id) : null} />
      )}
    />
  )
}
