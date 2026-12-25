import '@/styles/material-disposal.css'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Pill } from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { apiClient } from '@/services/api/apiClient.js'
import { toast } from '@/components/feedback/toastStore.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import {
  Card,
  Foot,
  Funnel,
  Hint,
  Rank,
  Ring,
} from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { useResource } from '@/features/security-administration/useAdminData.js'
import {
  DetailList,
  ResourceState,
  Panel,
} from '@/features/security-administration/components/AdminUi.jsx'
import { downloadMaterialDisposalAttachment } from './materialDisposalService.js'
import { DIVISION_LABEL } from './disposalDraft.js'

const base = '/production-planning/material-disposal'
const types = ['sell', 'dispose', 'quality dispose', 'qa-hold', 'qa-return']
const statuses = ['Draft', 'Inprocess', 'Accepted', 'Approved', 'Rejected']
const select = (key, label, values) => ({
  key,
  label,
  type: 'select',
  options: values.map((value) => ({ value, label: value })),
})
const fields = [
  { key: 'q', type: 'search', label: 'Search', placeholder: 'Reference or requester' },
  select('type', 'Disposal type', types),
  {
    key: 'division',
    label: 'Division',
    type: 'select',
    options: ['AAP', 'PKG'].map((value) => ({ value, label: DIVISION_LABEL[value] })),
  },
  select('status', 'Status', statuses),
  { key: 'dateFrom', label: 'Created from', type: 'date' },
  { key: 'dateTo', label: 'Created to', type: 'date' },
]
const initial = Object.fromEntries(fields.map(({ key }) => [key, '']))
const date = (value) => (value ? enDate(value) : '—')
const column = (key, label, format = (value) => value ?? '—') => ({
  key,
  label,
  render: (row) => format(row[key]),
})
const TYPE_LABEL = {
  sell: 'Sell',
  dispose: 'Dispose',
  'quality dispose': 'Quality dispose',
  'qa-hold': 'QA hold',
  'qa-return': 'QA return',
}
const STATUS_LABEL = { Accepted: 'Approved', Inprocess: 'In process' }
const statusPill = (row) => (
  <Pill tone={row.status === 'Draft' ? 'warn' : row.status === 'Rejected' ? 'bad' : 'ok'}>
    {STATUS_LABEL[row.status] ?? row.status}
  </Pill>
)
const columns = [
  column('reference', 'Reference'),
  column('type', 'Type', (value) => TYPE_LABEL[value] ?? value ?? '—'),
  column('created', 'Created', date),
  column('requester', 'Requester'),
  column('division', 'Division', (value) => DIVISION_LABEL[value] ?? value ?? '—'),
  { key: 'status', label: 'Status', render: statusPill },
  column('pending', 'Pending at'),
  column('started', 'Start date', date),
  column('finished', 'End date', date),
  column('lastAction', 'Last action'),
]

async function list({ page, limit, ...filters }, { signal }) {
  const params = { page, limit }
  for (const { key } of fields) if (filters[key]) params[key] = filters[key]
  const { data, pagination } = await apiClient.get(base, { params, signal })
  return { items: data, pagination }
}

const PIPELINE = [
  ['Draft', 'draft', 'Draft'],
  ['Inprocess', 'progress', 'In process'],
  ['Accepted', 'ok', 'Approved'],
]
const cards = [
  {
    key: 'pipeline',
    load: async ({ omit, count }) => {
      const rest = omit(['status'])
      const [rejected, approved, ...parts] = await Promise.all([
        count({ ...rest, status: 'Rejected' }),
        count({ ...rest, status: 'Approved' }),
        ...PIPELINE.map(([status]) => count({ ...rest, status })),
      ])
      parts[2] += approved // legacy rows store Approved as well as Accepted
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
      const [aap, all] = await Promise.all([count({ ...rest, division: 'AAP' }), count(rest)])
      return { aap, all }
    },
    render: (data) => (
      <Card index={1} icon="factory" label="By division" theme="primary">
        <Ring value={data?.aap} of={data?.all} restTone="amber" />
        <Foot>
          {data &&
            `${data.aap} ${DIVISION_LABEL.AAP} · ${data.all - data.aap} ${DIVISION_LABEL.PKG}`}
        </Foot>
      </Card>
    ),
  },
  {
    key: 'types',
    load: async ({ omit, count }) => {
      const rest = omit(['type'])
      const counts = await Promise.all(types.map((type) => count({ ...rest, type })))
      return types.map((type, index) => ({ type, count: counts[index] }))
    },
    render: (data, { pick }) => (
      <Card index={2} icon="package" label="By disposal type" theme="amber">
        <Rank
          items={(data ?? types.map((type) => ({ type }))).map((item) => ({
            key: item.type,
            label: TYPE_LABEL[item.type],
            count: item.count,
            ...(data && pick({ type: item.type })),
          }))}
        />
      </Card>
    ),
  },
]

