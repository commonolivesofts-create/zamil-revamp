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
import { ChoiceCards, NameCodeFields } from '../components/Wf2Fields.jsx'
import useWf2Action from '../useWf2Action.js'
import { PAGE_SIZE, PATHS, WF2, codeProblem } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'

const DESIGN_MODES = [
  { value: 'STANDARD', title: 'Standard', detail: 'One route: the same levels for every request.', icon: 'list-ordered' },
  { value: 'ADVANCED', title: 'Advanced', detail: 'Several routes chosen by conditions, such as amount.', icon: 'git-fork' },
]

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
  const [values, setValues] = useState({ workflowName: '', workflowCode: '', designMode: 'STANDARD', codeAuto: true })
  const action = useWf2Action()
  const startCreate = () => {
    action.reset()
    setValues({ workflowName: '', workflowCode: '', designMode: 'STANDARD', codeAuto: true })
    setCreating(true)
  }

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
          description="It starts with one level — the requester’s direct supervisor — that you can change in the designer."
          confirmLabel="Create workflow"
          pending={action.pending}
          feedback={action.feedback}
          confirmDisabled={!values.workflowName.trim() || Boolean(codeProblem(values.workflowCode))}
          onClose={() => setCreating(false)}
          onConfirm={async () => {
            const outcome = await action.run(() => wf2Service.createWorkflow({ workflowCode: values.workflowCode.trim(), workflowName: values.workflowName.trim(), designMode: values.designMode }))
            if (outcome.status === 'success') navigate(PATHS.workflow(outcome.value.workflowId))
          }}
        >
          <NameCodeFields
            prefix="wf2-new"
            value={{ name: values.workflowName, code: values.workflowCode, codeAuto: values.codeAuto }}
            namePlaceholder="e.g. Personnel requisition approval"
            codeError={action.fieldErrors.workflowCode}
            disabled={action.pending}
            onChange={(next) => setValues((v) => ({ ...v, workflowName: next.name, workflowCode: next.code, codeAuto: next.codeAuto }))}
          />
          <ChoiceCards
            legend="Design mode"
            single
            options={DESIGN_MODES}
            value={values.designMode}
            disabled={action.pending}
            onToggle={(designMode) => setValues((v) => ({ ...v, designMode }))}
          />
        </ConfirmDialog>
      )}
    </Wf2Page>
  )
}
