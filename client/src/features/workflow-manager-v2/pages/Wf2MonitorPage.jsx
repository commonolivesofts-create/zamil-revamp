import { useState } from 'react'
import { useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  Badge,
  Pagination,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { EmptyState, FilterSelect, ListCard, NameCell, SearchBox, StatTile, Wf2Feedback, Wf2Page } from '../components/Wf2Ui.jsx'
import useWf2Action from '../useWf2Action.js'
import { REQUEST_STATUSES } from '../wf2Contract.js'
import { PAGE_SIZE, PATHS, WF2 } from '../wf2Model.js'
import { REQUEST_STATUS_LABELS, REQUEST_STATUS_TONES, csvBlob } from '../wf2RuntimeModel.js'
import { wf2Service } from '../wf2Service.js'
import '@/styles/workflow-manager-v2.css'

// /workflow-manager-v2/monitor (MONITOR:VIEW): every request with where it stands, who it waits
// for and whether it is overdue; headline numbers; CSV export (MONITOR:EXPORT).
export default function Wf2MonitorPage() {
  const { can } = usePermissions()
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1)
  const filters = {
    status: REQUEST_STATUSES.includes(params.get('status')) ? params.get('status') : '',
    formId: /^[1-9][0-9]{0,18}$/.test(params.get('form') ?? '') ? params.get('form') : '',
    overdue: params.get('overdue') === '1',
    search: params.get('q') ?? '',
  }
  const [searchText, setSearchText] = useState(filters.search)
  const [syncedSearch, setSyncedSearch] = useState(filters.search)
  // Browser back/forward changes the URL without remounting this page; follow it.
  if (syncedSearch !== filters.search) {
    setSyncedSearch(filters.search)
    setSearchText(filters.search)
  }
  const query = { page, pageSize: PAGE_SIZE, ...filters }
  const requests = useResource(`wf2-monitor:${JSON.stringify(query)}`, (signal) => wf2Service.monitorRequests(query, { signal }))
  const summary = useResource('wf2-monitor-summary', (signal) => wf2Service.monitorSummary({ signal }))
  const action = useWf2Action()
  const setFilter = (patch) => {
    const next = { status: filters.status, form: filters.formId, overdue: filters.overdue ? '1' : '', q: filters.search, ...patch }
    setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)))
  }

  const exportCsv = async () => {
    const outcome = await action.run(() => wf2Service.exportRequests(filters), {
      success: (r) => `Exported ${r.rows} request(s)${r.truncated ? ' (the first 5000; narrow the filters for the rest)' : ''}.`,
    })
    if (outcome.status !== 'success') return
    const url = URL.createObjectURL(csvBlob(outcome.value.csv))
    const link = document.createElement('a')
    link.href = url
    link.download = outcome.value.filename
    document.body.append(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <Wf2Page
      eyebrow="Workflow Manager V2"
      title="Monitoring"
      description="Every request: where it stands, who it waits for and what is late."
      actions={
        can(WF2.MONITOR_EXPORT) && (
          <button type="button" className="btn-secondary" disabled={action.pending} onClick={exportCsv}>
            <OrvexaIcon name="download" className="size-4" /> {action.pending ? 'Exporting…' : 'Export CSV'}
          </button>
        )
      }
    >
      <Wf2Feedback feedback={action.feedback} onDismiss={() => action.setFeedback(null)} />
      <ResourceState resource={summary} label="monitoring numbers" empty="" isEmpty={() => false} loadingVariant="inline">
        {(s) => (
          <div className="zrv-wf2-stats">
            <StatTile icon="loader" label="In approval" value={(s.byStatus.IN_PROCESS ?? 0) + (s.byStatus.RETURNED ?? 0)} meta={s.byStatus.RETURNED ? `${s.byStatus.RETURNED} returned for correction` : undefined} />
            <StatTile icon="alarm-clock" label="Overdue tasks" value={s.overdueTasks} meta={`${s.openTasks} open task(s)`} />
            <StatTile icon="message-circle-question" label="Waiting for information" value={s.openQuestions} />
            <StatTile icon="circle-check" label="Approved" value={s.byStatus.APPROVED ?? 0} meta={`${s.byStatus.REJECTED ?? 0} rejected · ${s.byStatus.CANCELLED ?? 0} cancelled`} />
            <StatTile icon="mail-warning" label="Failed e-mails" value={s.failedEmails} to={can(WF2.RECOVERY_MANAGE) ? `${PATHS.emails}?status=FAILED` : undefined} />
            <StatTile icon="triangle-alert" label="Open problems" value={s.openProblems} to={can(WF2.RECOVERY_MANAGE) ? PATHS.problems : undefined} />
          </div>
        )}
      </ResourceState>
      <ListCard
        title="Requests"
        count={requests.data?.pagination?.total}
        tools={
          <>
            <SearchBox
              id="wf2-monitor-search"
              label="Search requests"
              placeholder="Reference or requester"
              value={searchText}
              onChange={setSearchText}
              onSubmit={() => setFilter({ q: searchText.trim() })}
            />
            <FilterSelect id="wf2-monitor-status" label="Status" value={filters.status} onChange={(status) => setFilter({ status })}>
              <option value="">All statuses</option>
              {REQUEST_STATUSES.map((s) => (
                <option key={s} value={s}>{REQUEST_STATUS_LABELS[s]}</option>
              ))}
            </FilterSelect>
            <FilterSelect id="wf2-monitor-form" label="Form" value={filters.formId} onChange={(form) => setFilter({ form })}>
              <option value="">All forms</option>
              {(summary.data?.forms ?? []).map((f) => (
                <option key={f.formId} value={f.formId}>{f.formName}</option>
              ))}
            </FilterSelect>
            <label className="zrv-wf2-check">
              <input type="checkbox" checked={filters.overdue} onChange={(e) => setFilter({ overdue: e.target.checked ? '1' : '' })} />
              Overdue only
            </label>
          </>
        }
      >
        <ResourceState resource={requests} label="requests" loadingVariant="table" empty={
          filters.search || filters.status || filters.formId || filters.overdue ? (
            <EmptyState icon="search-x" title="No request matches" text="Change the search or filters to see more." />
          ) : (
            <EmptyState title="No requests yet" text="Requests appear here once a live form is submitted." />
          )
        }>
          {({ items, pagination }) => (
            <>
              <div className="ux-table-wrap">
                <table className="ux-table zrv-admin-table">
                  <caption className="sr-only">Requests</caption>
                  <thead>
                    <tr>
                      <th scope="col">Request</th>
                      <th scope="col">Requester</th>
                      <th scope="col">Status</th>
                      <th scope="col">Waiting for</th>
                      <th scope="col">Submitted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((r) => (
                      <tr key={r.instanceId}>
                        <td>
                          <NameCell
                            to={PATHS.request(r.instanceId)}
                            title={r.formName}
                            sub={[r.reference, r.cycleNo > 1 ? `Resubmission ${r.cycleNo}` : null].filter(Boolean).join(' · ')}
                            code={false}
                            tone={r.overdue ? 'warn' : undefined}
                          />
                        </td>
                        <td>
                          {r.requesterName ?? '—'}
                          {r.requesterNumber && <small className="zrv-admin-sub">{r.requesterNumber}</small>}
                        </td>
                        <td>
                          <Badge tone={REQUEST_STATUS_TONES[r.status]}>{REQUEST_STATUS_LABELS[r.status]}</Badge>
                          {['IN_PROCESS', 'RETURNED'].includes(r.status) && r.currentLevel && <small className="zrv-admin-sub">{r.currentLevel}</small>}
                        </td>
                        <td>
                          {r.waitingFor ?? (r.status === 'RETURNED' ? 'The requester' : '—')}
                          {r.waitingForInformation && <small className="zrv-admin-sub">Waiting for information</small>}
                          {r.nextDueAt && (
                            <small className={`zrv-admin-sub${r.overdue ? ' zrv-wf2-overdue' : ''}`}>
                              {r.overdue ? 'Overdue since ' : 'Due '}
                              {formatInstant(r.nextDueAt)}
                            </small>
                          )}
                        </td>
                        <td>
                          {formatInstant(r.submittedAt)}
                          {r.completedAt && <small className="zrv-admin-sub">Finished {formatInstant(r.completedAt)}</small>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                pagination={pagination}
                onPage={(n) => setParams({ ...Object.fromEntries(params), page: String(n) })}
                disabled={requests.refreshing}
                label="Request pages"
              />
            </>
          )}
        </ResourceState>
      </ListCard>
    </Wf2Page>
  )
}
