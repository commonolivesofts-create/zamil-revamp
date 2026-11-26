import { useState } from 'react'
import { useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import useAuth from '@/features/auth/useAuth.js'
import usePermissions from '@/features/access/usePermissions.js'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  AdminPage,
  Badge,
  ConfirmDialog,
  Feedback,
  Field,
  Pagination,
  Panel,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import useWf2Action from '../useWf2Action.js'
import {
  DELEGATION_PHASES,
  PHASE_LABELS,
  PHASE_TONES,
  describeActions,
  describeScope,
} from '../wf2DelegationModel.js'
import { PAGE_SIZE, WF2, describeWf2Failure } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'
import { LookupProblem } from '../components/Wf2Ui.jsx'
import DelegationEditor from './DelegationEditor.jsx'
import '@/styles/workflow-manager-v2.css'

const LIVE = ['ACTIVE', 'UPCOMING']

// The rules list behind "My delegations" (admin = false) and "All delegations" (admin = true).
export default function DelegationsView({ admin }) {
  const { can } = usePermissions()
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1)
  const phase = DELEGATION_PHASES.includes(params.get('phase')) ? params.get('phase') : ''
  const direction = !admin && params.get('direction') === 'TO_ME' ? 'TO_ME' : 'FROM_ME'
  const search = admin ? (params.get('search') ?? '') : ''
  const [searchText, setSearchText] = useState(search)
  const query = { page, pageSize: PAGE_SIZE, phase, direction, search }
  const rules = useResource(`wf2-delegations:${admin}:${JSON.stringify(query)}`, (signal) => wf2Service.listDelegations(admin, query, { signal }))
  const options = useResource(`wf2-delegation-options:${admin}`, (signal) => wf2Service.delegationOptions(admin, { signal }))
  const action = useWf2Action()
  const [editing, setEditing] = useState(null) // { rule } | { rule: null }
  const [revoking, setRevoking] = useState(null)
  const [revokeReason, setRevokeReason] = useState('')

  const P = admin
    ? { create: WF2.DELEGATION_ADMIN_CREATE, revoke: WF2.DELEGATION_ADMIN_REVOKE }
    : { create: WF2.MY_DELEGATIONS_CREATE, revoke: WF2.MY_DELEGATIONS_REVOKE }
  const mineFromMe = !admin && direction === 'FROM_ME'
  const canChange = (admin || mineFromMe) && can(P.create)
  const canRevoke = (admin || mineFromMe) && can(P.revoke)
  const setFilter = (patch) => {
    const next = { ...Object.fromEntries(params), ...patch }
    delete next.page
    setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)))
  }
  const needsReason = admin && revoking && revoking.delegatorUserId !== user?.id

  return (
    <AdminPage
      eyebrow="Workflow Manager V2"
      title={admin ? 'All delegations' : 'My delegations'}
      description={
        admin
          ? 'Set up or end a substitute for anyone’s approvals, for example during sick leave. Every change records who made it and why.'
          : 'Going on leave? Choose a substitute for your new approval tasks during a period. Tasks you already have stay with you.'
      }
      actions={
        canChange &&
        options.data && (
          <button type="button" className="btn-primary zrv-wf2-primary-action" onClick={() => { action.reset(); setEditing({ rule: null }) }}>
            <OrvexaIcon name="plus" className="size-4" /> New delegation
          </button>
        )
      }
    >
      <Feedback feedback={revoking ? null : action.feedback} onDismiss={() => action.setFeedback(null)} />
      {(admin || mineFromMe) && can(P.create) && <LookupProblem items={[{ resource: options, label: 'the forms and workflows to choose from' }]} />}
      <Panel>
        {!admin && (
          <div className="zrv-wf2-tabs" role="group" aria-label="Direction">
            {[
              ['FROM_ME', 'My substitutes'],
              ['TO_ME', 'I am covering'],
            ].map(([value, label]) => (
              <button key={value} type="button" aria-pressed={direction === value} className="zrv-wf2-tab" onClick={() => setFilter({ direction: value === 'FROM_ME' ? '' : value })}>
                {label}
              </button>
            ))}
          </div>
        )}
        <div className="zrv-admin-toolbar">
          {admin && (
            <form
              className="zrv-wf2-rule__add"
              role="search"
              onSubmit={(e) => {
                e.preventDefault()
                setFilter({ search: searchText.trim() })
              }}
            >
              <Field id="wf2-dlg-search" label="Person">
                <input id="wf2-dlg-search" className="ux-input" maxLength={100} placeholder="Name of either person" value={searchText} onChange={(e) => setSearchText(e.target.value)} />
              </Field>
              <button type="submit" className="btn-secondary">
                <OrvexaIcon name="search" className="size-4" /> Search
              </button>
            </form>
          )}
          <Field id="wf2-dlg-phase" label="Status">
            <select id="wf2-dlg-phase" className="ux-select" value={phase} onChange={(e) => setFilter({ phase: e.target.value })}>
              <option value="">All</option>
              {DELEGATION_PHASES.map((p) => (
                <option key={p} value={p}>{PHASE_LABELS[p]}</option>
              ))}
            </select>
          </Field>
        </div>
        <ResourceState
          resource={rules}
          label="delegations"
          loadingVariant="table"
          empty={direction === 'TO_ME' ? 'Nobody has chosen you as their substitute.' : phase ? 'No delegation with this status.' : 'No delegations yet.'}
        >
          {({ items, pagination }) => (
            <>
              <div className="ux-table-wrap">
                <table className="ux-table zrv-admin-table">
                  <caption className="sr-only">Delegations</caption>
                  <thead>
                    <tr>
                      {(admin || direction === 'TO_ME') && <th scope="col">Whose tasks</th>}
                      {(admin || direction === 'FROM_ME') && <th scope="col">Substitute</th>}
                      <th scope="col">Which tasks</th>
                      <th scope="col">Period</th>
                      <th scope="col">May</th>
                      <th scope="col">Status</th>
                      <th scope="col"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((r) => (
                      <tr key={r.delegationId} className={LIVE.includes(r.phase) ? undefined : 'is-inactive'}>
                        {(admin || direction === 'TO_ME') && <td><b>{r.delegatorName ?? `User ${r.delegatorUserId}`}</b></td>}
                        {(admin || direction === 'FROM_ME') && <td><b>{r.delegateName ?? `User ${r.delegateUserId}`}</b></td>}
                        <td>{describeScope(r)}</td>
                        <td>
                          {formatInstant(r.startAt)} → {formatInstant(r.endAt)}
                          {r.reason && <small className="zrv-admin-sub">{r.reason}</small>}
                        </td>
                        <td>{describeActions(r.allowedActions)}</td>
                        <td>
                          <Badge tone={PHASE_TONES[r.phase]}>{PHASE_LABELS[r.phase]}</Badge>
                          {r.phase === 'REVOKED' && (
                            <small className="zrv-admin-sub">
                              {r.revokedByName ? `by ${r.revokedByName}` : ''} {r.revokedAt ? formatInstant(r.revokedAt) : ''}
                              {r.revokeReason ? ` — ${r.revokeReason}` : ''}
                            </small>
                          )}
                          {admin && r.createdByName && r.createdBy !== r.delegatorUserId && (
                            <small className="zrv-admin-sub">Set up by {r.createdByName}</small>
                          )}
                        </td>
                        <td>
                          <div className="zrv-wf2-row-actions">
                            {LIVE.includes(r.phase) && canChange && options.data && (
                              <button type="button" className="zrv-admin-link" onClick={() => { action.reset(); setEditing({ rule: r }) }}>
                                Change<span className="sr-only"> delegation to {r.delegateName}</span>
                              </button>
                            )}
                            {LIVE.includes(r.phase) && canRevoke && (
                              <button type="button" className="zrv-admin-link zrv-admin-danger" onClick={() => { action.reset(); setRevokeReason(''); setRevoking(r) }}>
                                Revoke<span className="sr-only"> delegation to {r.delegateName}</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination pagination={pagination} onPage={(p) => setParams({ ...Object.fromEntries(params), page: String(p) })} disabled={rules.refreshing} label="Delegation pages" />
            </>
          )}
        </ResourceState>
      </Panel>

      {editing && options.data && (
        <DelegationEditor
          admin={admin}
          rule={editing.rule}
          options={options.data}
          selfUserId={user?.id ?? null}
          onClose={() => setEditing(null)}
          onStale={() => {
            setEditing(null)
            rules.reload()
          }}
          onSaved={(saved) => {
            setEditing(null)
            action.setFeedback({
              kind: 'success',
              message: `Delegation to ${saved.delegateName ?? 'the substitute'} saved (${PHASE_LABELS[saved.phase].toLowerCase()}).`,
              details: [],
            })
            rules.reload()
          }}
        />
      )}
      {revoking && (
        <ConfirmDialog
          title={`Revoke the delegation to ${revoking.delegateName ?? 'this substitute'}?`}
          description="It ends now. New tasks go to the original approver again; tasks the substitute already received stay with them."
          confirmLabel="Revoke"
          danger
          pending={action.pending}
          feedback={action.feedback}
          confirmDisabled={needsReason && !revokeReason.trim()}
          onClose={() => setRevoking(null)}
          onConfirm={async () => {
            const outcome = await action.run(
              () => wf2Service.revokeDelegation(admin, revoking.delegationId, revoking.rowVersion, revokeReason.trim() || null),
              { success: 'Delegation revoked.' },
            )
            // Done, or the rule changed meanwhile: close and show the list as it is now.
            if (outcome.status === 'success' || (outcome.error && describeWf2Failure(outcome.error).reload)) setRevoking(null)
            if (outcome.status !== 'ignored') rules.reload()
          }}
        >
          <Field id="wf2-dlg-revoke-reason" label={needsReason ? 'Reason' : 'Reason (optional)'}>
            <textarea id="wf2-dlg-revoke-reason" className="ux-input" rows={2} maxLength={1000} value={revokeReason} onChange={(e) => setRevokeReason(e.target.value)} />
          </Field>
        </ConfirmDialog>
      )}
    </AdminPage>
  )
}
