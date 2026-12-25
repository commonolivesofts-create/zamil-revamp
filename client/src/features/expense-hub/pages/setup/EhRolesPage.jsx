import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { ThCard } from '@/features/training-hub/pages/delivery/deliveryKit.jsx'
import EhPage from '../../components/EhPage.jsx'
import { EhPill } from '../../components/EhBits.jsx'
import { EhConfirm } from '../../components/EhDialogs.jsx'
import { useExpenseHub } from '../../ExpenseHubContext.js'
import { riyadhDate } from '../../ehFormat.js'
import { PERMISSIONS } from '../../ehRules.js'
import { setupService } from '../../services/setupService.js'
import AssignRoleDialog from './AssignRoleDialog.jsx'
import Person from './Person.jsx'
import ScopeSection from './ScopeSection.jsx'
import { holdersOf, periodText } from './roleModel.js'
import { ViewOnly } from './SetupBits.jsx'
import { OWN_ACCESS, ROLE_LABEL, confirmAction, unitLabel } from './setupModel.js'
import { useSetupSave } from './useSetupSave.js'

export default function EhRolesPage() {
  return (
    <EhPage
      title="Roles and scope"
      subtitle="Who holds an approval role, and which business units each person covers. Finance, payables and setup functions are granted in Security Administration."
      skeleton="split"
    >
      <Roles />
    </EhPage>
  )
}

function Roles() {
  const canManage = useExpenseHub().can(PERMISSIONS.SETUP_MANAGE)
  const roles = useResource('expense-hub:roles', setupService.roles, { preserveDataOnError: true })
  const [showEnded, setShowEnded] = useState(false)
  // The role the assign dialog starts with, or null while it is closed.
  const [assigning, setAssigning] = useState(null)
  const [ending, setEnding] = useState(null)
  const ender = useSetupSave(roles.reload)

  const end = async () => {
    const result = await ender.save(() => setupService.endRole(ending.assignmentId), 'Role ended.')
    if (result !== 'refused') setEnding(null)
  }

  return (
    <div className="th-ds-work">
      <ViewOnly canManage={canManage} />
      <div className="eh-su-bar">
        <button
          type="button"
          className={`zrv-hr-rp-toggle${showEnded ? ' zrv-hr-is-on' : ''}`}
          aria-pressed={showEnded}
          onClick={() => setShowEnded((value) => !value)}
        >
          <OrvexaIcon name={showEnded ? 'eye-off' : 'eye'} size={15} />
          {showEnded ? 'Hide ended roles' : 'Show ended roles'}
        </button>
        {canManage && (
          <button
            type="button"
            className="zrv-ir-btn zrv-ir-btn--primary"
            onClick={() => setAssigning('APPROVER_HR')}
          >
            <OrvexaIcon name="user-plus" size={16} />
            Assign role
          </button>
        )}
      </div>
      <ResourceState
        resource={roles}
        label="the approval roles"
        loadingVariant="split"
        empty={null}
        isEmpty={() => false}
      >
        {(assignments) => (
          <div className="eh-su-cols">
            {Object.keys(ROLE_LABEL).map((roleCode) => (
              <Holders
                key={roleCode}
                roleCode={roleCode}
                assignments={assignments}
                showEnded={showEnded}
                canManage={canManage}
                onAssign={() => setAssigning(roleCode)}
                onEnd={(assignment) => {
                  ender.clear()
                  setEnding(assignment)
                }}
              />
            ))}
          </div>
        )}
      </ResourceState>
      <ScopeSection canManage={canManage} />
      {assigning && (
        <AssignRoleDialog
          roleCode={assigning}
          onChanged={roles.reload}
          onClose={() => setAssigning(null)}
        />
      )}
      {ending && (
        <EhConfirm
          title={`End ${ending.fullName}'s ${ROLE_LABEL[ending.roleCode]} role?`}
          description={
            ending.current
              ? 'It stops applying today.'
              : 'It has not started yet and will never apply.'
          }
          confirmLabel="End role"
          danger
          action={confirmAction(ender)}
          onConfirm={end}
          onClose={() => setEnding(null)}
        />
      )}
    </div>
  )
}

function Holders({ roleCode, assignments, showEnded, canManage, onAssign, onEnd }) {
  const { me } = useExpenseHub()
  const holders = holdersOf(assignments, roleCode, { today: riyadhDate(), showEnded })
  return (
    <ThCard title={ROLE_LABEL[roleCode]} count={holders.length}>
      {holders.length === 0 ? (
        <div className="eh-su-none">
          <p className="eh-quiet">Nobody holds this role yet.</p>
          {canManage && (
            <button type="button" className="eh-linkbtn" onClick={onAssign}>
              Assign it
              <span className="zrv-hr-sr"> ({ROLE_LABEL[roleCode]})</span>
            </button>
          )}
        </div>
      ) : (
        <ul className="eh-su-people">
          {holders.map((row) => {
            const { state } = row
            return (
              <li key={row.assignmentId} className={state === 'ENDED' ? 'eh-su-is-off' : undefined}>
                <Person name={row.fullName} detail={`${row.personNumber} · ${periodText(row)}`} />
                <span className="eh-su-pills">
                  <EhPill>{unitLabel(row.businessUnit)}</EhPill>
                  {row.isBackup && <EhPill>Backup</EhPill>}
                  {state === 'ENDED' && <EhPill>Ended</EhPill>}
                  {state === 'UPCOMING' && <EhPill tone="warn">Starts later</EhPill>}
                </span>
                {canManage &&
                  state !== 'ENDED' &&
                  (row.personId === me.user.personId ? (
                    <small className="eh-su-own" title={OWN_ACCESS}>
                      Your own
                    </small>
                  ) : (
                    <button
                      type="button"
                      className="eh-linkbtn eh-linkbtn--bad"
                      aria-label={`End ${row.fullName}'s ${ROLE_LABEL[roleCode]} role`}
                      onClick={() => onEnd(row)}
                    >
                      End
                    </button>
                  ))}
              </li>
            )
          })}
        </ul>
      )}
    </ThCard>
  )
}
