import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import useAuth from '@/features/auth/useAuth.js'
import usePermissions from '@/features/access/usePermissions.js'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  ActiveBadge,
  ConfirmDialog,
  Panel,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { DraftSaveActions, DraftStatus } from '../components/DraftActions.jsx'
import FindingsPanel from '../components/FindingsPanel.jsx'
import PublicationBar from '../components/PublicationBar.jsx'
import { LifecycleBadge, LookupProblem, StepDot, Wf2Feedback, Wf2Page } from '../components/Wf2Ui.jsx'
import { ActionsStep, EmailsStep, FormsStep, LevelsStep, RoutesStep } from '../designer/DesignerSteps.jsx'
import { IssuesProvider } from '../designer/designIssues.js'
import RouteCard from '../designer/RouteCard.jsx'
import WhoApproves from '../designer/WhoApproves.jsx'
import { NameCodeFields } from '../components/Wf2Fields.jsx'
import useWf2Action from '../useWf2Action.js'
import { designFindingsByStep, designStepOf, designSteps, findingRouteIndex } from '../wf2DesignModel.js'
import { publicationActions } from '../wf2MappingModel.js'
import { PATHS, WF2, suggestCode, codeProblem } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'
import '@/styles/workflow-manager-v2.css'

const OPEN = ['DRAFT', 'REVIEW', 'APPROVED']
const PUBLICATION_KEYS = {
  SUBMIT: WF2.PUBLICATION_SUBMIT,
  APPROVE: WF2.PUBLICATION_APPROVE,
  REJECT: WF2.PUBLICATION_REJECT,
  RELEASE: WF2.PUBLICATION_RELEASE,
  CLOSE: WF2.PUBLICATION_CLOSE,
  // No reviews: the designer publishes (2026-11-27).
  DIRECT: WF2.WORKFLOWS_UPDATE,
}
const STEPS = { forms: FormsStep, routes: RoutesStep, levels: LevelsStep, actions: ActionsStep, emails: EmailsStep }
const dateInput = (iso) => (iso ? iso.slice(0, 10) : '')
const isoFromDate = (value) => (value ? new Date(`${value}T00:00:00`).toISOString() : null)

