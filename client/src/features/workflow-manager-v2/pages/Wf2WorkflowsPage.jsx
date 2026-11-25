import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { checkSearch, fieldProps } from '@/features/security-administration/adminForms.js'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  ActiveBadge,
  AdminPage,
  ConfirmDialog,
  Field,
  Pagination,
  Panel,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { LifecycleBadge } from '../components/Wf2Ui.jsx'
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
  const codeError = values.workflowCode && !CODE.test(values.workflowCode) ? 'Capital letters, digits and _ only, starting with a letter.' : null

  return (
    <AdminPage
      eyebrow="Workflow Manager V2"
      title="Workflows"
      description="Reusable approval workflows. One workflow can serve several forms; each form maps its own fields onto the workflow's fields."
      actions={
        can(WF2.WORKFLOWS_CREATE) && (
          <button type="button" className="btn-primary zrv-wf2-primary-action" onClick={() => { action.reset(); setCreating(true) }}>
            <OrvexaIcon name="plus" className="size-4" /> New workflow
          </button>
        )
      }
    >
      <Panel>
        <form
          className="zrv-admin-toolbar"
          role="search"
          aria-label="Search workflows"
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            const { term, error } = checkSearch(text)
            setSearchError(error)
            if (!error) setParams(term ? { search: term } : {})
          }}
        >
          <Field id="wf2-wf-search" label="Search" hint="Workflow name or code" error={searchError}>
            <input {...fieldProps('wf2-wf-search', { hint: true, error: searchError })} className="ux-input" type="search" maxLength={100} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <div className="zrv-admin-toolbar__submit">
            <button type="submit" className="btn-primary">Search</button>
          </div>
        </form>
        <ResourceState resource={workflows} label="workflows" loadingVariant="table" empty={search ? 'No workflow matches.' : 'No workflows yet. Create the first one.'}>
          {({ items, pagination }) => (
            <>
              <div className="ux-table-wrap">
                <table className="ux-table zrv-admin-table">
                  <caption className="sr-only">Workflows</caption>
                  <thead>
                    <tr>
                      <th scope="col">Workflow</th>
                      <th scope="col">Published</th>
                      <th scope="col">Latest version</th>
                      <th scope="col">Forms served</th>
                      <th scope="col">Status</th>
                      <th scope="col">Last updated</th>
                      <th scope="col"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((wf) => (
                      <tr key={wf.workflowId} className={wf.isActive ? undefined : 'is-inactive'}>
                        <td>
                          <b>{wf.workflowName}</b>
                          <small className="zrv-admin-sub zrv-wf2-code">{wf.workflowCode}</small>
                        </td>
                        <td>{wf.publishedVersionNo ? `Version ${wf.publishedVersionNo}` : '—'}</td>
                        <td>
                          {wf.latestVersionNo ? `Version ${wf.latestVersionNo} ` : ''}
                          <LifecycleBadge state={wf.latestState} />
                        </td>
                        <td>{wf.publishedFormCount}</td>
                        <td><ActiveBadge active={wf.isActive} /></td>
                        <td>{formatInstant(wf.updatedAt)}</td>
                        <td>
                          <Link className="zrv-admin-link" to={PATHS.workflow(wf.workflowId)}>
                            Open<span className="sr-only"> {wf.workflowCode}</span>
                          </Link>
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
      </Panel>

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
    </AdminPage>
  )
}
