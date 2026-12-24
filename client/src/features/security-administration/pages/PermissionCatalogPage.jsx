import { useMemo, useState } from 'react'
import '@/styles/security-permission-catalog.css'

import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import HorizontalTableScroll from '@/components/ui/HorizontalTableScroll.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import GlobalErrorScreen from '@/components/feedback/GlobalErrorScreen.jsx'
import { isGlobalDataLoadFailure } from '@/services/api/apiClient.js'

import { fieldProps } from '../adminForms.js'
import { filterCatalog, flattenCatalog } from '../adminModel.js'

import {
  catalogMayBeIncomplete,
  defaultActionDescription,
  existingActions,
  isCodeOwnedResource,
} from '../catalogActions.js'

import { SECURITY_ACTIONS, SECURITY_MODULE_CODE } from '../securityActions.js'

import { securityAdminService } from '../securityAdminService.js'
import { useAdminAction, useResource } from '../useAdminData.js'

import {
  ActiveBadge,
  AdminPage,
  ConfirmDialog,
  Feedback,
  ResourceState,
  SecurityStatCard,
} from '../components/AdminUi.jsx'

import CatalogFormDialog from '../components/CatalogFormDialog.jsx'
import EmptyState from '@/components/feedback/EmptyState.jsx'

const ENTITY_LABELS = Object.freeze({
  module: 'module',
  resource: 'resource',
  permission: 'action',
})

const SUMMARY_CARDS = Object.freeze([
  {
    id: 'permissions',
    title: 'Total Permissions',
    icon: 'key-round',
    tone: 'good',
  },
  {
    id: 'modules',
    title: 'Total Modules',
    icon: 'boxes',
    tone: 'good',
  },
  {
    id: 'active',
    title: 'Active Permissions',
    icon: 'shield-check',
    tone: 'good',
  },
  {
    id: 'inactive',
    title: 'Inactive Permissions',
    icon: 'shield-alert',
    tone: 'amber',
  },
])

function getCatalogStatistics(data) {
  if (!Array.isArray(data)) {
    return null
  }

  const permissions = flattenCatalog(data)

  const active = data.reduce(
    (count, module) =>
      count +
      module.resources.reduce(
        (resourceCount, resource) =>
          resourceCount +
          resource.permissions.filter(
            (permission) => module.isActive && resource.isActive && permission.isActive,
          ).length,
        0,
      ),
    0,
  )

  return {
    permissions: permissions.length,
    modules: data.length,
    active,
    inactive: permissions.length - active,
  }
}

function collectCatalogEntries(data = []) {
  return data.flatMap((module) => [
    {
      entity: 'module',
      id: module.moduleId,
      isActive: module.isActive,
      effectiveActive: module.isActive,
      moduleCode: module.moduleCode,
      label: module.moduleCode,
    },
    ...module.resources.flatMap((resource) => [
      {
        entity: 'resource',
        id: resource.resourceId,
        isActive: resource.isActive,
        effectiveActive: module.isActive && resource.isActive,
        moduleCode: module.moduleCode,
        label: `${module.moduleCode}.${resource.resourceCode}`,
      },
      ...resource.permissions.map((permission) => ({
        entity: 'permission',
        id: permission.permissionId,
        isActive: permission.isActive,
        effectiveActive: module.isActive && resource.isActive && permission.isActive,
        moduleCode: module.moduleCode,
        label: `${module.moduleCode}.${resource.resourceCode}:${permission.actionCode}`,
      })),
    ]),
  ])
}

const catalogEntryKey = (entity, id) => `${entity}:${id}`

