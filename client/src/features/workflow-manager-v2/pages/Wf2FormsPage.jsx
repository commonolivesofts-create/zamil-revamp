import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { checkSearch } from '@/features/security-administration/adminForms.js'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  ActiveBadge,
  Pagination,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import {
  EmptyState,
  FilterSelect,
  ListCard,
  NameCell,
  ReadinessBadge,
  RowOpen,
  SearchBox,
  Segmented,
  Wf2Page,
} from '../components/Wf2Ui.jsx'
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
import { EmptyTableRow } from '@/components/feedback/EmptyState.jsx'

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
  const submitSearch = () => {
    const { term, error } = checkSearch(searchText)
    setSearchError(error)
    if (!error) update({ search: term })
  }
  const filtered = Boolean(filters.search || filters.moduleCode || filters.status)

  return (
    <Wf2Page
      eyebrow="Workflow Manager V2"
      title="Forms"
      description="Forms that use V2 approvals, and how far each is from going live."
      actions={
        can(WF2.FORMS_CREATE) && (
          <Link className="btn-primary zrv-wf2-primary-action" to={PATHS.newForm}>
            <OrvexaIcon name="plus" className="size-4" /> Register form
          </Link>
        )
      }
    >
      <ListCard
        title="Registered forms"
        count={forms.data?.pagination?.total}
        tools={
          <>
            <SearchBox
              id="wf2-forms-search"
              label="Search forms"
              placeholder="Form name, code or module"
              value={searchText}
              onChange={setSearchText}
              onSubmit={submitSearch}
              error={searchError}
            />
            <FilterSelect
              id="wf2-forms-module"
              label="Module"
              value={filters.moduleCode}
              onChange={(moduleCode) => update({ moduleCode })}
              disabled={modules.status === 'loading'}
            >
              <option value="">All modules</option>
              {(modules.data || []).map((module) => (
                <option key={module.moduleCode} value={module.moduleCode}>
                  {module.moduleName || module.moduleCode}
                </option>
              ))}
            </FilterSelect>
            <Segmented
              label="Status"
              value={filters.status}
              options={[['', 'All'], ['ACTIVE', 'Active'], ['INACTIVE', 'Inactive']]}
              onChange={(status) => update({ status })}
            />
            <FilterSelect
              id="wf2-forms-sort"
              label="Sort by"
              value={`${filters.sortBy}:${filters.sortDir}`}
              onChange={(value) => {
                const [sortBy, sortDir] = value.split(':')
                update({ sortBy, sortDir })
              }}
            >
              {Object.entries(FORM_SORTS).flatMap(([value, label]) => [
                <option key={`${value}:asc`} value={`${value}:asc`}>{label} ↑</option>,
                <option key={`${value}:desc`} value={`${value}:desc`}>{label} ↓</option>,
              ])}
            </FilterSelect>
          </>
        }
      >
        <ResourceState
          resource={forms}
          label="forms"
          loadingVariant="table"
          empty={
            filtered ? (
              <EmptyState icon="search-x" title="No form matches these filters" text="Change the search or filters to see more." />
            ) : (
              <EmptyState
                icon="file-stack"
                title="No forms yet"
                text="Register a form, map its data and connect a workflow to start approvals."
                action={
                  can(WF2.FORMS_CREATE) && (
                    <Link className="btn-primary" to={PATHS.newForm}>
                      <OrvexaIcon name="plus" className="size-4" /> Register form
                    </Link>
                  )
                }
              />
            )
          }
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
                      <th scope="col">Setup</th>
                      <th scope="col">Status</th>
                      <th scope="col">Last updated</th>
                      <th scope="col"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {!items.length && (
                      <EmptyTableRow
                        colSpan={6}
                        title="No forms on this page"
                        text="Use Previous to go back."
                      />
                    )}
                    {items.map((form) => (
                      <tr key={form.formId} className={form.isActive ? undefined : 'is-inactive'}>
                        <td>
                          <NameCell to={PATHS.form(form.formId)} title={form.formName} sub={form.formCode} tone={form.isActive ? undefined : 'muted'} />
                        </td>
                        <td>{form.moduleName || form.moduleCode}</td>
                        <td><ReadinessBadge form={form} /></td>
                        <td><ActiveBadge active={form.isActive} /></td>
                        <td className="zrv-wf2-nowrap">{formatInstant(form.updatedAt)}</td>
                        <td className="zrv-wf2-cell-end">
                          <RowOpen to={PATHS.form(form.formId)} label={form.formCode} />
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
      </ListCard>
    </Wf2Page>
  )
}
