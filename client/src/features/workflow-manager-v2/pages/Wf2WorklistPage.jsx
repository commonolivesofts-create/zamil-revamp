import { useSearchParams } from 'react-router'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  Badge,
  Pagination,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { EmptyState, ListCard, NameCell, RowOpen, Segmented, Wf2Page } from '../components/Wf2Ui.jsx'
import { WORKLIST_TABS } from '../wf2Contract.js'
import { PAGE_SIZE, PATHS } from '../wf2Model.js'
import {
  OUTCOME_LABELS,
  REQUEST_STATUS_LABELS,
  REQUEST_STATUS_TONES,
  WORKLIST_TAB_LABELS,
} from '../wf2RuntimeModel.js'
import { wf2Service } from '../wf2Service.js'
import '@/styles/workflow-manager-v2.css'

const EMPTY = {
  APPROVALS: 'Nothing is waiting for your approval.',
  INFO_REQUESTED: 'Nobody is waiting for information from you.',
  WAITING_INFO: 'You are not waiting for any information.',
  REQUESTS: 'You have not submitted any request that runs on this workflow engine.',
  FYI: 'Nothing was shared with you for information.',
  HISTORY: 'You have not decided any request yet.',
}

const EMPTY_ICON = {
  APPROVALS: 'circle-check',
  INFO_REQUESTED: 'message-circle-question',
  WAITING_INFO: 'message-circle-question',
  REQUESTS: 'send',
  FYI: 'eye',
  HISTORY: 'history',
}

const isOverdue = (dueAt) => dueAt && Date.parse(dueAt) < Date.now()
const QUESTION_TABS = ['INFO_REQUESTED', 'WAITING_INFO']
const COLUMN = {
  APPROVALS: 'Your step',
  INFO_REQUESTED: 'Question',
  WAITING_INFO: 'Your question',
  REQUESTS: 'Where it is',
  FYI: 'Where it is',
  HISTORY: 'Your decision',
}
const DATE_COLUMN = {
  APPROVALS: 'Waiting since',
  INFO_REQUESTED: 'Asked',
  WAITING_INFO: 'Asked',
  REQUESTS: 'Submitted',
  FYI: 'Shared',
  HISTORY: 'Decided',
}

// /workflow-manager-v2/worklist (WORKLIST:VIEW): the signed-in user's approvals, requests, FYI
// and decisions. Every list shows only the user's own items (checked by the server).
export default function Wf2WorklistPage() {
  const [params, setParams] = useSearchParams()
  const tab = WORKLIST_TABS.includes(params.get('tab')) ? params.get('tab') : 'APPROVALS'
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1)
  const query = { tab, page, pageSize: PAGE_SIZE }
  const items = useResource(`wf2-worklist:${JSON.stringify(query)}`, (signal) => wf2Service.worklist(query, { signal }))

  return (
    <Wf2Page
      eyebrow="Workflow Manager V2"
      title="My approvals"
      description="What waits for you, what you submitted and what you decided."
    >
      <ListCard
        title={WORKLIST_TAB_LABELS[tab]}
        count={items.data?.pagination?.total}
        tools={
          <Segmented
            label="Lists"
            value={tab}
            options={WORKLIST_TABS.map((t) => [t, WORKLIST_TAB_LABELS[t]])}
            onChange={(t) => setParams(t === 'APPROVALS' ? {} : { tab: t })}
          />
        }
      >
        <ResourceState
          resource={items}
          label={WORKLIST_TAB_LABELS[tab].toLowerCase()}
          loadingVariant="table"
          empty={<EmptyState icon={EMPTY_ICON[tab]} title={EMPTY[tab]} />}
        >
          {({ items: rows, pagination }) => (
            <>
              <div className="ux-table-wrap">
                <table className="ux-table zrv-admin-table">
                  <caption className="sr-only">{WORKLIST_TAB_LABELS[tab]}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Request</th>
                      <th scope="col">Requester</th>
                      <th scope="col">{COLUMN[tab]}</th>
                      <th scope="col">{DATE_COLUMN[tab]}</th>
                      <th scope="col"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={`${r.instanceId}:${r.taskId ?? r.rfiId ?? r.informedAt ?? ''}`}>
                        <td>
                          <NameCell
                            to={PATHS.request(r.instanceId)}
                            title={r.formName}
                            sub={[r.reference, r.cycleNo > 1 ? `Resubmission ${r.cycleNo}` : null].filter(Boolean).join(' · ')}
                            code={false}
                            tone={tab === 'APPROVALS' && isOverdue(r.dueAt) ? 'warn' : undefined}
                          />
                        </td>
                        <td>{r.requesterName ?? '—'}</td>
                        <td>
                          {QUESTION_TABS.includes(tab) ? (
                            <>
                              <q>{r.question}</q>
                              <small className="zrv-admin-sub">
                                {tab === 'INFO_REQUESTED' ? `Asked by ${r.askedByName ?? 'an approver'}` : `Asked ${r.askedToName ?? 'a colleague'}`}
                              </small>
                            </>
                          ) : tab === 'HISTORY' ? (
                            <Badge tone={r.outcome === 'APPROVED' ? 'good' : r.outcome === 'REJECTED' ? 'bad' : 'neutral'}>{OUTCOME_LABELS[r.outcome] ?? r.outcome}</Badge>
                          ) : (
                            <>
                              <Badge tone={REQUEST_STATUS_TONES[r.status]}>{REQUEST_STATUS_LABELS[r.status]}</Badge>
                              {r.status === 'IN_PROCESS' && (r.currentLevel || r.fyiLevel) && (
                                <small className="zrv-admin-sub">{tab === 'FYI' ? r.fyiLevel : r.currentLevel}</small>
                              )}
                              {r.onBehalfOfName && <small className="zrv-admin-sub">On behalf of {r.onBehalfOfName}</small>}
                              {tab === 'FYI' && !r.readAt && <Badge tone="warn">New</Badge>}
                            </>
                          )}
                        </td>
                        <td>
                          {formatInstant(
                            tab === 'APPROVALS'
                              ? r.assignedAt
                              : tab === 'HISTORY'
                                ? r.decidedAt
                                : tab === 'FYI'
                                  ? r.informedAt
                                  : QUESTION_TABS.includes(tab)
                                    ? r.askedAt
                                    : r.submittedAt,
                          )}
                          {tab === 'APPROVALS' && r.dueAt && (
                            <small className={`zrv-admin-sub${isOverdue(r.dueAt) ? ' zrv-wf2-overdue' : ''}`}>
                              {isOverdue(r.dueAt) ? 'Overdue since ' : 'Due '}
                              {formatInstant(r.dueAt)}
                            </small>
                          )}
                        </td>
                        <td className="zrv-wf2-cell-end">
                          <RowOpen to={PATHS.request(r.instanceId)} label={`${r.formName} ${r.reference ?? ''}`} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                pagination={pagination}
                onPage={(n) => setParams({ ...(tab === 'APPROVALS' ? {} : { tab }), page: String(n) })}
                disabled={items.refreshing}
                label="Worklist pages"
              />
            </>
          )}
        </ResourceState>
      </ListCard>
    </Wf2Page>
  )
}
