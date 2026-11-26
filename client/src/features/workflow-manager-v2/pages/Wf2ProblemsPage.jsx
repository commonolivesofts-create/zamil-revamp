import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  Badge,
  ConfirmDialog,
  Field,
  Pagination,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { EXCEPTION_STATUSES } from '../wf2Contract.js'
import { PAGE_SIZE } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'
import { EmptyState, ListCard, Segmented, Wf2Feedback, Wf2Page } from '../components/Wf2Ui.jsx'
import useWf2Action from '../useWf2Action.js'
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
// problems, newest first; administrators mark them resolved or dismiss them (E5).
export default function Wf2ProblemsPage() {
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1)
  const status = EXCEPTION_STATUSES.includes(params.get('status')) ? params.get('status') : 'OPEN'
  const query = { page, pageSize: PAGE_SIZE, status }
  const problems = useResource(`wf2-problems:${JSON.stringify(query)}`, (signal) => wf2Service.listExceptions(query, { signal }))
  const action = useWf2Action()
  // { problem, status } while the resolve / dismiss dialog is open.
  const [closing, setClosing] = useState(null)
  const [note, setNote] = useState('')

  return (
    <Wf2Page
      eyebrow="Workflow Manager V2"
      title="Runtime problems"
      description="Requests that could not start or continue. Fix the cause, then the user submits again."
    >
      <Wf2Feedback feedback={closing ? null : action.feedback} onDismiss={() => action.setFeedback(null)} onReload={problems.reload} />
      <ListCard
        title="Problems"
        count={problems.data?.pagination?.total}
        tools={
          <Segmented
            label="Status"
            value={status}
            options={EXCEPTION_STATUSES.map((s) => [s, STATUS_LABELS[s]])}
            onChange={(value) => setParams({ status: value })}
          />
        }
      >
        <ResourceState resource={problems} label="runtime problems" loadingVariant="table" empty={status === 'OPEN' ? <EmptyState icon="shield-check" title="No open problems" text="Every submitted request started its approval route." /> : <EmptyState icon="inbox" title="Nothing here" />}>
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
                      <th scope="col"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((p) => (
                      <tr key={p.exceptionId}>
                        <td className="zrv-wf2-nowrap">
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
                        <td>
                          {FIX_HINTS[p.errorCode] ?? '—'}
                          {p.status !== 'OPEN' && (
                            <small className="zrv-admin-sub">
                              {STATUS_LABELS[p.status]}
                              {p.resolvedByName ? ` by ${p.resolvedByName}` : ''}
                              {p.resolutionNote ? ` — ${p.resolutionNote}` : ''}
                            </small>
                          )}
                        </td>
                        <td>
                          {p.status === 'OPEN' && p.rowVersion && (
                            <div className="zrv-wf2-row-actions">
                              <button type="button" className="zrv-admin-link" onClick={() => { action.reset(); setNote(''); setClosing({ problem: p, status: 'RESOLVED' }) }}>
                                Resolved<span className="sr-only"> {p.errorCode}</span>
                              </button>
                              <button type="button" className="zrv-admin-link" onClick={() => { action.reset(); setNote(''); setClosing({ problem: p, status: 'DISMISSED' }) }}>
                                Dismiss<span className="sr-only"> {p.errorCode}</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination pagination={pagination} onPage={(n) => setParams({ status, page: String(n) })} disabled={problems.refreshing} label="Problem pages" />
            </>
          )}
        </ResourceState>
      </ListCard>
      {closing && (
        <ConfirmDialog
          title={closing.status === 'RESOLVED' ? 'Mark as resolved?' : 'Dismiss this problem?'}
          description={
            closing.status === 'RESOLVED'
              ? 'Use this once the cause is fixed (for example the workflow was corrected); the user can submit again.'
              : 'Use this when nothing needs to be done (for example a test submission).'
          }
          confirmLabel={closing.status === 'RESOLVED' ? 'Resolved' : 'Dismiss'}
          pending={action.pending}
          feedback={action.feedback}
          onClose={() => setClosing(null)}
          onConfirm={async () => {
            const outcome = await action.run(
              () => wf2Service.closeException(closing.problem.exceptionId, { status: closing.status, note: note.trim() || null, rowVersion: closing.problem.rowVersion }),
              { success: closing.status === 'RESOLVED' ? 'Problem marked as resolved.' : 'Problem dismissed.' },
            )
            if (outcome.status !== 'ignored') {
              setClosing(null)
              problems.reload()
            }
          }}
        >
          <Field id="wf2-problem-note" label="Note (optional)">
            <textarea id="wf2-problem-note" className="ux-input" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </ConfirmDialog>
      )}
    </Wf2Page>
  )
}
