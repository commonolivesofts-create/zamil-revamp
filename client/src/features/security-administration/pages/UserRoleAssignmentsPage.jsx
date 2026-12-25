import { useState } from 'react'
import { Link, useParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import HorizontalTableScroll from '@/components/ui/HorizontalTableScroll.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import RouteNotice from '@/pages/RouteNotice.jsx'
import { fieldProps, readFutureInstant, toLocalInput } from '../adminForms.js'
import { formatInstant } from '../adminFeedback.js'
import { describeBusinessUnits, isRecordId } from '../adminModel.js'
import { BUSINESS_UNITS } from '../securityAdminContract.js'
import { SECURITY_ACTIONS } from '../securityActions.js'
import { securityAdminService } from '../securityAdminService.js'
import useAccountSubject from '../useAccountSubject.js'
import { useAdminAction, useResource } from '../useAdminData.js'
import {
  ActiveBadge,
  AdminPage,
  ConfirmDialog,
  Dialog,
  DialogActions,
  Feedback,
  Field,
  Panel,
  ResourceState,
} from '../components/AdminUi.jsx'
import EffectivePermissions from '../components/EffectivePermissions.jsx'
import EmptyState from '@/components/feedback/EmptyState.jsx'

// Assigns a role, or with `current` changes the expiry and business units of an assignment.
function AssignRoleDialog({ userId, subject, current, assignedIds, action, onClose, onDone }) {
  const roles = useResource('roles:all', (signal) => securityAdminService.listAllRoles({ signal }))
  const [roleId, setRoleId] = useState(current?.roleId ?? '')
  const [expiry, setExpiry] = useState(toLocalInput(current?.expiresAt))
  const [limited, setLimited] = useState(Boolean(current?.businessUnits))
  const [units, setUnits] = useState(current?.businessUnits ?? [])
  const [error, setError] = useState(null)
  const all = roles.data?.items || []
  const options = all.filter((role) => role.isActive && !assignedIds.includes(role.roleId))
  const role = (current ? all : options).find((item) => item.roleId === roleId)
  const canLimit = Boolean(role?.usesBusinessUnits || (role && current?.businessUnits))

  const toggleUnit = (unit) =>
    setUnits((chosen) => BUSINESS_UNITS.filter((item) => (item === unit) !== chosen.includes(item)))

  const submit = async (event) => {
    event.preventDefault()
    const expiresAt = readFutureInstant(expiry)
    const businessUnits = canLimit && limited ? units : null
    const problem =
      (!role && 'Choose a role.') ||
      expiresAt.error ||
      (businessUnits?.length === 0 && 'Choose at least one business unit.') ||
      null
    setError(problem)
    if (problem) return
    onDone(
      await action.run(
        () =>
          securityAdminService.assignUserRole(userId, role.roleId, {
            expiresAt: expiresAt.value,
            businessUnits,
          }),
        {
          success: (result) =>
            [
              `${role.roleCode} ${current ? 'changed for' : 'assigned to'} ${subject}`,
              result.businessUnits && `for ${describeBusinessUnits(result.businessUnits)} only`,
              result.expiresAt && `until ${formatInstant(result.expiresAt)}`,
            ]
              .filter(Boolean)
              .join(' ') + '.',
        },
      ),
    )
  }

  return (
    <Dialog
      title={current ? `Change ${current.roleCode} for ${subject}` : `Assign a role to ${subject}`}
      description={
        current
          ? 'The change applies immediately. You can only give access that you hold yourself.'
          : 'The account receives every permission of the role immediately. You can only assign roles whose permissions you hold yourself.'
      }
      onClose={onClose}
      busy={action.pending}
    >
      <form onSubmit={submit} noValidate className="zrv-admin-form">
        <ResourceState
          resource={roles}
          label="roles"
          loadingVariant="content"
          empty="No roles are defined."
          isEmpty={(data) => data.items.length === 0}
        >
          {(data) =>
            current ? (
              !role && (
                <p className="zrv-auth-field-error" role="alert">
                  This role could not be found. Close the dialog and refresh the page.
                </p>
              )
            ) : options.length ? (
              <Field
                id="assign-role"
                label="Role"
                hint={
                  data.complete
                    ? undefined
                    : `Only the first ${data.items.length} roles could be listed.`
                }
              >
                <select
                  {...fieldProps('assign-role', { hint: !data.complete })}
                  data-autofocus
                  className="ux-select"
                  value={roleId}
                  onChange={(event) => setRoleId(event.target.value)}
                  disabled={action.pending}
                >
                  <option value="">Choose a role</option>
                  {options.map((item) => (
                    <option key={item.roleId} value={item.roleId}>
                      {item.roleName || item.roleCode} ({item.roleCode})
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <EmptyState
                variant="compact"
                icon="circle-check"
                title="Every active role is already assigned to this account"
              />
            )
          }
        </ResourceState>
        {canLimit && (
          <>
            <Field
              id="assign-units"
              label="Business units"
              hint="Limits only the ExpenseHub permissions of this role"
            >
              <select
                {...fieldProps('assign-units', { hint: true })}
                className="ux-select"
                value={limited ? 'SOME' : 'ALL'}
                onChange={(event) => setLimited(event.target.value === 'SOME')}
                disabled={action.pending}
              >
                <option value="ALL">All business units</option>
                <option value="SOME">Only the business units I choose</option>
              </select>
            </Field>
            {limited && (
              <fieldset className="zrv-admin-choices zrv-admin-choices--inline">
                <legend>Limited to</legend>
                {BUSINESS_UNITS.map((unit) => (
                  <label key={unit} htmlFor={`assign-unit-${unit}`} className="zrv-admin-choice">
                    <input
                      id={`assign-unit-${unit}`}
                      type="checkbox"
                      checked={units.includes(unit)}
                      onChange={() => toggleUnit(unit)}
                      disabled={action.pending}
                    />
                    <span>{unit}</span>
                  </label>
                ))}
              </fieldset>
            )}
          </>
        )}
        <Field
          id="assign-expiry"
          label="Expires (optional)"
          hint="Leave empty for an assignment without an end date"
        >
          <input
            {...fieldProps('assign-expiry', { hint: true })}
            className="ux-input"
            type="datetime-local"
            value={expiry}
            onChange={(event) => setExpiry(event.target.value)}
            disabled={action.pending}
          />
        </Field>
        {error && (
          <p className="zrv-auth-field-error" role="alert">
            {error}
          </p>
        )}
        <Feedback feedback={action.feedback?.kind === 'success' ? null : action.feedback} />
        <DialogActions
          submit
          onCancel={onClose}
          pending={action.pending}
          confirmLabel={current ? 'Save changes' : 'Assign role'}
          pendingLabel={current ? 'Saving…' : 'Assigning…'}
          confirmDisabled={!role}
        />
      </form>
    </Dialog>
  )
}

// Role assignments of one account (USER_ROLES). Assigning needs ROLES:VIEW to
// choose a role. The backend refuses protected roles, administrator accounts
// (except for the Super Administrator), self-changes and escalation.
export default function UserRoleAssignmentsPage() {
  const { userId } = useParams()
  const valid = isRecordId(userId)
  const { can } = usePermissions()
  const subject = useAccountSubject(valid ? userId : null)
  const assignments = useResource(valid ? `user-roles:${userId}` : null, (signal) =>
    securityAdminService.listUserRoles(userId, { signal }),
  )
  const action = useAdminAction()
  const [dialog, setDialog] = useState(null)
  const [version, setVersion] = useState(0)

  if (!valid)
    return (
      <RouteNotice
        eyebrow="Not found"
        title="This account does not exist"
        description="The account link is invalid."
        to="/security/user-roles"
        actionLabel="Back to user roles"
      />
    )

  const canChange = !subject.isSelf
  const canAssign =
    canChange && can(SECURITY_ACTIONS.USER_ROLES_ASSIGN) && can(SECURITY_ACTIONS.ROLES_VIEW)
  const canRevoke = canChange && can(SECURITY_ACTIONS.USER_ROLES_REVOKE)
  const open = (next) => {
    action.setFeedback(null)
    setDialog(next)
  }
  const close = () => setDialog(null)
  const finish = (outcome) => {
    if (outcome.status === 'ignored') return
    close()
    assignments.reload()
    setVersion((value) => value + 1)
    return outcome
  }

  return (
    <AdminPage
      eyebrow="User roles"
      title={subject.label}
      description={subject.employeeNumber ? `Employee ${subject.employeeNumber}` : null}
      actions={
        <>
          {canAssign && (
            <button type="button" className="btn-primary" onClick={() => open({ type: 'assign' })}>
              <OrvexaIcon name="plus" className="size-4" /> Assign role
            </button>
          )}
          {subject.canViewAccount && (
            <Link className="btn-secondary" to={`/security/users/${userId}`}>
              Account
            </Link>
          )}
          <Link className="btn-secondary" to="/security/user-roles">
            <OrvexaIcon name="arrow-left" className="size-4" /> All accounts
          </Link>
        </>
      }
    >
      {!dialog && (
        <Feedback feedback={action.feedback} onDismiss={() => action.setFeedback(null)} />
      )}
      {subject.isSelf && (
        <p className="zrv-admin-note" role="note">
          This is your own account. Nobody can change their own roles.
        </p>
      )}
      <div className="zrv-admin-grid">
        <Panel title="Assigned roles" className="zrv-admin-grid__wide">
          <ResourceState
            resource={assignments}
            label="role assignments"
            loadingVariant="list"
            empty="No roles are assigned to this account."
          >
            {(data) => (
              <HorizontalTableScroll className="zrv-security-table-scroll">
                <table
                  className="ux-table zrv-admin-table zrv-security-table"
                  aria-busy={assignments.refreshing || undefined}
                >
                  <caption className="sr-only">Assigned roles</caption>
                  <thead>
                    <tr>
                      <th scope="col">Role</th>
                      <th scope="col">Assignment</th>
                      <th scope="col">Role status</th>
                      <th scope="col">Business units</th>
                      <th scope="col">Expires</th>
                      <th scope="col">Effective</th>
                      <th scope="col">
                        <span className="sr-only">Action</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.map((item) => (
                      <tr key={item.roleId}>
                        <td>
                          <b>{item.roleName || item.roleCode}</b>
                          <small className="zrv-admin-sub">
                            <code>{item.roleCode}</code>
                          </small>
                        </td>
                        <td>
                          <ActiveBadge
                            active={item.isActive}
                            activeLabel="Assigned"
                            inactiveLabel="Revoked"
                          />
                        </td>
                        <td>
                          <ActiveBadge active={item.roleActive} />
                        </td>
                        <td>{describeBusinessUnits(item.businessUnits)}</td>
                        <td>{item.expiresAt ? formatInstant(item.expiresAt) : 'No end date'}</td>
                        <td>{item.effective ? 'Yes' : 'No'}</td>
                        <td>
                          {canAssign && item.isActive && item.roleActive && (
                            <button
                              type="button"
                              className="zrv-admin-link"
                              onClick={() => open({ type: 'assign', role: item })}
                            >
                              Change<span className="sr-only"> {item.roleCode}</span>
                            </button>
                          )}{' '}
                          {canRevoke && item.isActive && (
                            <button
                              type="button"
                              className="zrv-admin-link"
                              onClick={() => open({ type: 'revoke', role: item })}
                            >
                              Revoke<span className="sr-only"> {item.roleCode}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </HorizontalTableScroll>
            )}
          </ResourceState>
        </Panel>
        <EffectivePermissions userId={userId} version={version} />
      </div>

      {dialog?.type === 'assign' && (
        <AssignRoleDialog
          userId={userId}
          subject={subject.label}
          current={dialog.role}
          action={action}
          onClose={close}
          onDone={finish}
          assignedIds={(assignments.data || [])
            .filter((item) => item.isActive)
            .map((item) => item.roleId)}
        />
      )}
      {dialog?.type === 'revoke' && (
        <ConfirmDialog
          danger
          title={`Revoke ${dialog.role.roleCode}?`}
          confirmLabel="Revoke role"
          pending={action.pending}
          feedback={action.feedback}
          onClose={close}
          description={`${subject.label} loses every permission held only through this role, immediately.`}
          onConfirm={async () =>
            finish(
              await action.run(
                () => securityAdminService.unassignUserRole(userId, dialog.role.roleId),
                {
                  success: (result) =>
                    result.changed
                      ? `${dialog.role.roleCode} revoked from ${subject.label}.`
                      : 'The role was already revoked; nothing changed.',
                },
              ),
            )
          }
        />
      )}
    </AdminPage>
  )
}
