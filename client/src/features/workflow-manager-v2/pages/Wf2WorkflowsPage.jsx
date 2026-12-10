import { useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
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
import SetupTrail from '../components/SetupTrail.jsx'
import useFormSetup from '../useFormSetup.js'
import {
  EmptyState,
  LifecycleBadge,
  ListCard,
  NameCell,
  RowOpen,
  SearchBox,
  Wf2Page,
} from '../components/Wf2Ui.jsx'
import { ChoiceCards, NameCodeFields } from '../components/Wf2Fields.jsx'
import useWf2Action from '../useWf2Action.js'
import { autoEmails, linkForm } from '../wf2DesignModel.js'
import { PAGE_SIZE, PATHS, WF2, codeProblem, setupWorkflowOf, suggestCode } from '../wf2Model.js'
import { rememberForm } from '../wf2RecentForms.js'
import { wf2Service } from '../wf2Service.js'

const DESIGN_MODES = [
  {
    value: 'STANDARD',
    title: 'Standard',
    detail: 'One route: the same levels for every request.',
    icon: 'list-ordered',
  },
  {
    value: 'ADVANCED',
    title: 'Advanced',
    detail: 'Several routes chosen by conditions, such as amount.',
    icon: 'git-fork',
  },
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
  const [syncedSearch, setSyncedSearch] = useState(search)
  // Browser back/forward changes the URL without remounting this page; follow it.
  if (syncedSearch !== search) {
    setSyncedSearch(search)
    setText(search)
    setSearchError(null)
  }
  const query = { page, pageSize: PAGE_SIZE, search }
  const workflows = useResource(`wf2-workflows:${JSON.stringify(query)}`, (signal) =>
    wf2Service.listWorkflows(query, { signal }),
  )
  const [creating, setCreating] = useState(false)
  const [values, setValues] = useState({
    workflowName: '',
    workflowCode: '',
    designMode: 'STANDARD',
    codeAuto: true,
  })
  const action = useWf2Action()
  const startCreate = () => {
    action.reset()
    setValues({ workflowName: '', workflowCode: '', designMode: 'STANDARD', codeAuto: true })
    setCreating(true)
  }
  // Coming from the form's set-up (?forForm=): continue with the form's workflow when it has one,
  // otherwise open "New workflow" named after it, linked to the form before the designer opens.
  const forFormId = params.get('forForm')
  const setup = useFormSetup(forFormId)
  const linkedForm = setup.form.data ?? null
  // The form already has a workflow: continue with it instead of creating a duplicate.
  const existing =
    linkedForm && setup.workflows.status === 'ready' ? setupWorkflowOf(setup.items) : null
  const [openedFor, setOpenedFor] = useState(null)
  if (existing) {
    return (
      <Navigate
        replace
        to={`${PATHS.workflow(existing.workflowId)}?forForm=${encodeURIComponent(linkedForm.formId)}`}
      />
    )
  }
  if (
    linkedForm &&
    ['ready', 'error'].includes(setup.workflows.status) &&
    openedFor !== linkedForm.formId &&
    can(WF2.WORKFLOWS_CREATE)
  ) {
    const name = `${linkedForm.formName} approval`
    setOpenedFor(linkedForm.formId)
    setValues({
      workflowName: name,
      workflowCode: suggestCode(name),
      designMode: 'STANDARD',
      codeAuto: true,
    })
    setCreating(true)
  }

  return (
    <Wf2Page
      eyebrow="Workflow Manager V2"
      title="Workflows"
      description="Approval routes. One workflow can serve several forms."
      actions={
        can(WF2.WORKFLOWS_CREATE) && (
          <button
            type="button"
            className="btn-primary zrv-wf2-primary-action"
            onClick={startCreate}
          >
            <OrvexaIcon name="plus" className="size-4" /> New workflow
          </button>
        )
      }
    >
      {linkedForm && (
        <SetupTrail
          form={linkedForm}
          workflows={setup.items}
          emailsConfigured={setup.emailsConfigured}
          here="workflow"
        />
      )}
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
              if (!error)
                setParams((current) => {
                  const next = new URLSearchParams(current)
                  if (term) next.set('search', term)
                  else next.delete('search')
                  return next
                })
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
              <EmptyState
                icon="search-x"
                title="No workflow matches"
                text="Try another name or code."
              />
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
                      <th scope="col">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((wf) => (
                      <tr key={wf.workflowId} className={wf.isActive ? undefined : 'is-inactive'}>
                        <td>
                          <NameCell
                            to={PATHS.workflow(wf.workflowId)}
                            title={wf.workflowName}
                            sub={wf.workflowCode}
                            tone={wf.isActive ? undefined : 'muted'}
                          />
                        </td>
                        <td className="zrv-wf2-nowrap">
                          {wf.publishedVersionNo ? (
                            `v${wf.publishedVersionNo}`
                          ) : (
                            <span className="zrv-wf2-fine">Not published</span>
                          )}
                        </td>
                        <td className="zrv-wf2-nowrap">
                          {wf.latestVersionNo ? `v${wf.latestVersionNo} ` : ''}
                          <LifecycleBadge state={wf.latestState} />
                        </td>
                        <td>
                          {wf.publishedFormCount ? (
                            `${wf.publishedFormCount} form${wf.publishedFormCount === 1 ? '' : 's'}`
                          ) : (
                            <span className="zrv-wf2-fine">None</span>
                          )}
                        </td>
                        <td>
                          <ActiveBadge active={wf.isActive} />
                        </td>
                        <td className="zrv-wf2-nowrap">{formatInstant(wf.updatedAt)}</td>
                        <td className="zrv-wf2-cell-end">
                          <RowOpen to={PATHS.workflow(wf.workflowId)} label={wf.workflowCode} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                pagination={pagination}
                onPage={(p) =>
                  setParams((current) => {
                    const next = new URLSearchParams(current)
                    next.set('page', String(p))
                    return next
                  })
                }
                disabled={workflows.refreshing}
                label="Workflow pages"
              />
            </>
          )}
        </ResourceState>
      </ListCard>

      {creating && (
        <ConfirmDialog
          title={linkedForm ? `Workflow for ${linkedForm.formName}` : 'New workflow'}
          description={
            linkedForm
              ? 'Name it. It is linked to this form, uses its emails, and starts with one approver: the requester’s manager.'
              : 'It starts with one approver — the requester’s manager. You change it in the next screen.'
          }
          confirmLabel={linkedForm ? 'Create and design' : 'Create workflow'}
          pending={action.pending}
          confirmDisabled={!values.workflowName.trim() || Boolean(codeProblem(values.workflowCode))}
          onClose={() => {
            setCreating(false)
            if (forFormId)
              setParams((current) => {
                const next = new URLSearchParams(current)
                next.delete('page')
                return next
              })
          }}
          onConfirm={async () => {
            const outcome = await action.run(async () => {
              const created = await wf2Service.createWorkflow({
                workflowCode: values.workflowCode.trim(),
                workflowName: values.workflowName.trim(),
                designMode: values.designMode,
              })
              if (linkedForm) await linkNewWorkflow(created, linkedForm)
              return created
            })
            if (outcome.status === 'success') {
              if (linkedForm) rememberForm(linkedForm.formId)
              navigate(
                linkedForm
                  ? `${PATHS.workflow(outcome.value.workflowId)}?forForm=${encodeURIComponent(linkedForm.formId)}`
                  : PATHS.workflow(outcome.value.workflowId),
              )
            }
          }}
        >
          <NameCodeFields
            prefix="wf2-new"
            value={{
              name: values.workflowName,
              code: values.workflowCode,
              codeAuto: values.codeAuto,
            }}
            namePlaceholder="e.g. Personnel requisition approval"
            codeError={action.fieldErrors.workflowCode}
            disabled={action.pending}
            onChange={(next) =>
              setValues((v) => ({
                ...v,
                workflowName: next.name,
                workflowCode: next.code,
                codeAuto: next.codeAuto,
              }))
            }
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

/**
 * Links the first draft of a new workflow to the form it was created for (fields and values) and
 * picks the email templates set up in the step before. Without TEMPLATES:VIEW emails stay empty.
 */
async function linkNewWorkflow(created, form) {
  const first = created.versions[0]
  if (!first) return
  const [version, fields, templates] = await Promise.all([
    wf2Service.getWorkflowVersion(created.workflowId, first.workflowVersionId),
    wf2Service.formFields(form.formId),
    wf2Service
      .listTemplates({ pageSize: 100, status: 'ACTIVE', sortBy: 'TEMPLATE_NAME' })
      .catch(() => ({ items: [] })),
  ])
  const design = {
    designMode: version.designMode,
    config: version.config,
    bindings: version.bindings,
    effectiveFrom: version.effectiveFrom,
    effectiveTo: version.effectiveTo,
  }
  const linked = linkForm(design, form, fields.fields ?? [])
  const withEmails = { ...linked, config: autoEmails(linked.config, templates.items ?? []) }
  await wf2Service.updateWorkflowVersion(
    created.workflowId,
    first.workflowVersionId,
    withEmails,
    version.rowVersion,
  )
}