// /workflow-manager-v2/workflows/:workflowId (WORKFLOWS:VIEW): the workflow, its versions and
// the guided designer of the selected version.
export default function Wf2WorkflowPage() {
  const { workflowId } = useParams()
  const [params, setParams] = useSearchParams()
  const workflow = useResource(`wf2-workflow:${workflowId}`, (signal) => wf2Service.getWorkflow(workflowId, { signal }))
  const { can } = usePermissions()
  const { user } = useAuth()
  const action = useWf2Action()
  const [confirmActive, setConfirmActive] = useState(false)
  const [copy, setCopy] = useState(null)
  // Kept here so they survive the editor's reload after a save: the message and the open step.
  const [flash, setFlash] = useState(null)
  const [step, setStep] = useState('forms')
  // The editor reports its version and unsaved state so the header can host Publish.
  const [editorStatus, setEditorStatus] = useState(null)
  const [confirmPublish, setConfirmPublish] = useState(false)
  const navigate = useNavigate()

  return (
    <ResourceState resource={workflow} label="workflow" empty="Workflow not found." notFound="This workflow does not exist." loadingVariant="form">
      {(wf) => {
        const requested = params.get('version')
        const selected =
          wf.versions.find((v) => v.workflowVersionId === requested) ??
          wf.versions.find((v) => OPEN.includes(v.lifecycleState)) ??
          wf.versions.find((v) => v.lifecycleState === 'PUBLISHED') ??
          wf.versions[0] ??
          null
        const select = (id) => setParams(id ? { version: id } : {}, { replace: true })
        // Publish (no review) belongs in the header, next to Activate/Deactivate. The editor
        // reports the loaded version so we use its current rowVersion and unsaved state.
        const submitAction =
          selected && editorStatus?.versionId === selected.workflowVersionId
            ? publicationActions(selected, { can, userId: user?.id ?? null, keys: PUBLICATION_KEYS }).find((item) => item.action === 'publish-now')
            : null
        const submit = async () => {
          const outcome = await action.run(
            () => wf2Service.workflowAction(wf.workflowId, selected.workflowVersionId, submitAction.action, { rowVersion: editorStatus.rowVersion }),
            { success: (value) => `Version ${value.versionNo} is now ${value.lifecycleState.toLowerCase()}.` },
          )
          setConfirmPublish(false)
          if (outcome.status === 'success') {
            setEditorStatus(null)
            workflow.reload()
            select(selected.workflowVersionId)
          }
        }
        return (
          <Wf2Page
            eyebrow="Workflow Manager V2 · Workflow"
            title={wf.workflowName}
            description={wf.description || `Code ${wf.workflowCode}`}
            actions={
              <>
                <Link className="btn-secondary" to={PATHS.workflows}>
                  <OrvexaIcon name="arrow-left" className="size-4" /> All workflows
                </Link>
                {selected && can(WF2.WORKFLOWS_CREATE) && (
                  <button type="button" className="btn-secondary" onClick={() => { action.reset(); setCopy({ workflowName: `${wf.workflowName} (copy)`, workflowCode: suggestCode(`${wf.workflowName} copy`), codeAuto: true, fromVersionId: selected.workflowVersionId }) }}>
                    <OrvexaIcon name="copy" className="size-4" /> Copy to a new workflow
                  </button>
                )}
                {can(WF2.WORKFLOWS_UPDATE) && (
                  <button type="button" className="btn-secondary" onClick={() => { action.reset(); setConfirmActive(true) }}>
                    {wf.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                )}
                {submitAction && (
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={editorStatus.dirty || action.pending}
                    title={editorStatus.dirty ? 'Save or discard your changes first.' : undefined}
                    onClick={() => setConfirmPublish(true)}
                  >
                    <OrvexaIcon name="rocket" className="size-4" /> {submitAction.label}
                  </button>
                )}
              </>
            }
          >
            <Wf2Feedback feedback={confirmActive ? null : action.feedback} />
            <div className="zrv-wf2-versions-bar">
              <ActiveBadge active={wf.isActive} />
              <nav className="zrv-wf2-versions" aria-label="Versions">
                {wf.versions.map((v) => (
                  <button key={v.workflowVersionId} type="button" className="zrv-wf2-version" aria-current={v.workflowVersionId === selected?.workflowVersionId ? 'true' : undefined} onClick={() => { setFlash(null); select(v.workflowVersionId) }}>
                    Version {v.versionNo} <LifecycleBadge state={v.lifecycleState} />
                  </button>
                ))}
              </nav>
            </div>
            {selected ? (
              <VersionDesigner
                key={`${selected.workflowVersionId}:${selected.rowVersion}`}
                workflow={wf}
                meta={selected}
                hasOpenVersion={wf.versions.some((v) => OPEN.includes(v.lifecycleState))}
                carry={{ flash, setFlash, step, setStep }}
                onEditorStatus={setEditorStatus}
                onChanged={(id) => {
                  workflow.reload()
                  select(id)
                }}
              />
            ) : (
              <Panel><p className="zrv-admin-state">This workflow has no versions.</p></Panel>
            )}
            {copy && (
              <ConfirmDialog
                title="Copy to a new workflow"
                description="The design of the selected version is copied into a new, independent workflow. Form bindings are not copied, so the original keeps serving its forms."
                confirmLabel="Create copy"
                pending={action.pending}
                confirmDisabled={!copy.workflowName.trim() || Boolean(codeProblem(copy.workflowCode))}
                onClose={() => setCopy(null)}
                onConfirm={async () => {
                  const outcome = await action.run(() =>
                    wf2Service.cloneWorkflow(wf.workflowId, { workflowName: copy.workflowName.trim(), workflowCode: copy.workflowCode.trim(), fromVersionId: copy.fromVersionId }),
                  )
                  if (outcome.status === 'success') {
                    setCopy(null)
                    navigate(PATHS.workflow(outcome.value.workflowId))
                  }
                }}
              >
                <NameCodeFields
                  prefix="wf2-copy"
                  value={{ name: copy.workflowName, code: copy.workflowCode, codeAuto: copy.codeAuto }}
                  codeError={action.fieldErrors.workflowCode}
                  disabled={action.pending}
                  onChange={(next) => setCopy({ ...copy, workflowName: next.name, workflowCode: next.code, codeAuto: next.codeAuto })}
                />
              </ConfirmDialog>
            )}
            {confirmPublish && submitAction && (
              <ConfirmDialog
                title={`Publish version ${selected.versionNo}?`}
                description="It is checked once more, then forms linked to it use it. No approval is needed. A published version cannot change; make a new version to change it later. The form still has to be switched on before real requests use it."
                confirmLabel="Publish"
                pending={action.pending}
                onClose={() => setConfirmPublish(false)}
                onConfirm={submit}
              />
            )}
            {confirmActive && (
              <ConfirmDialog
                title={wf.isActive ? `Deactivate ${wf.workflowCode}?` : `Activate ${wf.workflowCode}?`}
                description={wf.isActive ? 'A workflow with a published version cannot be deactivated; retire that version first.' : 'The workflow can again receive new versions.'}
                confirmLabel={wf.isActive ? 'Deactivate' : 'Activate'}
                danger={wf.isActive}
                pending={action.pending}
                onClose={() => setConfirmActive(false)}
                onConfirm={async () => {
                  const outcome = await action.run(() => wf2Service.setWorkflowActive(wf.workflowId, !wf.isActive, wf.rowVersion), { success: 'Workflow updated.' })
                  if (outcome.status === 'success') setConfirmActive(false)
                  if (outcome.status !== 'ignored') workflow.reload()
                }}
              />
            )}
          </Wf2Page>
        )
      }}
    </ResourceState>
  )
}

function VersionDesigner({ workflow, meta, hasOpenVersion, carry, onEditorStatus, onChanged }) {
  const version = useResource(`wf2-wfv:${meta.workflowVersionId}:${meta.rowVersion}`, (signal) =>
    wf2Service.getWorkflowVersion(workflow.workflowId, meta.workflowVersionId, { signal }),
  )
  const history = useResource(`wf2-wfv-history:${meta.workflowVersionId}:${meta.rowVersion}`, (signal) =>
    wf2Service.workflowHistory(workflow.workflowId, meta.workflowVersionId, { signal }),
  )
  const resolvers = useResource('wf2-resolvers', (signal) => wf2Service.resolvers({ signal }))
  const roles = useResource('wf2-roles', (signal) => wf2Service.listRoles({ signal }))
  const { can } = usePermissions()
  const templates = useResource(can(WF2.TEMPLATES_VIEW) ? 'wf2-active-templates' : null, (signal) =>
    wf2Service.listTemplates({ pageSize: 100, status: 'ACTIVE', sortBy: 'TEMPLATE_NAME' }, { signal }),
  )
  const forms = useResource('wf2-active-forms', (signal) => wf2Service.listForms({ pageSize: 100, status: 'ACTIVE', sortBy: 'FORM_NAME' }, { signal }))
  return (
    <ResourceState resource={version} label="workflow version" empty="" isEmpty={() => false} loadingVariant="form">
      {(detail) => (
        <>
        <LookupProblem
          items={[
            { resource: resolvers, label: 'approver types' },
            { resource: roles, label: 'roles' },
            { resource: forms, label: 'forms' },
            { resource: templates, label: 'email templates' },
          ]}
        />
        <Designer
          key={detail.rowVersion}
          workflow={workflow}
          detail={detail}
          history={history}
          hasOpenVersion={hasOpenVersion}
          lookups={{ resolvers: resolvers.data ?? [], roles: roles.data ?? [], forms: forms.data?.items ?? [], templates: templates.data?.items ?? [] }}
          carry={carry}
          onEditorStatus={onEditorStatus}
          onChanged={onChanged}
        />
        </>
      )}
    </ResourceState>
  )
}

function Designer({ workflow, detail, history, hasOpenVersion, lookups, carry, onEditorStatus, onChanged }) {
  const { can } = usePermissions()
  const { user } = useAuth()
  const action = useWf2Action()
  const initial = {
    designMode: detail.designMode,
    config: detail.config,
    bindings: detail.bindings,
    effectiveFrom: detail.effectiveFrom,
    effectiveTo: detail.effectiveTo,
  }
  const [design, setDesign] = useState(initial)
  const { step, setStep } = carry
  const [routeIndex, setRouteIndex] = useState(0)
  const [findingPath, setFindingPath] = useState(null)
  const [saveIssues, setSaveIssues] = useState([])
  const [confirmDelete, setConfirmDelete] = useState(false)
  const editable = detail.lifecycleState === 'DRAFT' && can(WF2.WORKFLOWS_UPDATE)
  const dirty = JSON.stringify(design) !== JSON.stringify(initial)
  // Let the page header offer Publish for this version. The rowVersion is the one
  // loaded by the editor, so a concurrent change is reported instead of silently overwritten.
  useEffect(() => {
    onEditorStatus({ versionId: detail.workflowVersionId, rowVersion: detail.rowVersion, dirty })
  }, [onEditorStatus, detail.workflowVersionId, detail.rowVersion, dirty])
  useEffect(() => () => onEditorStatus(null), [onEditorStatus])
  const findings = [...detail.findings, ...saveIssues]
  const counts = designFindingsByStep(findings)
  const readOnly = !editable || action.pending
  const ctx = { ...lookups, readOnly, routeIndex, setRouteIndex }
  const ids = { workflowId: workflow.workflowId, versionId: detail.workflowVersionId }
  // After a change the page reloads and this editor is replaced; the message is carried over.
  const changed = (id, message) => {
    carry.setFlash(message ? { kind: 'success', message, details: [] } : null)
    onChanged(id)
  }
  const reload = () => changed(ids.versionId, null)

  const save = async () => {
    const outcome = await action.run(() => wf2Service.updateWorkflowVersion(ids.workflowId, ids.versionId, design, detail.rowVersion))
    if (outcome.status === 'success') {
      setSaveIssues([])
      changed(ids.versionId, 'Draft saved and checked.')
    } else if (outcome.status === 'failed' && outcome.error?.status === 400) {
      const issues = (outcome.error.details ?? []).map((item) => ({
        severity: 'ERROR',
        code: 'INVALID_INPUT',
        path: String(item.field ?? 'review').replace(/^config\./, ''),
        message: item.message,
      }))
      setSaveIssues(issues)
      if (issues[0]) openFinding(issues[0].path)
    }
  }

  const steps = designSteps(design.designMode)
  const shown = steps.some((s) => s.key === step) ? step : 'levels'
  const stepIndex = steps.findIndex((s) => s.key === shown)
  const current = steps[stepIndex]
  const Current = STEPS[shown]
  // In Standard mode "Paths" is hidden; its findings are shown under Approvers.
  const stepOf = (path) => {
    const key = designStepOf(path)
    return key === 'routes' && design.designMode !== 'ADVANCED' ? 'levels' : key
  }
  const openFinding = (path) => {
    const route = findingRouteIndex(path)
    if (route !== null) setRouteIndex(route)
    setStep(stepOf(path))
    setFindingPath(path)
  }
  useEffect(() => {
    if (!findingPath) return
    const frame = requestAnimationFrame(() => {
      const nodes = [...document.querySelectorAll('[data-wf2-path]')]
      const target = nodes
        .filter((node) => findingPath === node.dataset.wf2Path || findingPath.startsWith(`${node.dataset.wf2Path}.`) || findingPath.startsWith(`${node.dataset.wf2Path}[`))
        .sort((a, b) => b.dataset.wf2Path.length - a.dataset.wf2Path.length)[0]
      if (target) {
        target.scrollIntoView({ block: 'center', behavior: 'smooth' })
        const control = target.matches('input, select, button') ? target : target.querySelector('input, select, button')
        control?.focus({ preventScroll: true })
      }
      setFindingPath(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [findingPath, shown, routeIndex])
  const stepCounts = (key) =>
    key === 'levels' && design.designMode !== 'ADVANCED'
      ? { errors: counts.levels.errors + counts.routes.errors, warnings: counts.levels.warnings + counts.routes.warnings }
      : counts[key]
  const errors = findings.filter((f) => f.severity === 'ERROR').length
  const canNewVersion = !hasOpenVersion && workflow.isActive && can(WF2.WORKFLOWS_CREATE)
  const canDeleteDraft = detail.lifecycleState === 'DRAFT' && can(WF2.WORKFLOWS_DELETE)
  const canSubmit = can(WF2.WORKFLOWS_UPDATE)
  // Publish lives in the page header; the sidebar keeps the remaining actions (Retire).
  const sidebarActions = publicationActions(detail, { can, userId: user?.id ?? null, keys: PUBLICATION_KEYS })
    .filter((item) => item.action !== 'publish-now')

  return (
    <>
      <IssuesProvider value={findings}>
      <div className="zrv-wf2-mapwork">
        <section className="zrv-admin-panel zrv-wf2-mapmain" aria-label="Workflow designer">
          <Wf2Feedback
            feedback={confirmDelete ? null : (action.feedback ?? carry.flash)}
            onDismiss={() => { action.setFeedback(null); carry.setFlash(null) }}
            onReload={reload}
            focus
          />
          <nav className="zrv-wf2-tabs zrv-wf2-stepper zrv-wf2-mapsteps" aria-label="Designer steps">
            {steps.map((s, index) => {
              const c = stepCounts(s.key)
              return (
                <button key={s.key} type="button" className="zrv-wf2-tab" data-state={c.errors ? 'todo' : 'none'} aria-current={shown === s.key ? 'step' : undefined} onClick={() => setStep(s.key)}>
                  <span className="zrv-wf2-tab__no">{index + 1}</span>
                  <span className="zrv-wf2-tab__label">
                    {s.label}
                    {s.optional && <small>Optional</small>}
                  </span>
                  <StepDot counts={c} />
                </button>
              )
            })}
          </nav>

          <div className="zrv-wf2-mapmain__head">
            <div>
              <span className="zrv-wf2-mapmain__count">
                Step {stepIndex + 1} of {steps.length}
                {current.optional && <span className="zrv-wf2-mapmain__optional">Optional</span>}
              </span>
              <h2>{current.label}</h2>
              <p>{current.hint}</p>
            </div>
          </div>
          {!editable && (
            <p className="zrv-wf2-mapmain__readonly">
              <OrvexaIcon name="lock" className="size-4" /> Read only. A published version never changes; use New version to change it.
            </p>
          )}
          <div className="zrv-wf2-guide">
            <span className="zrv-wf2-guide__title">
              <OrvexaIcon name="lightbulb" className="size-4" /> What to do here
            </span>
            <ol>
              {current.guide.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ol>
          </div>

          <div className="zrv-wf2-mapmain__body">
            {shown === 'review' ? (
              <div className="zrv-wf2-step">
                <h3 className="zrv-wf2-h3">Who would approve? Try a request</h3>
                <WhoApproves workflowId={ids.workflowId} versionId={ids.versionId} config={detail.config} bindings={detail.bindings} dirty={dirty} />
                <details className="zrv-wf2-more">
                  <summary>Start or end date (optional)</summary>
                  <div className="zrv-wf2-form-grid">
                    {[
                      ['effectiveFrom', 'Starts on'],
                      ['effectiveTo', 'Ends on'],
                    ].map(([key, label]) => (
                      <div key={key} className="field zrv-admin-field">
                        <label htmlFor={`wf2-${key}`}>{label}</label>
                        <input id={`wf2-${key}`} className="ux-input" type="date" value={dateInput(design[key])} disabled={readOnly} onChange={(e) => setDesign({ ...design, [key]: isoFromDate(e.target.value) })} />
                      </div>
                    ))}
                  </div>
                </details>
              </div>
            ) : (
              <Current design={design} onChange={(next) => { setSaveIssues([]); setDesign(next) }} ctx={ctx} />
            )}
          </div>

          <div className="zrv-wf2-mapmain__nav">
            <button type="button" className="btn-secondary" disabled={stepIndex <= 0} onClick={() => setStep(steps[stepIndex - 1].key)}>
              <OrvexaIcon name="arrow-left" className="size-4" /> Back
            </button>
            <span>Step {stepIndex + 1} of {steps.length}</span>
            {stepIndex < steps.length - 1 ? (
              <button type="button" className="btn-primary" onClick={() => setStep(steps[stepIndex + 1].key)}>
                Next: {steps[stepIndex + 1].label} <OrvexaIcon name="arrow-right" className="size-4" />
              </button>
            ) : (
              <span />
            )}
          </div>
        </section>

        <aside className="zrv-wf2-mapside zrv-wf2-designside" aria-label="Save, checks and publication">
          <section className="zrv-wf2-mapside__card zrv-wf2-mapside__savecard zrv-wf2-designside__save">
            {editable && (
              <div className="zrv-wf2-designside__status">
                <DraftStatus dirty={dirty} />
              </div>
            )}
            {editable && <DraftSaveActions dirty={dirty} pending={action.pending} onDiscard={() => { setSaveIssues([]); setDesign(initial) }} onSave={save} />}
            {(canNewVersion || canDeleteDraft) && (
              <div className="zrv-wf2-mapside__more">
                {canNewVersion && (
                  <button
                    type="button"
                    className="zrv-admin-link"
                    disabled={action.pending}
                    onClick={async () => {
                      const outcome = await action.run(() => wf2Service.createWorkflowVersion(ids.workflowId, ids.versionId))
                      if (outcome.status === 'success') changed(outcome.value.workflowVersionId, `Version ${outcome.value.versionNo} created as a draft.`)
                    }}
                  >
                    <OrvexaIcon name="copy" className="size-4" /> New version
                  </button>
                )}
                {canDeleteDraft && (
                  <button type="button" className="zrv-wf2-remove" disabled={action.pending} onClick={() => setConfirmDelete(true)}>
                    <OrvexaIcon name="trash-2" className="size-4" /> Delete draft
                  </button>
                )}
              </div>
            )}
          </section>

          <section className="zrv-wf2-mapside__card zrv-wf2-designside__checks" aria-labelledby="wf2-checks-title">
            <div className="zrv-wf2-mapside__head">
              <h2 id="wf2-checks-title">Checks</h2>
              <span className={`zrv-wf2-mapside__score${errors ? '' : ' is-done'}`}>{errors ? `${errors} to fix` : 'Ready'}</span>
            </div>
            {dirty && <p className="zrv-wf2-mapside__note">Save to check your changes.</p>}
            <div className="zrv-wf2-designside__scroll">
              <FindingsPanel findings={findings} stepOf={stepOf} steps={steps} onOpen={openFinding} />
            </div>
          </section>

          <section className="zrv-wf2-mapside__card" aria-labelledby="wf2-publish-title">
            <div className="zrv-wf2-mapside__head">
              <h2 id="wf2-publish-title">Publish</h2>
            </div>
            <PublicationBar
              actions={sidebarActions}
              pending={action.pending}
              disabled={dirty}
              note={
                !sidebarActions.length && OPEN.includes(detail.lifecycleState) && canSubmit
                  ? dirty
                    ? 'Save or discard your changes first, then select Publish at the top of the page.'
                    : 'Select Publish at the top of the page. No approval is needed.'
                  : dirty && sidebarActions.length
                    ? 'Save or discard your changes first.'
                    : undefined
              }
              onReload={reload}
              onAction={async (path, comment) => {
                const outcome = await action.run(() =>
                  wf2Service.workflowAction(ids.workflowId, ids.versionId, path, { rowVersion: detail.rowVersion, comment }),
                )
                if (outcome.status === 'success') changed(ids.versionId, `Version ${outcome.value.versionNo} is now ${outcome.value.lifecycleState.toLowerCase()}.`)
                return outcome
              }}
            />
            <ResourceState resource={history} label="history" empty="" isEmpty={(items) => !items.length} loadingVariant="inline">
              {(items) => (
                <details className="zrv-wf2-mapside__history">
                  <summary>History ({items.length})</summary>
                  <ol>
                    {items.map((item) => (
                      <li key={item.reviewId}>
                        <b>{item.action.replace('_', ' ').toLowerCase()}</b> <small>by {item.actorName ?? 'unknown'} · {formatInstant(item.actedAt)}</small>
                        {item.comment && <q>{item.comment}</q>}
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </ResourceState>
          </section>

          <section className="zrv-wf2-mapside__card" aria-labelledby="wf2-route-title">
            <div className="zrv-wf2-mapside__head">
              <h2 id="wf2-route-title">Approval route</h2>
              {dirty && <span className="zrv-wf2-designside__live">Live</span>}
            </div>
            <RouteCard config={design.config} designMode={design.designMode} roles={lookups.roles} onOpen={setStep} />
          </section>
        </aside>
      </div>
      </IssuesProvider>

      {confirmDelete && (
        <ConfirmDialog
          title={`Delete draft version ${detail.versionNo}?`}
          description="The draft, its design and its form bindings are removed. Published versions are not affected."
          confirmLabel="Delete draft"
          danger
          pending={action.pending}
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            const outcome = await action.run(() => wf2Service.deleteWorkflowVersion(ids.workflowId, ids.versionId, detail.rowVersion))
            if (outcome.status === 'success') {
              setConfirmDelete(false)
              onChanged(null)
            }
          }}
        />
      )}
    </>
  )
}