export function RequestDetail({ id, onEdit }) {
  const [downloading, setDownloading] = useState(null)
  const resource = useResource(
    id,
    async (signal) => (await apiClient.get(`${base}/${id}`, { signal })).data,
  )
  return (
    <ResourceState resource={resource} label="Material disposal request">
      {(record) => (
        <>
          <Panel
            title="Request details"
            actions={
              record.status === 'Draft' &&
              !record.history.length &&
              onEdit && (
                <button className="btn-secondary" type="button" onClick={() => onEdit(record)}>
                  Edit draft
                </button>
              )
            }
          >
            <DetailList
              items={[
                ['Reference', record.reference],
                ['Created', date(record.created)],
                ['Requester', record.requester],
                ['Division', DIVISION_LABEL[record.division] ?? record.division],
                ['Type', record.type],
                ['Status', record.status],
                ['Direct manager', record.manager],
              ]}
            />
          </Panel>
          <Panel title="Materials">
            {!record.lines.length && <p>No material lines recorded.</p>}
            {record.lines.map((item) => (
              <section key={item.line}>
                <h4>
                  {item.line}. {item.code} · {item.description}
                </h4>
                <DetailList
                  items={[
                    ['Subinventory', item.subinventory],
                    ['Quantity', item.quantity],
                    ['Unit', item.unit],
                    ['Unit cost', '***'],
                    ['Total cost', '***'],
                    ['Remarks', item.remarks],
                  ]}
                />
              </section>
            ))}
          </Panel>
          <Panel title="Requester attachments">
            {!record.attachments?.length ? (
              <p>No requester attachments.</p>
            ) : (
              record.attachments.map((file) => (
                <p key={file.id}>
                  <button
                    className="btn-secondary"
                    type="button"
                    disabled={downloading === file.id}
                    onClick={async () => {
                      setDownloading(file.id)
                      try {
                        await downloadMaterialDisposalAttachment(id, file.id, file.fileName)
                      } catch (error) {
                        toast.error(error.message || 'The attachment could not be downloaded.')
                      } finally {
                        setDownloading(null)
                      }
                    }}
                  >
                    {downloading === file.id ? 'Downloading…' : `Download ${file.fileName}`}
                  </button>
                </p>
              ))
            )}
          </Panel>
          <Panel title="Finance" description="Financial values are hidden for requesters.">
            <DetailList
              items={[
                ['Book value', '***'],
                ['Value', '***'],
                ['Gain or loss', '***'],
                ['Group approval required', record.groupApproval],
              ]}
            />
          </Panel>
          <Panel title="Approval history">
            {!record.history.length && <p>No workflow actions recorded.</p>}
            {record.history.map((step, index) => (
              <DetailList
                key={index}
                items={[
                  ['Recipient', step.recipient],
                  ['Status', step.status],
                  ['Action', step.action],
                  ['Started', step.started],
                  ['Finished', step.finished],
                ]}
              />
            ))}
          </Panel>
        </>
      )}
    </ResourceState>
  )
}

const NO_CARDS = []
const CREATE = Object.freeze({
  permission: 'PRODUCTION_PLANNING.MATERIAL_DISPOSAL:CREATE',
  path: base,
  label: 'New request',
})

// My material disposal requests; a request opens by its reference.
export default function MaterialDisposalReportPage() {
  const navigate = useNavigate()
  const permissions = usePermissions()
  const canEdit = permissions.can('PRODUCTION_PLANNING.MATERIAL_DISPOSAL:UPDATE')
  const canCreate = permissions.can('PRODUCTION_PLANNING.MATERIAL_DISPOSAL:CREATE')
  const open = (id) => navigate(`${base}/${encodeURIComponent(id)}`)
  // Whether the user has any request at all (unfiltered): a first-time user gets a
  // getting-started state instead of a row of zero-value stats.
  const any = useResource('material-disposal-any', (signal) =>
    list({ page: 1, limit: 1 }, { signal }).then((result) => result.pagination.total),
  )
  const none = any.status === 'success' && any.data === 0
  const empty = none ? (
    <span className="zrv-md-empty">
      <span className="zrv-md-empty__icon" aria-hidden="true">
        <OrvexaIcon name="package" size={22} />
      </span>
      <b className="zrv-md-empty__title">No disposal requests yet</b>
      <span className="zrv-md-empty__text">
        Requests you create appear here with their approval progress.
      </span>
      {canCreate && (
        <button type="button" className="btn-primary" onClick={() => navigate(base)}>
          <OrvexaIcon name="plus" size={16} /> New request
        </button>
      )}
    </span>
  ) : (
    <span className="zrv-md-empty">
      <span className="zrv-md-empty__icon" aria-hidden="true">
        <OrvexaIcon name="search-x" size={22} />
      </span>
      <b className="zrv-md-empty__title">No requests match these filters</b>
      <span className="zrv-md-empty__text">Change or clear the filters to see more requests.</span>
    </span>
  )
  return (
    <InsightReport
      variant="material-disposal-report"
      title="Material Disposal Form"
      heading="My disposal requests"
      breadcrumb={['Production & Planning', 'Material Disposal']}
      resourceKey="material-disposal-report"
      list={list}
      create={CREATE}
      openLabel="Open request"
      empty={empty}
      initial={initial}
      fields={fields}
      columns={columns}
      cards={none ? NO_CARDS : cards}
      exportable={false}
      defaultSort={{ key: '', order: '' }}
      numberOf={(row) => row.reference || row.id}
      rowKey={(row) => row.id}
      pathOf={(row) => `${base}/${encodeURIComponent(row.id)}`}
      summary={(row) => ({
        heading: row.reference || `Request ${row.id}`,
        eyebrow: 'Material disposal',
        avatar: 'MD',
        meta: `${TYPE_LABEL[row.type] ?? row.type} · ${DIVISION_LABEL[row.division] ?? row.division}`,
        pill: statusPill(row),
        facts: [
          ['Requester', row.requester],
          ['Created', date(row.created)],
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
        <RequestDetail id={row.id} onEdit={canEdit ? (record) => open(record.id) : null} />
      )}
    />
  )
}
