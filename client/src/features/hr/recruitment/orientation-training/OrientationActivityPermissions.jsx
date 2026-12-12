import { useCallback, useEffect, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { SECURITY_ACTIONS } from '@/features/security-administration/securityActions.js'
import { securityAdminService } from '@/features/security-administration/securityAdminService.js'
import { STANDARD_ACTIONS } from '@/config/registry/actions.js'
import { SearchableLookup } from '../shared/components/RecruitmentInputs.jsx'
import {
  ORIENTATION_ACTIVITY_MODULE_CODE,
  ORIENTATION_ACTIVITY_RESOURCE_CODE,
  extractOrientationActivityCatalog,
  mapRoleOrientationPermissions,
  mapUserOrientationOverrides,
} from './orientationActivityPermissionsModel.js'

const RESOURCE_DESCRIPTION =
  'Department-head orientation activity queue, outcomes, rescheduling, and trainer delegation.'

export default function OrientationActivityPermissions({ permissions }) {
  const adminMfaOk = !permissions.adminMfaRequired || permissions.mfaVerified
  const canViewCatalog = adminMfaOk && permissions.can(SECURITY_ACTIONS.PERMISSION_CATALOG_VIEW)
  const canManageCatalog = adminMfaOk && permissions.can(SECURITY_ACTIONS.PERMISSION_CATALOG_MANAGE)
  const canViewRoles =
    adminMfaOk &&
    permissions.can(SECURITY_ACTIONS.ROLES_VIEW) &&
    permissions.can(SECURITY_ACTIONS.ROLE_PERMISSIONS_VIEW)
  const canGrantRole = adminMfaOk && permissions.can(SECURITY_ACTIONS.ROLE_PERMISSIONS_GRANT)
  const canRevokeRole = adminMfaOk && permissions.can(SECURITY_ACTIONS.ROLE_PERMISSIONS_REVOKE)
  const canViewOverrides =
    adminMfaOk &&
    permissions.can(SECURITY_ACTIONS.USER_ACCOUNTS_VIEW) &&
    permissions.can(SECURITY_ACTIONS.USER_PERMISSION_OVERRIDES_VIEW)
  const canGrantOverride =
    adminMfaOk && permissions.can(SECURITY_ACTIONS.USER_PERMISSION_OVERRIDES_GRANT)
  const canRevokeOverride =
    adminMfaOk && permissions.can(SECURITY_ACTIONS.USER_PERMISSION_OVERRIDES_REVOKE)

  const [catalogState, setCatalogState] = useState({
    status: canViewCatalog ? 'loading' : 'idle',
    summary: null,
    error: '',
  })
  const [rolesState, setRolesState] = useState({
    status: canViewRoles ? 'loading' : 'idle',
    items: [],
    error: '',
  })
  const [catalogReload, setCatalogReload] = useState(0)
  const [selectedRoleId, setSelectedRoleId] = useState('')
  const [rolePermsState, setRolePermsState] = useState({ status: 'idle', items: [], error: '' })
  const [rolePermsReload, setRolePermsReload] = useState(0)

  const [userSearch, setUserSearch] = useState('')
  const [usersState, setUsersState] = useState({ status: 'idle', items: [], error: '' })
  const [selectedUserId, setSelectedUserId] = useState('')
  const [userAccessState, setUserAccessState] = useState({
    status: 'idle',
    overrides: [],
    effective: null,
    error: '',
  })
  const [userAccessReload, setUserAccessReload] = useState(0)
  const [justification, setJustification] = useState(
    'Updated from Orientation Activities permissions',
  )

  const [busyKey, setBusyKey] = useState('')
  const [feedback, setFeedback] = useState(null)

  const reloadCatalog = useCallback(() => {
    if (!canViewCatalog) return
    setCatalogState((current) => ({ ...current, status: 'loading', error: '' }))
    setCatalogReload((n) => n + 1)
  }, [canViewCatalog])

  const reloadRoles = useCallback(() => {
    if (!canViewRoles) return
    setRolesState((current) => ({ ...current, status: 'loading', error: '' }))
    setCatalogReload((n) => n + 1)
  }, [canViewRoles])

  const reloadRolePerms = useCallback(() => {
    if (!canViewRoles || !selectedRoleId) return
    setRolePermsState((current) => ({ ...current, status: 'loading', error: '' }))
    setRolePermsReload((n) => n + 1)
  }, [canViewRoles, selectedRoleId])

  const reloadUserAccess = useCallback(() => {
    if (!canViewOverrides || !selectedUserId) return
    setUserAccessState((current) => ({ ...current, status: 'loading', error: '' }))
    setUserAccessReload((n) => n + 1)
  }, [canViewOverrides, selectedUserId])

  useEffect(() => {
    const controller = new AbortController()
    if (canViewCatalog) {
      securityAdminService
        .getCatalog({ signal: controller.signal })
        .then((catalog) => {
          if (!controller.signal.aborted) {
            setCatalogState({
              status: 'ready',
              summary: extractOrientationActivityCatalog(catalog),
              error: '',
            })
          }
        })
        .catch((problem) => {
          if (!controller.signal.aborted) {
            setCatalogState({
              status: 'error',
              summary: null,
              error:
                problem?.message || 'Could not load Security Administration permission catalog.',
            })
          }
        })
    }
    if (canViewRoles) {
      securityAdminService
        .listAllRoles({ signal: controller.signal })
        .then((result) => {
          if (!controller.signal.aborted) {
            setRolesState({ status: 'ready', items: result.items, error: '' })
          }
        })
        .catch((problem) => {
          if (!controller.signal.aborted) {
            setRolesState({
              status: 'error',
              items: [],
              error: problem?.message || 'Could not load roles from Security Administration.',
            })
          }
        })
    }
    return () => controller.abort()
  }, [canViewCatalog, canViewRoles, catalogReload])

  useEffect(() => {
    if (!canViewRoles || !selectedRoleId) return undefined
    const controller = new AbortController()
    securityAdminService
      .listRolePermissions(selectedRoleId, { signal: controller.signal })
      .then((items) => {
        if (!controller.signal.aborted) setRolePermsState({ status: 'ready', items, error: '' })
      })
      .catch((problem) => {
        if (!controller.signal.aborted) {
          setRolePermsState({
            status: 'error',
            items: [],
            error: problem?.message || 'Could not load permissions for this role.',
          })
        }
      })
    return () => controller.abort()
  }, [canViewRoles, selectedRoleId, rolePermsReload])

  useEffect(() => {
    if (!canViewOverrides || !selectedUserId) return undefined
    const controller = new AbortController()
    Promise.all([
      securityAdminService.listUserOverrides(selectedUserId, { signal: controller.signal }),
      securityAdminService.getUserEffectivePermissions(selectedUserId, {
        signal: controller.signal,
      }),
    ])
      .then(([overrides, effective]) => {
        if (!controller.signal.aborted) {
          setUserAccessState({ status: 'ready', overrides, effective, error: '' })
        }
      })
      .catch((problem) => {
        if (!controller.signal.aborted) {
          setUserAccessState({
            status: 'error',
            overrides: [],
            effective: null,
            error: problem?.message || 'Could not load user permission overrides.',
          })
        }
      })
    return () => controller.abort()
  }, [canViewOverrides, selectedUserId, userAccessReload])

  const loadCatalog = reloadCatalog
  const loadRoles = reloadRoles
  const loadRolePermissions = reloadRolePerms
  const loadUserAccess = reloadUserAccess

  const syncMissingPermissions = async () => {
    if (!catalogState.summary || busyKey) return
    setBusyKey('sync')
    setFeedback(null)
    try {
      let moduleId = catalogState.summary.hrModule?.moduleId
      if (!moduleId) {
        const createdModule = await securityAdminService.createModule({
          moduleCode: ORIENTATION_ACTIVITY_MODULE_CODE,
          moduleName: 'Human Resources',
          description: 'HR recruitment, onboarding, and employee services permissions.',
          displayOrder: 0,
        })
        moduleId = createdModule.moduleId
      }
      let resourceId = catalogState.summary.resource?.resourceId
      if (!resourceId) {
        const createdResource = await securityAdminService.createResource(moduleId, {
          resourceCode: ORIENTATION_ACTIVITY_RESOURCE_CODE,
          resourceName: 'Orientation Activities',
          description: RESOURCE_DESCRIPTION,
        })
        resourceId = createdResource.resourceId
      }
      for (const action of catalogState.summary.missingActions) {
        await securityAdminService.createPermission(resourceId, {
          actionCode: action.actionCode,
          description:
            STANDARD_ACTIONS[action.actionCode]?.description || `${action.actionCode} permission`,
        })
      }
      await loadCatalog()
      permissions.reload()
      setFeedback({
        tone: 'success',
        message: 'Orientation Activities permissions registered in Security Administration.',
      })
    } catch (problem) {
      setFeedback({
        tone: 'error',
        message: problem?.message || 'Could not register permissions in Security Administration.',
      })
    } finally {
      setBusyKey('')
    }
  }

  const toggleCatalogPermission = async (action) => {
    if (!action.permissionId || busyKey) return
    setBusyKey(`catalog-perm:${action.permissionId}`)
    setFeedback(null)
    try {
      await securityAdminService.setCatalogActive(
        'permission',
        action.permissionId,
        !action.isActive,
      )
      await loadCatalog()
      permissions.reload()
      setFeedback({
        tone: 'success',
        message: `${action.key} marked ${action.isActive ? 'inactive' : 'active'}.`,
      })
    } catch (problem) {
      setFeedback({
        tone: 'error',
        message: problem?.message || 'Could not update permission status.',
      })
    } finally {
      setBusyKey('')
    }
  }

  const toggleRoleGrant = async (entry) => {
    if (!selectedRoleId || !entry.permissionId || busyKey) return
    setBusyKey(`role:${entry.permissionId}`)
    setFeedback(null)
    try {
      if (entry.granted) {
        await securityAdminService.revokeRolePermission(selectedRoleId, entry.permissionId)
      } else {
        await securityAdminService.grantRolePermission(selectedRoleId, entry.permissionId)
      }
      await loadRolePermissions(selectedRoleId)
      permissions.reload()
      setFeedback({
        tone: 'success',
        message: `${entry.granted ? 'Revoked' : 'Granted'} ${entry.key} on selected role.`,
      })
    } catch (problem) {
      setFeedback({
        tone: 'error',
        message: problem?.message || 'Could not update role permission.',
      })
    } finally {
      setBusyKey('')
    }
  }

  const searchUsers = async (event) => {
    event.preventDefault()
    if (!canViewOverrides || busyKey) return
    setUsersState((current) => ({ ...current, status: 'loading', error: '' }))
    try {
      const page = await securityAdminService.listUsers({ search: userSearch.trim(), limit: 20 })
      setUsersState({ status: 'ready', items: page.items, error: '' })
    } catch (problem) {
      setUsersState({
        status: 'error',
        items: [],
        error: problem?.message || 'Could not search user accounts.',
      })
    }
  }

  const applyOverride = async (entry, effect) => {
    if (!selectedUserId || !entry.permissionId || busyKey) return
    const reason = justification.trim()
    if (!reason || reason.length < 3) {
      setFeedback({
        tone: 'error',
        message: 'Enter a justification of at least 3 characters before changing a user override.',
      })
      return
    }
    setBusyKey(`user:${entry.permissionId}:${effect}`)
    setFeedback(null)
    try {
      await securityAdminService.setUserOverride(selectedUserId, entry.permissionId, {
        effect,
        justification: reason,
      })
      await loadUserAccess(selectedUserId)
      permissions.reload()
      setFeedback({
        tone: 'success',
        message: `${effect === 'ALLOW' ? 'Allowed' : 'Denied'} ${entry.key} for user.`,
      })
    } catch (problem) {
      setFeedback({
        tone: 'error',
        message: problem?.message || 'Could not save user permission override.',
      })
    } finally {
      setBusyKey('')
    }
  }

  const clearOverride = async (entry) => {
    if (!selectedUserId || !entry.permissionId || busyKey) return
    setBusyKey(`user:${entry.permissionId}:REVOKE`)
    setFeedback(null)
    try {
      await securityAdminService.revokeUserOverride(selectedUserId, entry.permissionId)
      await loadUserAccess(selectedUserId)
      permissions.reload()
      setFeedback({
        tone: 'success',
        message: `Removed override for ${entry.key}.`,
      })
    } catch (problem) {
      setFeedback({
        tone: 'error',
        message: problem?.message || 'Could not remove user permission override.',
      })
    } finally {
      setBusyKey('')
    }
  }

  const actions = catalogState.summary?.actions ?? []
  const roleEntries = mapRoleOrientationPermissions(actions, rolePermsState.items)
  const userEntries = mapUserOrientationOverrides(
    actions,
    userAccessState.overrides,
    userAccessState.effective,
  )

  return (
    <div className="zrv-oa-permissions">
      <div className="zrv-oa-permissions__banner">
        <div>
          <h3>Security Administration Permissions</h3>
          <p>
            Permissions for <strong>HR.ORIENTATION_ACTIVITIES</strong> are fetched from and managed
            through Security Administration.
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary zrv-oa-button"
          onClick={() => {
            loadCatalog()
            loadRoles()
            permissions.reload()
          }}
          disabled={Boolean(busyKey)}
        >
          <OrvexaIcon name="refresh-cw" size={15} />
          Refresh
        </button>
      </div>

      {feedback && (
        <p
          className={`zrv-oa-permissions__feedback zrv-oa-permissions__feedback--${feedback.tone}`}
          role={feedback.tone === 'error' ? 'alert' : 'status'}
        >
          {feedback.message}
        </p>
      )}

      {canViewCatalog && (
        <section className="zrv-oa-permissions__panel" aria-label="Permission catalog">
          <div className="zrv-oa-permissions__head">
            <div>
              <h4>Permission catalog status</h4>
              <p>Actions defined under HR.ORIENTATION_ACTIVITIES in Security Administration.</p>
            </div>
            {canManageCatalog &&
              catalogState.status === 'ready' &&
              (!catalogState.summary?.resource ||
                catalogState.summary.missingActions.length > 0) && (
                <button
                  type="button"
                  className="btn-primary zrv-oa-button"
                  onClick={syncMissingPermissions}
                  disabled={Boolean(busyKey)}
                >
                  {busyKey === 'sync' ? 'Syncing…' : 'Register missing permissions'}
                </button>
              )}
          </div>

          {catalogState.status === 'loading' && (
            <p className="zrv-oa-permissions__muted">Loading permission catalog…</p>
          )}
          {catalogState.status === 'error' && (
            <p className="zrv-oa-card__error" role="alert">
              {catalogState.error}
            </p>
          )}
          {catalogState.status === 'ready' && (
            <div className="zrv-oa-permissions__grid">
              {actions.map((action) => (
                <article key={action.actionCode} className="zrv-oa-perm-item">
                  <div className="zrv-oa-perm-item__copy">
                    <strong>{action.name}</strong>
                    <code>{action.key}</code>
                    <p>{action.description}</p>
                  </div>
                  <div className="zrv-oa-perm-item__meta">
                    <span
                      className={`zrv-oa-badge ${
                        !action.registered
                          ? 'zrv-oa-badge--pending'
                          : action.isActive
                            ? 'zrv-oa-badge--completed'
                            : 'zrv-oa-badge--not_completed'
                      }`}
                    >
                      {!action.registered
                        ? 'Not registered'
                        : action.isActive
                          ? 'Active'
                          : 'Inactive'}
                    </span>
                    {canManageCatalog && action.registered && (
                      <button
                        type="button"
                        className="btn-secondary zrv-oa-button"
                        onClick={() => toggleCatalogPermission(action)}
                        disabled={Boolean(busyKey)}
                      >
                        {action.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {canViewRoles && (
        <section className="zrv-oa-permissions__panel" aria-label="Role permissions">
          <div className="zrv-oa-permissions__head">
            <div>
              <h4>Manage role permissions</h4>
              <p>Select a role to grant or revoke Orientation Activities actions.</p>
            </div>
          </div>
          {rolesState.status === 'error' && (
            <p className="zrv-oa-card__error" role="alert">
              {rolesState.error}
            </p>
          )}
          <div className="zrv-oa-delegate__picker">
            <label htmlFor="oa-role-lookup" className="zrv-oa-card__label">
              Role
              <span>{rolesState.items.length} available</span>
            </label>
            <SearchableLookup
              id="oa-role-lookup"
              value={selectedRoleId}
              options={rolesState.items.map((role) => ({
                code: role.roleId,
                name: role.roleName,
                description: role.roleCode,
              }))}
              loading={rolesState.status === 'loading'}
              loadingLabel="Loading roles…"
              placeholder="Search or choose a role…"
              noResults="No matching roles"
              onChange={(option) => setSelectedRoleId(option.code)}
              onClear={() => setSelectedRoleId('')}
            />
          </div>

          {selectedRoleId && (
            <>
              {rolePermsState.status === 'loading' && (
                <p className="zrv-oa-permissions__muted">Loading role permissions…</p>
              )}
              {rolePermsState.status === 'error' && (
                <p className="zrv-oa-card__error" role="alert">
                  {rolePermsState.error}
                </p>
              )}
              {rolePermsState.status === 'ready' && (
                <div className="zrv-oa-permissions__list">
                  {roleEntries.map((entry) => {
                    const canToggle = entry.granted ? canRevokeRole : canGrantRole
                    return (
                      <div key={entry.actionCode} className="zrv-oa-permissions__row">
                        <div>
                          <strong>{entry.name}</strong>
                          <span>{entry.key}</span>
                        </div>
                        <div className="zrv-oa-permissions__row-actions">
                          <span
                            className={`zrv-oa-badge ${
                              entry.granted ? 'zrv-oa-badge--completed' : 'zrv-oa-badge--pending'
                            }`}
                          >
                            {entry.granted ? 'Granted' : 'Not granted'}
                          </span>
                          {canToggle && (
                            <button
                              type="button"
                              className={
                                entry.granted
                                  ? 'btn-secondary zrv-oa-button'
                                  : 'btn-primary zrv-oa-button'
                              }
                              onClick={() => toggleRoleGrant(entry)}
                              disabled={Boolean(busyKey) || !entry.grantable}
                            >
                              {entry.granted ? 'Revoke' : 'Grant'}
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {canViewOverrides && (
        <section className="zrv-oa-permissions__panel" aria-label="User permission overrides">
          <div className="zrv-oa-permissions__head">
            <div>
              <h4>User permission overrides</h4>
              <p>Inspect or override Orientation Activities permissions for a specific user.</p>
            </div>
          </div>

          <form className="zrv-oa-permissions__search" onSubmit={searchUsers}>
            <input
              type="search"
              className="zrv-oa-permissions__input"
              placeholder="Search user by name, username, or employee #"
              value={userSearch}
              onChange={(event) => setUserSearch(event.target.value)}
            />
            <button
              type="submit"
              className="btn-secondary zrv-oa-button"
              disabled={Boolean(busyKey)}
            >
              {usersState.status === 'loading' ? 'Searching…' : 'Find user'}
            </button>
          </form>

          {usersState.status === 'error' && (
            <p className="zrv-oa-card__error" role="alert">
              {usersState.error}
            </p>
          )}
          {usersState.status === 'ready' && (
            <div className="zrv-oa-delegate__picker">
              <label htmlFor="oa-user-lookup" className="zrv-oa-card__label">
                User account
                <span>{usersState.items.length} matches</span>
              </label>
              <SearchableLookup
                id="oa-user-lookup"
                value={selectedUserId}
                options={usersState.items.map((user) => ({
                  code: user.userId,
                  name: `${user.fullName} (#${user.employeeNumber})`,
                  description: user.username,
                }))}
                placeholder="Choose a user…"
                noResults="No matching users"
                onChange={(option) => setSelectedUserId(option.code)}
                onClear={() => setSelectedUserId('')}
              />
            </div>
          )}

          {selectedUserId && (
            <>
              <label htmlFor="oa-override-reason" className="zrv-oa-card__label">
                Override justification
                <span>Required by Security Administration audit</span>
              </label>
              <input
                id="oa-override-reason"
                type="text"
                className="zrv-oa-permissions__input"
                maxLength={500}
                value={justification}
                onChange={(event) => setJustification(event.target.value)}
                disabled={Boolean(busyKey)}
              />
              {userAccessState.status === 'loading' && (
                <p className="zrv-oa-permissions__muted">Loading user permissions…</p>
              )}
              {userAccessState.status === 'error' && (
                <p className="zrv-oa-card__error" role="alert">
                  {userAccessState.error}
                </p>
              )}
              {userAccessState.status === 'ready' && (
                <div className="zrv-oa-permissions__list">
                  {userEntries.map((entry) => (
                    <div key={entry.actionCode} className="zrv-oa-permissions__row">
                      <div>
                        <strong>{entry.name}</strong>
                        <span>
                          Effective: {entry.effective ? 'Allowed' : 'Denied'}
                          {entry.viaRole ? ' (role)' : ''}
                          {entry.overrideEffect ? ` · Override: ${entry.overrideEffect}` : ''}
                        </span>
                      </div>
                      <div className="zrv-oa-permissions__row-actions">
                        {canGrantOverride && (
                          <>
                            <button
                              type="button"
                              className="btn-primary zrv-oa-button"
                              onClick={() => applyOverride(entry, 'ALLOW')}
                              disabled={
                                Boolean(busyKey) ||
                                !entry.registered ||
                                entry.overrideEffect === 'ALLOW'
                              }
                            >
                              Allow
                            </button>
                            <button
                              type="button"
                              className="btn-secondary zrv-oa-button zrv-oa-button--not-completed"
                              onClick={() => applyOverride(entry, 'DENY')}
                              disabled={
                                Boolean(busyKey) ||
                                !entry.registered ||
                                entry.overrideEffect === 'DENY'
                              }
                            >
                              Deny
                            </button>
                          </>
                        )}
                        {canRevokeOverride && entry.overrideEffect && (
                          <button
                            type="button"
                            className="btn-secondary zrv-oa-button"
                            onClick={() => clearOverride(entry)}
                            disabled={Boolean(busyKey)}
                          >
                            Clear override
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  )
}
