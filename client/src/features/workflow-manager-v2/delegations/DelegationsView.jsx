import { useState } from 'react'
import { useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import useAuth from '@/features/auth/useAuth.js'
import usePermissions from '@/features/access/usePermissions.js'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  Badge,
  ConfirmDialog,
  Field,
  Pagination,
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
import { EmptyState, FilterSelect, ListCard, LookupProblem, SearchBox, Segmented, Wf2Feedback, Wf2Page } from '../components/Wf2Ui.jsx'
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
  const [syncedSearch, setSyncedSearch] = useState(search)
  // Browser back/forward changes the URL without remounting this page; follow it.
  if (syncedSearch !== search) {
    setSyncedSearch(search)
    setSearchText(search)
  }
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
    <Wf2Page
      eyebrow="Workflow Manager V2"
      title={admin ? 'All delegations' : 'My delegations'}
      description={admin ? 'Substitutes for anyone’s approvals, with who set them up and why.' : 'Choose who approves for you while you are away.'}
      actions={
        canChange &&
        options.data && (
          <button type="button" className="btn-primary zrv-wf2-primary-action" onClick={() => { action.reset(); setEditing({ rule: null }) }}>
            <OrvexaIcon name="plus" className="size-4" /> New delegation
          </button>
        )
      }
    >
      <Wf2Feedback feedback={revoking ? null : action.feedback} />
      {(admin || mineFromMe) && can(P.create) && <LookupProblem items={[{ resource: options, label: 'the forms and workflows to choose from' }]} />}
      <ListCard
        title={admin ? 'Delegations' : direction === 'TO_ME' ? 'People I am covering for' : 'My substitutes'}
        count={rules.data?.pagination?.total}
        tools={
          <>
            {!admin && (
              <Segmented
                label="Direction"
                value={direction}
                options={[
                  ['FROM_ME', 'My substitutes'],
                  ['TO_ME', 'I am covering'],
                ]}
                onChange={(value) => setFilter({ direction: value === 'FROM_ME' ? '' : value })}
              />
            )}
            {admin && (
              <SearchBox
                id="wf2-dlg-search"
                label="Search delegations by person"
                placeholder="Name of either person"
                value={searchText}
                onChange={setSearchText}
                onSubmit={() => setFilter({ search: searchText.trim() })}
              />
            )}
            <FilterSelect id="wf2-dlg-phase" label="Status" value={phase} onChange={(value) => setFilter({ phase: value })}>
              <option value="">All statuses</option>
              {DELEGATION_PHASES.map((p) => (
                <option key={p} value={p}>{PHASE_LABELS[p]}</option>
              ))}
            </FilterSelect>
          </>
        }
      >
        <ResourceState
          resource={rules}
          label="delegations"
          loadingVariant="table"
          empty={
            direction === 'TO_ME' ? (
              <EmptyState icon="user-round-check" title="Nobody has chosen you as their substitute" />
            ) : phase ? (
              <EmptyState icon="search-x" title="No delegation with this status" />
            ) : (
              <EmptyState icon="user-round-check" title="No delegations yet" text="A delegation lets someone approve for another person for a set period, for example during leave." />
            )
          }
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
                              <button type="button" className="zrv-wf2-remove" onClick={() => { action.reset(); setRevokeReason(''); setRevoking(r) }}>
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
      </ListCard>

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
    </Wf2Page>
  )
}
