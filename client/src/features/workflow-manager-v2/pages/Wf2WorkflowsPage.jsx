import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { checkSearch } from '@/features/security-administration/adminForms.js'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  ActiveBadge,
  ConfirmDialog,
  Pagination,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { EmptyState, LifecycleBadge, ListCard, NameCell, RowOpen, SearchBox, Wf2Page } from '../components/Wf2Ui.jsx'
import useWf2Action from '../useWf2Action.js'
import { localName } from '../wf2MappingModel.js'
import { PAGE_SIZE, PATHS, WF2 } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'

const CODE = /^[A-Z][A-Z0-9_]{0,79}$/

// Reusable workflows (GET /workflow-v2/workflows, WORKFLOWS:VIEW) and "New workflow" (CREATE).
export default function Wf2WorkflowsPage() {
  const { can } = usePermissions()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1)
  const search = (params.get('search') ?? '').slice(0, 100)
  const [text, setText] = useState(search)
  const [searchError, setSearchError] = useState(null)
  const query = { page, pageSize: PAGE_SIZE, search }
  const workflows = useResource(`wf2-workflows:${JSON.stringify(query)}`, (signal) => wf2Service.listWorkflows(query, { signal }))
  const [creating, setCreating] = useState(false)
  const [values, setValues] = useState({ workflowName: '', workflowCode: '', designMode: 'STANDARD' })
  const action = useWf2Action()
  const startCreate = () => {
    action.reset()
    setCreating(true)
  }
  const codeError = values.workflowCode && !CODE.test(values.workflowCode) ? 'Capital letters, digits and _ only, starting with a letter.' : null

  return (
    <Wf2Page
      eyebrow="Workflow Manager V2"
      title="Workflows"
      description="Approval routes. One workflow can serve several forms."
      actions={
        can(WF2.WORKFLOWS_CREATE) && (
          <button type="button" className="btn-primary zrv-wf2-primary-action" onClick={startCreate}>
            <OrvexaIcon name="plus" className="size-4" /> New workflow
          </button>
        )
      }
    >
      <ListCard
        title="Workflows"
        count={workflows.data?.pagination?.total}
        tools={
          <SearchBox
            id="wf2-wf-search"
            label="Search workflows"
            placeholder="Workflow name or code"
            value={text}
            onChange={setText}
            error={searchError}
            onSubmit={() => {
              const { term, error } = checkSearch(text)
              setSearchError(error)
              if (!error) setParams(term ? { search: term } : {})
            }}
          />
        }
      >
        <ResourceState
          resource={workflows}
          label="workflows"
          loadingVariant="table"
          empty={
            search ? (
              <EmptyState icon="search-x" title="No workflow matches" text="Try another name or code." />
            ) : (
              <EmptyState
                icon="git-branch"
                title="No workflows yet"
                text="A workflow is an approval route: who approves, in which order and when. One workflow can serve many forms."
                action={
                  can(WF2.WORKFLOWS_CREATE) && (
                    <button type="button" className="btn-primary" onClick={startCreate}>
                      <OrvexaIcon name="plus" className="size-4" /> New workflow
                    </button>
                  )
                }
              />
            )
          }
        >
          {({ items, pagination }) => (
            <>
              <div className="ux-table-wrap">
                <table className="ux-table zrv-admin-table">
                  <caption className="sr-only">Workflows</caption>
                  <thead>
                    <tr>
                      <th scope="col">Workflow</th>
                      <th scope="col">Live version</th>
                      <th scope="col">Latest version</th>
                      <th scope="col">Forms using it</th>
                      <th scope="col">Status</th>
                      <th scope="col">Last updated</th>
                      <th scope="col"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((wf) => (
                      <tr key={wf.workflowId} className={wf.isActive ? undefined : 'is-inactive'}>
                        <td>
                          <NameCell to={PATHS.workflow(wf.workflowId)} title={wf.workflowName} sub={wf.workflowCode} tone={wf.isActive ? undefined : 'muted'} />
                        </td>
                        <td className="zrv-wf2-nowrap">{wf.publishedVersionNo ? `v${wf.publishedVersionNo}` : <span className="zrv-wf2-fine">Not published</span>}</td>
                        <td className="zrv-wf2-nowrap">
                          {wf.latestVersionNo ? `v${wf.latestVersionNo} ` : ''}
                          <LifecycleBadge state={wf.latestState} />
                        </td>
                        <td>{wf.publishedFormCount ? `${wf.publishedFormCount} form${wf.publishedFormCount === 1 ? '' : 's'}` : <span className="zrv-wf2-fine">None</span>}</td>
                        <td><ActiveBadge active={wf.isActive} /></td>
                        <td className="zrv-wf2-nowrap">{formatInstant(wf.updatedAt)}</td>
                        <td className="zrv-wf2-cell-end">
                          <RowOpen to={PATHS.workflow(wf.workflowId)} label={wf.workflowCode} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination pagination={pagination} onPage={(p) => setParams({ ...(search ? { search } : {}), page: String(p) })} disabled={workflows.refreshing} label="Workflow pages" />
            </>
          )}
        </ResourceState>
      </ListCard>

      {creating && (
        <ConfirmDialog
          title="New workflow"
          description="It starts with one level (the requester's direct supervisor) that you can change in the designer."
          confirmLabel="Create workflow"
          pending={action.pending}
          feedback={action.feedback}
          confirmDisabled={!values.workflowName.trim() || !CODE.test(values.workflowCode)}
          onClose={() => setCreating(false)}
          onConfirm={async () => {
            const outcome = await action.run(() => wf2Service.createWorkflow({ workflowCode: values.workflowCode, workflowName: values.workflowName.trim(), designMode: values.designMode }))
            if (outcome.status === 'success') navigate(PATHS.workflow(outcome.value.workflowId))
          }}
        >
          <div className="field zrv-admin-field">
            <label htmlFor="wf2-new-name">Name</label>
            <input
              id="wf2-new-name"
              className="ux-input"
              maxLength={200}
              value={values.workflowName}
              onChange={(e) => {
                const workflowName = e.target.value
                const suggested = localName(workflowName).replace(/([A-Z])/g, '_$1').toUpperCase().slice(0, 80)
                setValues((v) => ({ ...v, workflowName, workflowCode: !v.workflowCode || v.codeAuto ? suggested : v.workflowCode, codeAuto: !v.workflowCode || v.codeAuto }))
              }}
            />
          </div>
          <div className="field zrv-admin-field">
            <label htmlFor="wf2-new-code">Code (permanent)</label>
            <input id="wf2-new-code" className="ux-input" maxLength={80} aria-invalid={Boolean(codeError) || undefined} value={values.workflowCode} onChange={(e) => setValues((v) => ({ ...v, workflowCode: e.target.value.toUpperCase(), codeAuto: false }))} />
            {(codeError || action.fieldErrors.workflowCode) && <small className="zrv-auth-field-error">{codeError || action.fieldErrors.workflowCode}</small>}
          </div>
          <fieldset className="field zrv-admin-field">
            <legend>Design mode</legend>
            <div className="zrv-wf2-checks">
              {[['STANDARD', 'Standard — one route'], ['ADVANCED', 'Advanced — conditional routes']].map(([mode, label]) => (
                <label key={mode} className="zrv-wf2-check">
                  <input type="radio" name="wf2-new-mode" checked={values.designMode === mode} onChange={() => setValues((v) => ({ ...v, designMode: mode }))} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        </ConfirmDialog>
      )}
    </Wf2Page>
  )
}
