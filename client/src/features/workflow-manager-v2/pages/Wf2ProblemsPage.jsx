import { useSearchParams } from 'react-router'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  AdminPage,
  Badge,
  Field,
  Pagination,
  Panel,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { EXCEPTION_STATUSES } from '../wf2Contract.js'
import { PAGE_SIZE } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'
import '@/styles/workflow-manager-v2.css'

const STATUS_LABELS = { OPEN: 'Open', RESOLVED: 'Resolved', DISMISSED: 'Dismissed' }

// What a refusal usually needs, in business words (the message says what happened).
const FIX_HINTS = {
  NO_WORKFLOW: 'Publish a workflow for this form and event, or check its dates and organization scope.',
  BINDING_AMBIGUOUS: 'Two published workflows serve the same request; retire one.',
  NO_ROUTE: 'Add a default route, or a route whose condition matches this request.',
  APPROVERS_UNAVAILABLE: 'Fix the people listed (accounts, supervisors, lists), or change the level.',
  RECORD_NOT_FOUND: 'The form sent a key that does not exist; ask the form team.',
  RECORD_INVALID: 'The mapping cannot read this record as required; check the mapping preview.',
  MAPPING_NOT_PUBLISHED: 'Publish the form’s data mapping.',
  STATUS_NOT_APPLIED: 'The form could not change its own status; ask the form team.',
}

// /workflow-manager-v2/problems (RECOVERY:MANAGE): submissions V2 refused and later runtime
// problems, newest first. Read only in E1; resolving them comes with recovery (E5).
export default function Wf2ProblemsPage() {
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1)
  const status = EXCEPTION_STATUSES.includes(params.get('status')) ? params.get('status') : 'OPEN'
  const query = { page, pageSize: PAGE_SIZE, status }
  const problems = useResource(`wf2-problems:${JSON.stringify(query)}`, (signal) => wf2Service.listExceptions(query, { signal }))

  return (
    <AdminPage
      eyebrow="Workflow Manager V2"
      title="Runtime problems"
      description="Requests V2 could not start or continue. The form's own record was left unchanged; fix the cause, then the user submits again."
    >
      <Panel>
        <div className="zrv-admin-toolbar">
          <Field id="wf2-problem-status" label="Status">
            <select id="wf2-problem-status" className="ux-select" value={status} onChange={(e) => setParams({ status: e.target.value })}>
              {EXCEPTION_STATUSES.map((s) => (
                <option key={s} value={s}>{STATUS_LABELS[s]}</option>
              ))}
            </select>
          </Field>
        </div>
        <ResourceState resource={problems} label="runtime problems" loadingVariant="table" empty={status === 'OPEN' ? 'No open problems.' : 'Nothing here.'}>
          {({ items, pagination }) => (
            <>
              <div className="ux-table-wrap">
                <table className="ux-table zrv-admin-table">
                  <caption className="sr-only">Runtime problems</caption>
                  <thead>
                    <tr>
                      <th scope="col">When</th>
                      <th scope="col">Form and record</th>
                      <th scope="col">Problem</th>
                      <th scope="col">What to do</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((p) => (
                      <tr key={p.exceptionId}>
                        <td>
                          {formatInstant(p.createdAt)}
                          {p.createdByName && <small className="zrv-admin-sub">by {p.createdByName}</small>}
                        </td>
                        <td>
                          <b>{p.formName ?? p.formCode}</b>
                          {p.recordKey && (
                            <small className="zrv-admin-sub zrv-wf2-code">
                              {Object.entries(p.recordKey).map(([k, v]) => `${k} ${v}`).join(', ')}
                            </small>
                          )}
                          {p.eventCode && <small className="zrv-admin-sub">{p.eventCode === 'RESUBMIT' ? 'Resubmit' : 'Submit'}</small>}
                        </td>
                        <td>
                          <Badge tone={p.status === 'OPEN' ? 'bad' : 'neutral'}>{p.errorCode}</Badge> {p.message}
                          {Array.isArray(p.detail?.issues) && (
                            <ul className="zrv-wf2-problem-issues">
                              {p.detail.issues.map((issue, index) => (
                                <li key={index}>{issue.message}</li>
                              ))}
                            </ul>
                          )}
                        </td>
                        <td>{FIX_HINTS[p.errorCode] ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination pagination={pagination} onPage={(n) => setParams({ status, page: String(n) })} disabled={problems.refreshing} label="Problem pages" />
            </>
          )}
        </ResourceState>
      </Panel>
    </AdminPage>
  )
}
