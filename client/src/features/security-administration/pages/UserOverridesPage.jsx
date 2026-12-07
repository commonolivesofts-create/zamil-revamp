import { useState } from 'react'
import { Link, useParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import HorizontalTableScroll from '@/components/ui/HorizontalTableScroll.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import RouteNotice from '@/pages/RouteNotice.jsx'
import { checkJustification, fieldProps, readFutureInstant } from '../adminForms.js'
import { formatInstant } from '../adminFeedback.js'
import { isRecordId, permissionLabel } from '../adminModel.js'
import { SECURITY_ACTIONS } from '../securityActions.js'
import { securityAdminService } from '../securityAdminService.js'
import useAccountSubject from '../useAccountSubject.js'
import { useAdminAction, useResource } from '../useAdminData.js'
import {
  ActiveBadge,
  AdminPage,
  Badge,
  ConfirmDialog,
  Dialog,
  DialogActions,
  Feedback,
  Field,
  Panel,
  ResourceState,
} from '../components/AdminUi.jsx'
import EffectivePermissions from '../components/EffectivePermissions.jsx'
import PermissionPicker from '../components/PermissionPicker.jsx'

// Setting an override for a permission that already has one replaces that
// record (effect, justification and expiry) on the server.
function OverrideDialog({ userId, subject, action, onClose, onDone }) {
  const [choices, setChoices] = useState([])
  const [effect, setEffect] = useState('DENY')
  const [justification, setJustification] = useState('')
  const [expiry, setExpiry] = useState('')
  const [errors, setErrors] = useState({})
  const [batchNotice, setBatchNotice] = useState(null)

  const toggleChoice = (item) => {
    setChoices((current) =>
      current.some((choice) => choice.permissionId === item.permissionId)
        ? current.filter((choice) => choice.permissionId !== item.permissionId)
        : [...current, item],
    )
    setErrors((current) => ({ ...current, permission: null, batch: null }))
    setBatchNotice(null)
  }

  const submit = async (event) => {
    event.preventDefault()
    const expiresAt = readFutureInstant(expiry)
    const next = {
      permission: choices.length ? null : 'Choose at least one permission.',
      justification: checkJustification(justification),
      expiry: expiresAt.error,
    }
    setErrors(next)
    if (Object.values(next).some(Boolean)) return
    const outcome = await action.run(
      async () => {
        const results = await Promise.allSettled(
          choices.map((choice) =>
            securityAdminService.setUserOverride(userId, choice.permissionId, {
              effect,
              justification: justification.trim() || null,
              expiresAt: expiresAt.value,
            }),
          ),
        )
        return {
          succeeded: choices.filter((_, index) => results[index].status === 'fulfilled'),
          failed: choices
            .map((choice, index) => ({ choice, result: results[index] }))
            .filter(({ result }) => result.status === 'rejected')
            .map(({ choice, result }) => ({
              ...choice,
              reason: result.reason?.message || 'The override could not be saved.',
            })),
        }
      },
      {
        success: ({ succeeded, failed }) =>
          failed.length
            ? `${succeeded.length} of ${choices.length} overrides saved; ${failed.length} need attention.`
            : `${effect === 'ALLOW' ? 'Allowed' : 'Denied'} ${succeeded.length} permission${succeeded.length === 1 ? '' : 's'} for ${subject}.`,
      },
    )
    if (outcome.status !== 'success') {
      onDone(outcome)
      return
    }
    const { succeeded, failed } = outcome.value
    if (!failed.length) {
      onDone(outcome)
      return
    }
    setChoices(
      failed.map(({ permissionId, key, description }) => ({ permissionId, key, description })),
    )
    setBatchNotice(
      `${succeeded.length} saved. Select the remaining ${failed.length} permission${failed.length === 1 ? '' : 's'} and retry.`,
    )
    setErrors((current) => ({
      ...current,
      batch: failed.map(({ key, reason }) => `${key}: ${reason}`).join('\n'),
    }))
    onDone({ ...outcome, status: 'partial' })
  }

  return (
    <Dialog
      title={`Add an override for ${subject}`}
      description="An override applies to this account only. DENY always wins over any role grant; ALLOW adds a permission you hold yourself."
      onClose={onClose}
      busy={action.pending}
      wide
    >
      <form onSubmit={submit} noValidate className="zrv-admin-form">
        <PermissionPicker
          selectedIds={choices.map((choice) => choice.permissionId)}
          onToggle={toggleChoice}
          disabled={action.pending}
        />
        {errors.permission && (
          <p className="zrv-auth-field-error" role="alert">
            {errors.permission}
          </p>
        )}
        {choices.length > 0 && (
          <p className="zrv-admin-note" role="note">
            {choices.length} permission{choices.length === 1 ? '' : 's'} selected. Existing active
            overrides will be replaced.
          </p>
        )}
        {errors.batch && (
          <p className="zrv-auth-field-error" role="alert" style={{ whiteSpace: 'pre-line' }}>
            {batchNotice} {errors.batch}
          </p>
        )}
        <fieldset className="zrv-admin-choices zrv-admin-choices--inline">
          <legend>Effect</legend>
          {['DENY', 'ALLOW'].map((value) => (
            <label key={value} htmlFor={`effect-${value}`} className="zrv-admin-choice">
              <input
                id={`effect-${value}`}
                type="radio"
                name="override-effect"
                value={value}
                checked={effect === value}
                onChange={() => setEffect(value)}
                disabled={action.pending}
              />
              <span>
                <b>{value}</b>
                <small className="zrv-admin-sub">
                  {value === 'DENY'
                    ? 'Remove this permission even if a role grants it'
                    : 'Grant this permission directly'}
                </small>
              </span>
            </label>
          ))}
        </fieldset>
        <Field
          id="override-justification"
          label="Justification (optional)"
          hint="Add a short reason if you want to record one with this override."
          error={errors.justification}
        >
          <textarea
            {...fieldProps('override-justification', { hint: true, error: errors.justification })}
            className="ux-textarea"
            rows={3}
            maxLength={500}
            value={justification}
            onChange={(event) => setJustification(event.target.value)}
            disabled={action.pending}
          />
        </Field>
        <Field id="override-expiry" label="Expires (optional)" error={errors.expiry}>
          <input
            {...fieldProps('override-expiry', { error: errors.expiry })}
            className="ux-input"
            type="datetime-local"
            value={expiry}
            onChange={(event) => setExpiry(event.target.value)}
            disabled={action.pending}
          />
        </Field>
        <Feedback feedback={action.feedback?.kind === 'success' ? null : action.feedback} />
        <DialogActions
          submit
          onCancel={onClose}
          pending={action.pending}
          confirmLabel={
            choices.length
              ? `${effect} ${choices.length} permission${choices.length === 1 ? '' : 's'}`
              : 'Save overrides'
          }
          pendingLabel="Saving…"
        />
      </form>
    </Dialog>
  )
}

// Direct permission overrides of one account (USER_PERMISSION_OVERRIDES).
// The override records are shown separately from the account's effective
// access, which only the server resolves (USER_ROLES:VIEW).
export default function UserOverridesPage() {
  const { userId } = useParams()
  const valid = isRecordId(userId)
  const { can } = usePermissions()
  const subject = useAccountSubject(valid ? userId : null)
  const overrides = useResource(valid ? `overrides:${userId}` : null, (signal) =>
    securityAdminService.listUserOverrides(userId, { signal }),
  )
  const action = useAdminAction()
  const [dialog, setDialog] = useState(null)
  const [showInactive, setShowInactive] = useState(false)
  const [version, setVersion] = useState(0)

  if (!valid)
    return (
      <RouteNotice
        eyebrow="Not found"
        title="This account does not exist"
        description="The account link is invalid."
        to="/security/permission-overrides"
        actionLabel="Back to permission overrides"
      />
    )

  const canGrant =
    !subject.isSelf &&
    can(SECURITY_ACTIONS.USER_PERMISSION_OVERRIDES_GRANT) &&
    can(SECURITY_ACTIONS.PERMISSION_CATALOG_VIEW)
  const canRevoke = !subject.isSelf && can(SECURITY_ACTIONS.USER_PERMISSION_OVERRIDES_REVOKE)
  const open = (next) => {
    action.setFeedback(null)
    setDialog(next)
  }
  const close = () => setDialog(null)
  const finish = (outcome) => {
    if (outcome.status === 'ignored') return
    if (outcome.status === 'success') close()
    overrides.reload()
    setVersion((value) => value + 1)
  }

  return (
    <AdminPage
      eyebrow="Permission overrides"
      title={subject.label}
      description={subject.employeeNumber ? `Employee ${subject.employeeNumber}` : null}
      actions={
        <>
          {canGrant && (
            <button type="button" className="btn-primary" onClick={() => open({ type: 'set' })}>
              <OrvexaIcon name="plus" className="size-4" /> Add override
            </button>
          )}
          {subject.canViewAccount && (
            <Link className="btn-secondary" to={`/security/users/${userId}`}>
              Account
            </Link>
          )}
          <Link className="btn-secondary" to="/security/permission-overrides">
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
          This is your own account. Nobody can change their own overrides.
        </p>
      )}
      <div className="zrv-admin-grid">
        <Panel
          title="Override records"
          description="Assigned directly to this account. A record only changes access while it is active and not expired."
          className="zrv-admin-grid__wide"
        >
          <label className="zrv-admin-check">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(event) => setShowInactive(event.target.checked)}
            />{' '}
            Show revoked overrides
          </label>
          <ResourceState
            resource={overrides}
            label="overrides"
            loadingVariant="list"
            empty={
              showInactive
                ? 'This account has no overrides.'
                : 'This account has no active overrides.'
            }
            isEmpty={(data) => !data.some((item) => showInactive || item.isActive)}
          >
            {(data) => (
              <HorizontalTableScroll className="zrv-security-table-scroll">
                <table
                  className="ux-table zrv-admin-table zrv-security-table"
                  aria-busy={overrides.refreshing || undefined}
                >
                  <caption className="sr-only">Override records</caption>
                  <thead>
                    <tr>
                      <th scope="col">Permission</th>
                      <th scope="col">Effect</th>
                      <th scope="col">Justification</th>
                      <th scope="col">Status</th>
                      <th scope="col">Expires</th>
                      <th scope="col">
                        <span className="sr-only">Action</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data
                      .filter((item) => showInactive || item.isActive)
                      .map((item) => (
                        <tr key={item.permissionId}>
                          <td>
                            <code>{permissionLabel(item)}</code>
                          </td>
                          <td>
                            <Badge>{item.effect}</Badge>
                          </td>
                          <td className="zrv-admin-wrap">{item.justification || '—'}</td>
                          <td>
                            <ActiveBadge active={item.isActive} inactiveLabel="Revoked" />
                          </td>
                          <td>{item.expiresAt ? formatInstant(item.expiresAt) : 'No end date'}</td>
                          <td>
                            {canRevoke && item.isActive && (
                              <button
                                type="button"
                                className="zrv-admin-link"
                                onClick={() => open({ type: 'revoke', override: item })}
                              >
                                Revoke<span className="sr-only"> {permissionLabel(item)}</span>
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
        {can(SECURITY_ACTIONS.USER_ROLES_VIEW) ? (
          <EffectivePermissions userId={userId} version={version} />
        ) : (
          <Panel title="Effective access" className="zrv-admin-grid__wide">
            <p className="zrv-admin-state">
              Viewing an account's effective access requires the User roles view permission.
            </p>
          </Panel>
        )}
      </div>

      {dialog?.type === 'set' && (
        <OverrideDialog
          userId={userId}
          subject={subject.label}
          action={action}
          onClose={close}
          onDone={finish}
        />
      )}
      {dialog?.type === 'revoke' && (
        <ConfirmDialog
          danger
          title="Revoke this override?"
          confirmLabel="Revoke override"
          pending={action.pending}
          feedback={action.feedback}
          onClose={close}
          description={
            dialog.override.effect === 'DENY'
              ? `Removing this DENY restores ${permissionLabel(dialog.override)} if a role grants it.`
              : `${subject.label} loses ${permissionLabel(dialog.override)} unless a role grants it.`
          }
          onConfirm={async () =>
            finish(
              await action.run(
                () => securityAdminService.revokeUserOverride(userId, dialog.override.permissionId),
                {
                  success: (result) =>
                    result.changed
                      ? `Override for ${permissionLabel(dialog.override)} revoked.`
                      : 'The override was already revoked; nothing changed.',
                },
              ),
            )
          }
        />
      )}
    </AdminPage>
  )
}
