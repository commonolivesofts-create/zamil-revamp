import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { checkSearch, fieldProps } from '@/features/security-administration/adminForms.js'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  ActiveBadge,
  AdminPage,
  Field,
  Pagination,
  Panel,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { ReadinessBadge } from '../components/Wf2Ui.jsx'
import {
  FORM_FILTER_DEFAULTS,
  FORM_SORTS,
  PAGE_SIZE,
  PATHS,
  WF2,
  filterParams,
  readFormFilters,
} from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'

// Registered forms (GET /workflow-manager-v2/forms, FORMS:VIEW) with search, module and status
// filters, sorting and pagination. Filters live in the URL.
export default function Wf2FormsPage() {
  const { can } = usePermissions()
  const [searchParams, setSearchParams] = useSearchParams()
  const filters = readFormFilters(searchParams)
  const [searchText, setSearchText] = useState(filters.search)
  const [searchError, setSearchError] = useState(null)
  const [syncedSearch, setSyncedSearch] = useState(filters.search)
  if (syncedSearch !== filters.search) {
    setSyncedSearch(filters.search)
    setSearchText(filters.search)
    setSearchError(null)
  }
  const query = { ...filters, pageSize: PAGE_SIZE }
  const forms = useResource(`wf2-forms:${JSON.stringify(query)}`, (signal) =>
    wf2Service.listForms(query, { signal }),
  )
  const modules = useResource('wf2-modules', (signal) => wf2Service.listModules({ signal }))

  const update = (changes) =>
    setSearchParams(filterParams({ ...filters, page: 1, ...changes }, FORM_FILTER_DEFAULTS))
  const submitSearch = (event) => {
    event.preventDefault()
    const { term, error } = checkSearch(searchText)
    setSearchError(error)
    if (!error) update({ search: term })
  }
  const filtered = Boolean(filters.search || filters.moduleCode || filters.status)

  return (
    <AdminPage
      eyebrow="Workflow Manager V2"
      title="Forms"
      description="Forms that can receive approval workflows and how far each one is on the way to live approvals."
      actions={
        can(WF2.FORMS_CREATE) && (
          <Link className="btn-primary zrv-wf2-primary-action" to={PATHS.newForm}>
            <OrvexaIcon name="plus" className="size-4" /> Register form
          </Link>
        )
      }
    >
      <Panel>
        <form className="zrv-admin-toolbar" onSubmit={submitSearch} role="search" aria-label="Search forms" noValidate>
          <Field id="wf2-forms-search" label="Search" hint="Form name, code or module" error={searchError}>
            <input
              {...fieldProps('wf2-forms-search', { hint: true, error: searchError })}
              className="ux-input"
              type="search"
              value={searchText}
              maxLength={100}
              onChange={(event) => setSearchText(event.target.value)}
            />
          </Field>
          <Field id="wf2-forms-module" label="Module">
            <select
              id="wf2-forms-module"
              className="ux-select"
              value={filters.moduleCode}
              onChange={(event) => update({ moduleCode: event.target.value })}
              disabled={modules.status === 'loading'}
            >
              <option value="">All modules</option>
              {(modules.data || []).map((module) => (
                <option key={module.moduleCode} value={module.moduleCode}>
                  {module.moduleName || module.moduleCode}
                </option>
              ))}
            </select>
          </Field>
          <Field id="wf2-forms-status" label="Status">
            <select
              id="wf2-forms-status"
              className="ux-select"
              value={filters.status}
              onChange={(event) => update({ status: event.target.value })}
            >
              <option value="">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </Field>
          <Field id="wf2-forms-sort" label="Sort by">
            <select
              id="wf2-forms-sort"
              className="ux-select"
              value={`${filters.sortBy}:${filters.sortDir}`}
              onChange={(event) => {
                const [sortBy, sortDir] = event.target.value.split(':')
                update({ sortBy, sortDir })
              }}
            >
              {Object.entries(FORM_SORTS).flatMap(([value, label]) => [
                <option key={`${value}:asc`} value={`${value}:asc`}>{label} ↑</option>,
                <option key={`${value}:desc`} value={`${value}:desc`}>{label} ↓</option>,
              ])}
            </select>
          </Field>
          <div className="zrv-admin-toolbar__submit">
            <button type="submit" className="btn-primary">Search</button>
          </div>
        </form>

        <ResourceState
          resource={forms}
          label="forms"
          loadingVariant="table"
          empty={filtered ? 'No form matches these filters.' : 'No forms are registered yet. Register the first form to start.'}
        >
          {({ items, pagination }) => (
            <>
              <div className="ux-table-wrap">
                <table className="ux-table zrv-admin-table" aria-busy={forms.refreshing || undefined}>
                  <caption className="sr-only">Registered forms</caption>
                  <thead>
                    <tr>
                      <th scope="col">Form</th>
                      <th scope="col">Module</th>
                      <th scope="col">Progress</th>
                      <th scope="col">Status</th>
                      <th scope="col">Last updated</th>
                      <th scope="col"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {!items.length && (
                      <tr>
                        <td colSpan={6} className="zrv-admin-state">No forms on this page. Use Previous to go back.</td>
                      </tr>
                    )}
                    {items.map((form) => (
                      <tr key={form.formId} className={form.isActive ? undefined : 'is-inactive'}>
                        <td>
                          <b>{form.formName}</b>
                          <small className="zrv-admin-sub zrv-wf2-code">{form.formCode}</small>
                        </td>
                        <td>{form.moduleName || form.moduleCode}</td>
                        <td><ReadinessBadge form={form} /></td>
                        <td><ActiveBadge active={form.isActive} /></td>
                        <td>{formatInstant(form.updatedAt)}</td>
                        <td>
                          <Link className="zrv-admin-link" to={PATHS.form(form.formId)}>
                            Open<span className="sr-only"> {form.formCode}</span>
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                pagination={pagination}
                onPage={(page) => update({ page })}
                disabled={forms.refreshing}
                label="Form pages"
              />
            </>
          )}
        </ResourceState>
      </Panel>
    </AdminPage>
  )
}