export default function PermissionCatalogPage() {
  const { can } = usePermissions()

  const manage = can(SECURITY_ACTIONS.PERMISSION_CATALOG_MANAGE)

  const catalog = useResource('catalog', (signal) => securityAdminService.getCatalog({ signal }))
  const globalCatalogFailure =
    catalog.status === 'error' &&
    (isGlobalDataLoadFailure(catalog.error) || catalog.error?.code === 'ABORTED')

  const action = useAdminAction()

  // Existing search and inactive filtering.
  const [search, setSearch] = useState('')
  const [includeInactive, setIncludeInactive] = useState(true)

  // New presentation-only controls.
  const [statusFilter, setStatusFilter] = useState('all')

  const [expandedModules, setExpandedModules] = useState({})

  const [expandedResources, setExpandedResources] = useState({})

  const [dialog, setDialog] = useState(null)
  const [selectedKeys, setSelectedKeys] = useState([])

  const statistics = useMemo(() => getCatalogStatistics(catalog.data), [catalog.data])
  const catalogEntries = useMemo(
    () => collectCatalogEntries(Array.isArray(catalog.data) ? catalog.data : []),
    [catalog.data],
  )
  const entriesByKey = useMemo(
    () => new Map(catalogEntries.map((entry) => [catalogEntryKey(entry.entity, entry.id), entry])),
    [catalogEntries],
  )
  const selectedEntries = useMemo(
    () => selectedKeys.map((key) => entriesByKey.get(key)).filter(Boolean),
    [entriesByKey, selectedKeys],
  )
  const allSelectedInactive =
    selectedEntries.length > 0 && selectedEntries.every((entry) => !entry.effectiveActive)

  const modules = useMemo(() => {
    if (!Array.isArray(catalog.data)) {
      return []
    }

    const filtered = filterCatalog(catalog.data, {
      search,
      includeInactive,
    })

    if (statusFilter === 'all') {
      return filtered
    }

    const desired = statusFilter === 'active'

    return filtered.filter((module) => module.isActive === desired)
  }, [catalog.data, search, includeInactive, statusFilter])

  const incomplete = Array.isArray(catalog.data) ? catalogMayBeIncomplete(catalog.data) : false

  const open = (next) => {
    action.setFeedback(null)
    setDialog(next)
  }

  const close = () => setDialog(null)

  const toggleSelected = (entity, id, checked) => {
    const key = catalogEntryKey(entity, id)
    setSelectedKeys((previous) => {
      if (!checked) return previous.filter((selectedKey) => selectedKey !== key)
      if (previous.includes(key) || previous.length >= 100) return previous
      return [...previous, key]
    })
  }

  const toggleSelectedEntries = (entries, checked) => {
    const keys = entries.map((entry) => catalogEntryKey(entry.entity, entry.id))
    setSelectedKeys((previous) => {
      if (!checked) return previous.filter((key) => !keys.includes(key))
      const next = [...previous]
      for (const key of keys) {
        if (!next.includes(key) && next.length < 100) next.push(key)
      }
      return next
    })
  }

  const finish = (outcome) => {
    if (outcome.status === 'ignored') {
      return
    }

    if (outcome.status === 'success') {
      close()
    }

    catalog.reload()
  }

  const finishConfirmation = (outcome) => {
    if (outcome.status === 'ignored') return
    close()
    catalog.reload()
  }

  const toggle = (entity, item, moduleCode) => {
    // Preserve backend security protections.
    if (!manage || moduleCode === SECURITY_MODULE_CODE) {
      return null
    }

    return (
      <button
        type="button"
        className={`zrv-pc-text-action ${
          item.isActive ? 'zrv-pc-text-action--danger' : 'zrv-pc-text-action--success'
        }`}
        onClick={() =>
          open({
            type: 'toggle',
            entity,
            item,
          })
        }
      >
        {item.isActive ? 'Deactivate' : 'Activate'}

        <span className="sr-only"> {item.label}</span>
      </button>
    )
  }

  const remove = (entity, item, moduleCode) => {
    if (!manage || item.isActive || moduleCode === SECURITY_MODULE_CODE) {
      return null
    }

    return (
      <button
        type="button"
        className="zrv-pc-text-action zrv-pc-text-action--danger"
        onClick={() =>
          open({
            type: 'delete',
            entity,
            item,
          })
        }
      >
        <OrvexaIcon name="trash-2" />
        Delete
        <span className="sr-only"> {item.label}</span>
      </button>
    )
  }

  const toggleModuleExpanded = (moduleId) => {
    setExpandedModules((previous) => ({
      ...previous,
      [moduleId]: previous[moduleId] === undefined ? false : !previous[moduleId],
    }))
  }

  const toggleResourceExpanded = (resourceId) => {
    setExpandedResources((previous) => ({
      ...previous,
      [resourceId]: previous[resourceId] === undefined ? false : !previous[resourceId],
    }))
  }

  return (
    <div
      className={`zrv-permission-catalog-page ${selectedEntries.length ? 'has-selection' : ''}`.trim()}
    >
      <AdminPage
        eyebrow="Security Administration"
        title="Permission catalog"
        description="Every module, resource and action that permissions are made of. Roles and overrides grant these permissions."
        actions={
          manage && (
            <button
              type="button"
              className="btn-primary zrv-pc-add-module"
              onClick={() =>
                open({
                  type: 'create',
                  kind: 'module',
                })
              }
            >
              <OrvexaIcon name="plus" />
              Add Module
            </button>
          )
        }
      >
        {!dialog && (
          <Feedback feedback={action.feedback} onDismiss={() => action.setFeedback(null)} />
        )}

        <div hidden={globalCatalogFailure}>
          {/* FOUR SUMMARY CARDS */}

          <section
            className="zrv-admin-stats zrv-pc-summary"
            aria-label="Permission catalog statistics"
          >
            {SUMMARY_CARDS.map((card) => (
              <SecurityStatCard
                key={card.id}
                label={card.title}
                icon={card.icon}
                tone={card.tone}
                value={statistics ? statistics[card.id] : '—'}
              />
            ))}
          </section>

          {/* CATALOG CONTENT */}

          <section className="zrv-pc-panel">
            <div className="zrv-pc-panel__head">
              <div className="zrv-pc-panel__heading">
                <OrvexaIcon name="shield-check" />

                <h2>Permission Catalog</h2>
              </div>

              <span className="zrv-pc-module-count">
                {statistics ? `${statistics.modules} Modules` : 'Loading...'}
              </span>
            </div>

            {/* SEARCH AND FILTER TOOLBAR */}

            <div className="zrv-pc-toolbar" role="search" aria-label="Filter the catalog">
              <label className="zrv-pc-search" htmlFor="catalog-search">
                <OrvexaIcon name="search" />

                <input
                  {...fieldProps('catalog-search', {
                    hint: true,
                  })}
                  id="catalog-search"
                  type="search"
                  value={search}
                  maxLength={100}
                  placeholder="Search module, resource or action..."
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>

              <label className="zrv-pc-status-filter">
                <OrvexaIcon name="filter" />

                <span className="sr-only">Module status</span>

                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                >
                  <option value="all">All Module Statuses</option>

                  <option value="active">Active Modules</option>

                  <option value="inactive">Inactive Modules</option>
                </select>
              </label>

              <label className="zrv-pc-inactive-check">
                <input
                  type="checkbox"
                  checked={includeInactive}
                  onChange={(event) => setIncludeInactive(event.target.checked)}
                />
                Include inactive entries
              </label>
            </div>

            {/* LIVE CATALOG */}

            <ResourceState
              resource={catalog}
              label="permission catalog"
              empty="The permission catalog is empty."
              loadingVariant="list"
            >
              {() => (
                <>
                  <div className="zrv-pc-results-info">
                    <span>
                      {statistics?.permissions ?? 0} permissions in {statistics?.modules ?? 0}{' '}
                      modules
                    </span>

                    {(search || statusFilter !== 'all' || !includeInactive) && (
                      <span>{modules.length} matching modules</span>
                    )}
                  </div>

                  {incomplete && (
                    <p className="zrv-admin-state" role="alert">
                      The catalogue reached the server's display limit, so some entries may not be
                      shown. Adding actions is unavailable until the complete catalogue can be
                      loaded.
                    </p>
                  )}

                  {!modules.length && (
                    <EmptyState
                      kind="filtered"
                      title="No catalog entry matches your search or filters"
                      text="Try a different search or change the filters."
                    />
                  )}

                  <div className="zrv-pc-modules">
                    {modules.map((module) => {
                      const moduleLabel = module.moduleName || module.moduleCode

                      const isExpanded = expandedModules[module.moduleId] ?? true

                      const protectedModule = module.moduleCode === SECURITY_MODULE_CODE

                      return (
                        <section
                          key={module.moduleId}
                          className="zrv-pc-module"
                          aria-label={`${moduleLabel} (${module.moduleCode})`}
                        >
                          {/* MODULE HEADER */}

                          <div className="zrv-pc-module__head">
                            {manage && !protectedModule && (
                              <input
                                type="checkbox"
                                className="zrv-pc-select-checkbox"
                                aria-label={`Select module ${module.moduleCode}`}
                                checked={selectedKeys.includes(
                                  catalogEntryKey('module', module.moduleId),
                                )}
                                disabled={
                                  !selectedKeys.includes(
                                    catalogEntryKey('module', module.moduleId),
                                  ) && selectedKeys.length >= 100
                                }
                                onChange={(event) =>
                                  toggleSelected('module', module.moduleId, event.target.checked)
                                }
                              />
                            )}
                            <button
                              type="button"
                              className="zrv-pc-module__toggle"
                              aria-expanded={isExpanded}
                              onClick={() => toggleModuleExpanded(module.moduleId)}
                            >
                              <OrvexaIcon name={isExpanded ? 'chevron-down' : 'chevron-right'} />

                              <span className="zrv-pc-module__icon">
                                <OrvexaIcon name="boxes" />
                              </span>

                              <span className="zrv-pc-module__title">
                                <strong>{moduleLabel}</strong>

                                <code>{module.moduleCode}</code>
                              </span>
                            </button>

                            <ActiveBadge active={module.isActive} />

                            <span className="zrv-pc-module__count">
                              {module.resources.length} Resources
                            </span>

                            <div className="zrv-pc-actions">
                              {manage && (
                                <button
                                  type="button"
                                  className="zrv-pc-text-action"
                                  onClick={() =>
                                    open({
                                      type: 'create',
                                      kind: 'resource',
                                      parent: {
                                        id: module.moduleId,
                                        label: module.moduleCode,
                                      },
                                    })
                                  }
                                >
                                  <OrvexaIcon name="plus" />
                                  Add Resource
                                </button>
                              )}

                              {toggle(
                                'module',
                                {
                                  id: module.moduleId,
                                  isActive: module.isActive,
                                  label: module.moduleCode,
                                },
                                module.moduleCode,
                              )}
                              {remove(
                                'module',
                                {
                                  id: module.moduleId,
                                  isActive: module.isActive,
                                  label: module.moduleCode,
                                },
                                module.moduleCode,
                              )}
                            </div>
                          </div>

                          {/* MODULE CONTENT */}

                          {isExpanded && (
                            <div className="zrv-pc-module__body">
                              {protectedModule && manage && (
                                <p className="zrv-pc-protected">
                                  <OrvexaIcon name="shield-alert" />
                                  Security administration entries are protected and cannot be
                                  activated or deactivated.
                                </p>
                              )}

                              {!module.resources.length && (
                                <EmptyState variant="compact" title="No resources available" />
                              )}

                              <div className="zrv-pc-resources">
                                {module.resources.map((resource) => {
                                  const resourceLabel =
                                    resource.resourceName || resource.resourceCode
                                  const resourcePermissionEntries = resource.permissions.map(
                                    (permission) => ({
                                      entity: 'permission',
                                      id: permission.permissionId,
                                    }),
                                  )
                                  const selectedResourcePermissionCount =
                                    resourcePermissionEntries.filter((entry) =>
                                      selectedKeys.includes(
                                        catalogEntryKey(entry.entity, entry.id),
                                      ),
                                    ).length

                                  const resourceExpanded =
                                    expandedResources[resource.resourceId] ?? true

                                  return (
                                    <section className="zrv-pc-resource" key={resource.resourceId}>
                                      {/* RESOURCE HEADER */}

                                      <div className="zrv-pc-resource__head">
                                        {manage && !protectedModule && (
                                          <input
                                            type="checkbox"
                                            className="zrv-pc-select-checkbox"
                                            aria-label={`Select resource ${module.moduleCode}.${resource.resourceCode}`}
                                            checked={selectedKeys.includes(
                                              catalogEntryKey('resource', resource.resourceId),
                                            )}
                                            disabled={
                                              !selectedKeys.includes(
                                                catalogEntryKey('resource', resource.resourceId),
                                              ) && selectedKeys.length >= 100
                                            }
                                            onChange={(event) =>
                                              toggleSelected(
                                                'resource',
                                                resource.resourceId,
                                                event.target.checked,
                                              )
                                            }
                                          />
                                        )}
                                        <button
                                          type="button"
                                          className="zrv-pc-resource__toggle"
                                          aria-expanded={resourceExpanded}
                                          onClick={() =>
                                            toggleResourceExpanded(resource.resourceId)
                                          }
                                        >
                                          <OrvexaIcon
                                            name={
                                              resourceExpanded ? 'chevron-down' : 'chevron-right'
                                            }
                                          />

                                          <span>
                                            <strong>{resourceLabel}</strong>

                                            <code>{resource.resourceCode}</code>
                                          </span>
                                        </button>

                                        <ActiveBadge
                                          active={module.isActive && resource.isActive}
                                        />

                                        <div className="zrv-pc-actions">
                                          {manage && (
                                            <button
                                              type="button"
                                              className="zrv-pc-text-action"
                                              onClick={() =>
                                                open({
                                                  type: 'create',
                                                  kind: 'permission',
                                                  parent: {
                                                    id: resource.resourceId,
                                                    label: `${module.moduleCode}.${resource.resourceCode}`,
                                                    resourceName: resourceLabel,
                                                    existing: existingActions(resource),
                                                    codeOwned: isCodeOwnedResource(
                                                      module.moduleCode,
                                                      resource.resourceCode,
                                                    ),
                                                    catalogIncomplete: incomplete,
                                                    exampleDescription: defaultActionDescription(
                                                      'VIEW',
                                                      resourceLabel,
                                                    ),
                                                  },
                                                })
                                              }
                                            >
                                              <OrvexaIcon name="plus" />
                                              Add Actions
                                            </button>
                                          )}

                                          {toggle(
                                            'resource',
                                            {
                                              id: resource.resourceId,
                                              isActive: resource.isActive,
                                              label: `${module.moduleCode}.${resource.resourceCode}`,
                                            },
                                            module.moduleCode,
                                          )}
                                          {remove(
                                            'resource',
                                            {
                                              id: resource.resourceId,
                                              isActive: module.isActive && resource.isActive,
                                              label: `${module.moduleCode}.${resource.resourceCode}`,
                                            },
                                            module.moduleCode,
                                          )}
                                        </div>
                                      </div>

                                      {/* RESOURCE PERMISSIONS */}

                                      {resourceExpanded && resource.permissions.length > 0 && (
                                        <HorizontalTableScroll className="zrv-security-table-scroll zrv-pc-table-wrap">
                                          <table className="zrv-pc-table zrv-security-table">
                                            <thead>
                                              <tr>
                                                <th scope="col">
                                                  <label className="zrv-pc-select-all">
                                                    {manage && !protectedModule && (
                                                      <input
                                                        type="checkbox"
                                                        className="zrv-pc-select-checkbox"
                                                        aria-label={`Select all permissions in ${resourceLabel}`}
                                                        checked={
                                                          resourcePermissionEntries.length > 0 &&
                                                          selectedResourcePermissionCount ===
                                                            resourcePermissionEntries.length
                                                        }
                                                        aria-checked={
                                                          selectedResourcePermissionCount > 0 &&
                                                          selectedResourcePermissionCount <
                                                            resourcePermissionEntries.length
                                                            ? 'mixed'
                                                            : undefined
                                                        }
                                                        disabled={
                                                          selectedKeys.length >= 100 &&
                                                          selectedResourcePermissionCount === 0
                                                        }
                                                        onChange={(event) =>
                                                          toggleSelectedEntries(
                                                            resourcePermissionEntries,
                                                            event.target.checked,
                                                          )
                                                        }
                                                      />
                                                    )}
                                                    Action
                                                  </label>
                                                </th>

                                                <th scope="col">Description</th>

                                                <th scope="col">Status</th>

                                                <th scope="col">Manage</th>
                                              </tr>
                                            </thead>

                                            <tbody>
                                              {resource.permissions.map((permission) => (
                                                <tr
                                                  key={permission.permissionId}
                                                  className={
                                                    !(
                                                      module.isActive &&
                                                      resource.isActive &&
                                                      permission.isActive
                                                    )
                                                      ? 'is-inactive'
                                                      : ''
                                                  }
                                                >
                                                  <td>
                                                    {manage && !protectedModule && (
                                                      <input
                                                        type="checkbox"
                                                        className="zrv-pc-select-checkbox"
                                                        aria-label={`Select permission ${module.moduleCode}.${resource.resourceCode}:${permission.actionCode}`}
                                                        checked={selectedKeys.includes(
                                                          catalogEntryKey(
                                                            'permission',
                                                            permission.permissionId,
                                                          ),
                                                        )}
                                                        disabled={
                                                          !selectedKeys.includes(
                                                            catalogEntryKey(
                                                              'permission',
                                                              permission.permissionId,
                                                            ),
                                                          ) && selectedKeys.length >= 100
                                                        }
                                                        onChange={(event) =>
                                                          toggleSelected(
                                                            'permission',
                                                            permission.permissionId,
                                                            event.target.checked,
                                                          )
                                                        }
                                                      />
                                                    )}
                                                    <code className="zrv-pc-action-code">
                                                      {permission.actionCode}
                                                    </code>
                                                  </td>

                                                  <td>{permission.description || '—'}</td>

                                                  <td>
                                                    <ActiveBadge
                                                      active={
                                                        module.isActive &&
                                                        resource.isActive &&
                                                        permission.isActive
                                                      }
                                                    />
                                                  </td>

                                                  <td>
                                                    <div className="zrv-pc-actions">
                                                      {toggle(
                                                        'permission',
                                                        {
                                                          id: permission.permissionId,
                                                          isActive: permission.isActive,
                                                          label: `${module.moduleCode}.${resource.resourceCode}:${permission.actionCode}`,
                                                        },
                                                        module.moduleCode,
                                                      )}
                                                      {remove(
                                                        'permission',
                                                        {
                                                          id: permission.permissionId,
                                                          isActive:
                                                            module.isActive &&
                                                            resource.isActive &&
                                                            permission.isActive,
                                                          label: `${module.moduleCode}.${resource.resourceCode}:${permission.actionCode}`,
                                                        },
                                                        module.moduleCode,
                                                      )}
                                                    </div>
                                                  </td>
                                                </tr>
                                              ))}
                                            </tbody>
                                          </table>
                                        </HorizontalTableScroll>
                                      )}
                                    </section>
                                  )
                                })}
                              </div>
                            </div>
                          )}
                        </section>
                      )
                    })}
                  </div>
                </>
              )}
            </ResourceState>
          </section>
        </div>
        {globalCatalogFailure && (
          <div className="zrv-global-error-slot zrv-global-error-slot--card">
            <GlobalErrorScreen inline onRetry={catalog.reload} retryAll={false} />
          </div>
        )}

        {/* EXISTING CREATE DIALOG */}

        {dialog?.type === 'create' && (
          <CatalogFormDialog
            kind={dialog.kind}
            parent={dialog.parent}
            action={action}
            onClose={close}
            onSaved={finish}
          />
        )}

        {/* EXISTING ACTIVATE / DEACTIVATE DIALOG */}

        {dialog?.type === 'toggle' && (
          <ConfirmDialog
            danger={dialog.item.isActive}
            title={`${
              dialog.item.isActive ? 'Deactivate' : 'Activate'
            } ${ENTITY_LABELS[dialog.entity]} ${dialog.item.label}?`}
            confirmLabel={dialog.item.isActive ? 'Deactivate' : 'Activate'}
            pending={action.pending}
            feedback={action.feedback}
            onClose={close}
            description={
              dialog.item.isActive
                ? 'Permissions under an inactive entry stop applying immediately for every role and override that grants them.'
                : 'Grants under this entry apply again where the rest of the chain is active.'
            }
            onConfirm={async () =>
              finishConfirmation(
                await action.run(
                  () =>
                    securityAdminService.setCatalogActive(
                      dialog.entity,
                      dialog.item.id,
                      !dialog.item.isActive,
                    ),
                  {
                    success: (result) =>
                      result.changed
                        ? `${dialog.item.label} ${result.isActive ? 'activated' : 'deactivated'}.`
                        : 'Nothing changed; the entry already had that state.',
                    refreshAccess: true,
                  },
                ),
              )
            }
          />
        )}

        {dialog?.type === 'delete' && (
          <ConfirmDialog
            danger
            title={`Delete ${ENTITY_LABELS[dialog.entity]} ${dialog.item.label}?`}
            confirmLabel={`Delete ${ENTITY_LABELS[dialog.entity]}`}
            pending={action.pending}
            feedback={action.feedback}
            onClose={close}
            description={
              dialog.entity === 'module'
                ? 'This permanently deletes the inactive module. It must have no resources. This cannot be undone.'
                : dialog.entity === 'resource'
                  ? 'This permanently deletes the resource because it is inactive on its own or through its module. It must have no permissions. This cannot be undone.'
                  : 'This permanently deletes the inactive permission and all linked role grants and user overrides, including active ones. This cannot be undone.'
            }
            onConfirm={async () => {
              const outcome = await action.run(
                () => securityAdminService.deleteCatalogEntry(dialog.entity, dialog.item.id),
                {
                  success: (result) =>
                    result.deleted ? `${dialog.item.label} deleted.` : 'Nothing was deleted.',
                  refreshAccess: true,
                },
              )
              finishConfirmation(outcome)
            }}
          />
        )}

        {dialog?.type === 'bulk' && (
          <ConfirmDialog
            danger
            title={
              dialog.action === 'DELETE'
                ? `Delete ${selectedEntries.length} selected catalog entries?`
                : `Deactivate ${selectedEntries.length} selected catalog entries?`
            }
            confirmLabel={dialog.action === 'DELETE' ? 'Delete selected' : 'Deactivate selected'}
            pending={action.pending}
            feedback={action.feedback}
            onClose={close}
            description={
              dialog.action === 'DELETE'
                ? 'Only selected entries that are inactive on their own or through a parent are deleted. Select child entries as well as their parent. Deleting a permission also permanently removes all linked role grants and user overrides, including active ones.'
                : 'Only the selected entries are deactivated. Inactive modules and resources also block access through their descendants, whose own active status does not change.'
            }
            onConfirm={async () => {
              const outcome = await action.run(
                () =>
                  securityAdminService.bulkCatalogChange(
                    dialog.action,
                    selectedEntries.map(({ entity, id }) => ({ entity, id })),
                  ),
                {
                  success: (result) =>
                    `${result.changedCount} selected catalog entr${result.changedCount === 1 ? 'y' : 'ies'} ${dialog.action === 'DELETE' ? 'deleted' : 'deactivated'}.`,
                  refreshAccess: true,
                },
              )
              if (outcome.status === 'success') setSelectedKeys([])
              finishConfirmation(outcome)
            }}
          />
        )}
      </AdminPage>
      {selectedEntries.length > 0 && manage && (
        <div className="zrv-pc-bulk-bar" role="region" aria-label="Bulk catalog actions">
          <span aria-live="polite">{selectedEntries.length} selected</span>
          <button
            type="button"
            className="btn-secondary"
            disabled={!selectedEntries.some((entry) => entry.isActive)}
            onClick={() => open({ type: 'bulk', action: 'DEACTIVATE' })}
          >
            Deactivate selected
          </button>
          <button
            type="button"
            className="btn-primary zrv-admin-danger"
            disabled={!allSelectedInactive}
            onClick={() => open({ type: 'bulk', action: 'DELETE' })}
          >
            <OrvexaIcon name="trash-2" /> Delete selected
          </button>
          <button type="button" className="zrv-pc-bulk-clear" onClick={() => setSelectedKeys([])}>
            Clear selection
          </button>
        </div>
      )}
    </div>
  )
}
