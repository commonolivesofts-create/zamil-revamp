import { STANDARD_ACTIONS } from '../../../../config/registry/actions.js'

export const ORIENTATION_ACTIVITY_MODULE_CODE = 'HR'
export const ORIENTATION_ACTIVITY_RESOURCE_CODE = 'ORIENTATION_ACTIVITIES'
export const ORIENTATION_ACTIVITY_ACTIONS = Object.freeze([
  'VIEW',
  'COMPLETE',
  'SCHEDULE',
  'ASSIGN',
])

export function extractOrientationActivityCatalog(catalog) {
  const modules = Array.isArray(catalog) ? catalog : []
  const hrModule =
    modules.find((item) => item.moduleCode === ORIENTATION_ACTIVITY_MODULE_CODE) ?? null
  const resource =
    hrModule?.resources?.find((item) => item.resourceCode === ORIENTATION_ACTIVITY_RESOURCE_CODE) ??
    null
  const byAction = new Map(
    (resource?.permissions ?? []).map((permission) => [permission.actionCode, permission]),
  )

  const actions = ORIENTATION_ACTIVITY_ACTIONS.map((actionCode) => {
    const entry = byAction.get(actionCode) ?? null
    const meta = STANDARD_ACTIONS[actionCode]
    return Object.freeze({
      actionCode,
      key: `${ORIENTATION_ACTIVITY_MODULE_CODE}.${ORIENTATION_ACTIVITY_RESOURCE_CODE}:${actionCode}`,
      name: meta?.name ?? actionCode,
      description: entry?.description || meta?.description || '',
      registered: Boolean(entry),
      permissionId: entry?.permissionId ?? null,
      isActive: entry ? Boolean(entry.isActive) : false,
    })
  })

  const missingActions = actions.filter((item) => !item.registered)
  return Object.freeze({
    hrModule,
    resource,
    actions: Object.freeze(actions),
    missingActions: Object.freeze(missingActions),
    grantable: Boolean(hrModule?.isActive && resource?.isActive),
  })
}

export function mapRoleOrientationPermissions(actions, rolePermissions) {
  const grantedIds = new Set(
    (Array.isArray(rolePermissions) ? rolePermissions : []).map((item) =>
      String(item.permissionId),
    ),
  )
  return Object.freeze(
    actions.map((action) =>
      Object.freeze({
        ...action,
        granted: Boolean(action.permissionId && grantedIds.has(String(action.permissionId))),
        grantable: Boolean(action.registered && action.isActive),
      }),
    ),
  )
}

export function mapUserOrientationOverrides(actions, overrides, effectivePermissions) {
  const overrideById = new Map(
    (Array.isArray(overrides) ? overrides : []).map((item) => [String(item.permissionId), item]),
  )
  const effectiveByAction = new Map(
    (effectivePermissions?.permissions ?? [])
      .filter(
        (item) =>
          item.moduleCode === ORIENTATION_ACTIVITY_MODULE_CODE &&
          item.resourceCode === ORIENTATION_ACTIVITY_RESOURCE_CODE,
      )
      .map((item) => [item.actionCode, item]),
  )

  return Object.freeze(
    actions.map((action) => {
      const override = action.permissionId ? overrideById.get(String(action.permissionId)) : null
      const effective = effectiveByAction.get(action.actionCode) ?? null
      return Object.freeze({
        ...action,
        overrideEffect: override?.effect ?? null,
        overrideJustification: override?.justification ?? '',
        effective: Boolean(effective),
        viaRole: Boolean(effective?.viaRole),
        viaOverride: Boolean(effective?.viaOverride),
      })
    }),
  )
}
