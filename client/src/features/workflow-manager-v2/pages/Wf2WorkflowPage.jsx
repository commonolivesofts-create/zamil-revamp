import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useBlocker, useNavigate, useParams, useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import useAuth from '@/features/auth/useAuth.js'
import usePermissions from '@/features/access/usePermissions.js'
import {
  ActiveBadge,
  ConfirmDialog,
  Panel,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { DraftSaveActions, DraftStatus } from '../components/DraftActions.jsx'
import FindingsPanel from '../components/FindingsPanel.jsx'
import SetupTrail from '../components/SetupTrail.jsx'
import useFormSetup from '../useFormSetup.js'
import {
  LifecycleBadge,
  LookupProblem,
  StepDot,
  Wf2Feedback,
  Wf2Page,
} from '../components/Wf2Ui.jsx'
import { ActionsStep, ApprovalStep, EmailsStep, FormsStep } from '../designer/DesignerSteps.jsx'
import { IssuesProvider } from '../designer/designIssues.js'
import RouteCard from '../designer/RouteCard.jsx'
import useWhoProbe from '../designer/useWhoProbe.js'
import { NameCodeFields } from '../components/Wf2Fields.jsx'
import useWf2Action from '../useWf2Action.js'
import {
  designFindingsByStep,
  designStepOf,
  designSteps,
  findingRouteIndex,
} from '../wf2DesignModel.js'
import { publicationActions } from '../wf2MappingModel.js'
import { PATHS, WF2, suggestCode, codeProblem } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'
import '@/styles/workflow-manager-v2.css'
import EmptyState from '@/components/feedback/EmptyState.jsx'

// Only the Review step shows it; its chunk is preloaded when that tab is hovered or focused.
const loadWhoApproves = () => import('../designer/WhoApproves.jsx')
const WhoApproves = lazy(loadWhoApproves)

const OPEN = ['DRAFT', 'REVIEW', 'APPROVED']
const NO_FINDINGS = Object.freeze([])
const PUBLICATION_KEYS = {
  SUBMIT: WF2.PUBLICATION_SUBMIT,
  APPROVE: WF2.PUBLICATION_APPROVE,
  REJECT: WF2.PUBLICATION_REJECT,
  RELEASE: WF2.PUBLICATION_RELEASE,
  CLOSE: WF2.PUBLICATION_CLOSE,
  // No reviews: the designer publishes (2026-11-27).
  DIRECT: WF2.WORKFLOWS_UPDATE,
}
const STEPS = { forms: FormsStep, levels: ApprovalStep, actions: ActionsStep, emails: EmailsStep }
const dateInput = (iso) => (iso ? iso.slice(0, 10) : '')
const isoFromDate = (value) => (value ? new Date(`${value}T00:00:00`).toISOString() : null)

/** Shared head of the designer's side cards: icon, title, one-line context and a status slot. */
function CardHead({ icon, tone = 'primary', id, title, subtitle, aside }) {
  return (
    <div className="zrv-wf2-cardhead">
      <span className="zrv-wf2-cardhead__icon" data-tone={tone} aria-hidden="true">
        <OrvexaIcon name={icon} />
      </span>
      <div className="zrv-wf2-cardhead__text">
        <h2 id={id}>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {aside && <div className="zrv-wf2-cardhead__aside">{aside}</div>}
    </div>
  )
}

// /workflow-manager-v2/workflows/:workflowId (WORKFLOWS:VIEW): the workflow, its versions and
// the guided designer of the selected version.
export default function Wf2WorkflowPage() {
  const { workflowId } = useParams()
  const [params, setParams] = useSearchParams()
  const workflow = useResource(`wf2-workflow:${workflowId}`, (signal) =>
    wf2Service.getWorkflow(workflowId, { signal }),
  )
  const { can } = usePermissions()
  // The designer's lookups do not depend on the workflow, so they load alongside it and are
  // kept when the designer is replaced after a save.
  const resolvers = useResource('wf2-resolvers', (signal) => wf2Service.resolvers({ signal }))
  const roles = useResource('wf2-roles', (signal) => wf2Service.listRoles({ signal }))
  const templates = useResource(can(WF2.TEMPLATES_VIEW) ? 'wf2-active-templates' : null, (signal) =>
    wf2Service.listTemplates(
      { pageSize: 100, status: 'ACTIVE', sortBy: 'TEMPLATE_NAME' },
      { signal },
    ),
  )
  const forms = useResource('wf2-active-forms', (signal) =>
    wf2Service.listForms({ pageSize: 100, status: 'ACTIVE', sortBy: 'FORM_NAME' }, { signal }),
  )
  const lookupResources = { resolvers, roles, templates, forms }
  // A saved draft comes back from the server with its new row version and checks; it seeds the
  // reloaded version so the save does not fetch the same version again.
  const savedVersion = useRef(null)
  const { user } = useAuth()
  const action = useWf2Action()
  const [confirmActive, setConfirmActive] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [copy, setCopy] = useState(null)
  // Kept here so they survive the editor's reload after a save: the message and the open step.
  const [flash, setFlash] = useState(null)
  // ?step= opens a designer step directly (the set-up trail opens "Test and publish" this way).
  const [step, setStep] = useState(() => params.get('step') || 'forms')
  const urlStep = params.get('step')
  const activeStep = urlStep || step
  // Once the user picks a step themselves, drop the URL override so their choice sticks.
  const changeStep = (next) => {
    setStep(next)
    if (urlStep)
      setParams(
        (current) => {
          const updated = new URLSearchParams(current)
          updated.delete('step')
          return updated
        },
        { replace: true },
      )
  }
  // Arriving from a form's set-up (?forForm=): show its trail and return to it after publishing.
  const forFormId = params.get('forForm')
  const setup = useFormSetup(forFormId)
  const [confirmCopy, setConfirmCopy] = useState(false)
  // The editor reports its version and unsaved state so the header can host Publish.
  const [editorStatus, setEditorStatus] = useState(null)
  const [publishFindings, setPublishFindings] = useState(null)
  const [confirmPublish, setConfirmPublish] = useState(false)
  const navigate = useNavigate()
  const hasUnsavedChanges = Boolean(editorStatus?.dirty)
  const allowNextNavigation = useRef(false)
  const shouldBlockNavigation = useCallback(() => {
    if (!hasUnsavedChanges) return false
    if (allowNextNavigation.current) {
      allowNextNavigation.current = false
      return false
    }
    return true
  }, [hasUnsavedChanges])
  const blocker = useBlocker(shouldBlockNavigation)

  useEffect(() => {
    if (!hasUnsavedChanges) return undefined
    const warnBeforeLeave = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeLeave)
    return () => window.removeEventListener('beforeunload', warnBeforeLeave)
  }, [hasUnsavedChanges])

  return (
    <ResourceState
      resource={workflow}
      label="workflow"
      empty="Workflow not found."
      notFound="This workflow does not exist."
      loadingVariant="form"
    >
      {(wf) => {
        const requested = params.get('version')
        const selected =
          wf.versions.find((v) => v.workflowVersionId === requested) ??
          wf.versions.find((v) => OPEN.includes(v.lifecycleState)) ??
          wf.versions.find((v) => v.lifecycleState === 'PUBLISHED') ??
          wf.versions[0] ??
          null
        const currentPublishFindings =
          selected && publishFindings?.versionId === selected.workflowVersionId
            ? publishFindings.items
            : NO_FINDINGS
        const select = (id) =>
          setParams(
            (current) => {
              const next = new URLSearchParams(current)
              if (id) next.set('version', id)
              else next.delete('version')
              return next
            },
            { replace: true },
          )
        const copySelected = () => {
          action.reset()
          setCopy({
            workflowName: `${wf.workflowName} (copy)`,
            workflowCode: suggestCode(`${wf.workflowName} copy`),
            codeAuto: true,
            fromVersionId: selected.workflowVersionId,
          })
        }
        const chooseVersion = (versionId) => {
          if (versionId !== selected.workflowVersionId) {
            setFlash(null)
            select(versionId)
          }
        }
        // Publish (no review) belongs in the header, next to Activate/Deactivate. The editor
        // reports the loaded version so we use its current rowVersion and unsaved state.
        const submitAction =
          selected && editorStatus?.versionId === selected.workflowVersionId
            ? publicationActions(selected, {
                can,
                userId: user?.id ?? null,
                keys: PUBLICATION_KEYS,
              }).find((item) => item.action === 'publish-now')
            : null
        const publishBlockReason = editorStatus?.dirty
          ? 'Save draft to run the checks before publishing.'
          : editorStatus?.errors > 0
            ? `Fix ${editorStatus.errors} blocking ${editorStatus.errors === 1 ? 'check' : 'checks'} before publishing.`
            : null
        const submit = async () => {
          const outcome = await action.run(
            () =>
              wf2Service.workflowAction(
                wf.workflowId,
                selected.workflowVersionId,
                submitAction.action,
                { rowVersion: editorStatus.rowVersion },
              ),
            {
              success: (value) =>
                `Version ${value.versionNo} is now ${value.lifecycleState.toLowerCase()}.`,
            },
          )
          setConfirmPublish(false)
          if (outcome.status === 'success') {
            setPublishFindings(null)
            setEditorStatus(null)
            if (forFormId) {
              // Published from the set-up flow: back to the form, whose last step is Go live.
              setup.reload()
              navigate(PATHS.form(forFormId))
              return
            }
            workflow.reload()
            select(selected.workflowVersionId)
          } else if (
            outcome.status === 'failed' &&
            ['VERSION_NOT_VALID', 'VERSION_NOT_PUBLISHABLE'].includes(outcome.error?.code)
          ) {
            const items = (Array.isArray(outcome.error.details) ? outcome.error.details : [])
              .filter((item) => typeof item.path === 'string' && typeof item.message === 'string')
              .map((item) => ({
                severity: item.severity === 'WARNING' ? 'WARNING' : 'ERROR',
                code: String(item.code ?? 'PUBLISH_CHECK'),
                path: item.path,
                message: item.message,
              }))
            if (items.length) setPublishFindings({ versionId: selected.workflowVersionId, items })
          }
        }
        return (
          <Wf2Page
            eyebrow="Workflow Manager V2 · Workflow"
            title={wf.workflowName}
            description={wf.description || `Code ${wf.workflowCode}`}
            actions={
              <>
                {forFormId ? (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => navigate(PATHS.form(forFormId))}
                  >
                    <OrvexaIcon name="arrow-left" className="size-4" /> Form set-up
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => navigate(PATHS.workflows)}
                  >
                    <OrvexaIcon name="arrow-left" className="size-4" /> All workflows
                  </button>
                )}
                {selected && can(WF2.WORKFLOWS_CREATE) && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => (hasUnsavedChanges ? setConfirmCopy(true) : copySelected())}
                  >
                    <OrvexaIcon name="copy" className="size-4" /> Copy to a new workflow
                  </button>
                )}
                {can(WF2.WORKFLOWS_UPDATE) && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      action.reset()
                      setConfirmActive(true)
                    }}
                  >
                    {wf.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                )}
                {!wf.isActive && can(WF2.WORKFLOWS_DELETE) && (
                  <button
                    type="button"
                    className="btn-secondary zrv-admin-danger"
                    disabled={action.pending}
                    title="Permanently delete this workflow and free its code."
                    onClick={() => {
                      action.reset()
                      setConfirmDelete(true)
                    }}
                  >
                    <OrvexaIcon name="trash-2" className="size-4" /> Delete workflow
                  </button>
                )}
                {submitAction && (
                  <div className="zrv-wf2-headpublish">
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={Boolean(publishBlockReason) || action.pending}
                      title={publishBlockReason ?? undefined}
                      aria-describedby={publishBlockReason ? 'wf2-publish-help' : undefined}
                      onClick={() => setConfirmPublish(true)}
                    >
                      <OrvexaIcon name="rocket" className="size-4" /> {submitAction.label}
                    </button>
                    {publishBlockReason && (
                      <p id="wf2-publish-help" className="zrv-wf2-headpublish__help" role="status">
                        {editorStatus.dirty
                          ? 'Save draft to run publishing checks.'
                          : `Fix ${editorStatus.errors} blocking ${editorStatus.errors === 1 ? 'check' : 'checks'} before publishing.`}{' '}
                        <a href={editorStatus.dirty ? '#wf2-save-draft' : '#wf2-checks-title'}>
                          {editorStatus.dirty ? 'Save draft' : 'Review checks'}
                        </a>
                      </p>
                    )}
                  </div>
                )}
              </>
            }
          >
            <Wf2Feedback feedback={confirmActive ? null : action.feedback} />
            {setup.form.data && (
              <SetupTrail
                form={setup.form.data}
                workflows={setup.items}
                emailsConfigured={setup.emailsConfigured}
                here="workflow"
              />
            )}
            {selected ? (
              <VersionDesigner
                key={selected.workflowVersionId}
                workflow={wf}
                meta={selected}
                lookupResources={lookupResources}
                savedVersion={savedVersion}
                publicationFindings={currentPublishFindings}
                hasOpenVersion={wf.versions.some((v) => OPEN.includes(v.lifecycleState))}
                carry={{
                  flash,
                  setFlash,
                  step: activeStep,
                  setStep: changeStep,
                  connectedFormId: forFormId,
                  // The last step offers Publish too, so the flow ends where the user is.
                  publish: submitAction
                    ? {
                        label: submitAction.label,
                        blocked: publishBlockReason,
                        blockedHref: editorStatus.dirty ? '#wf2-save-draft' : '#wf2-checks-title',
                        blockedLinkLabel: editorStatus.dirty ? 'Go to Save draft' : 'Review Checks',
                        pending: action.pending,
                        open: () => setConfirmPublish(true),
                      }
                    : null,
                }}
                onEditorStatus={setEditorStatus}
                onSelectVersion={chooseVersion}
                onChanged={(id, saved) => {
                  savedVersion.current = saved
                    ? { key: `${id}:${saved.rowVersion}`, detail: saved }
                    : null
                  setPublishFindings(null)
                  setEditorStatus(null)
                  workflow.reload()
                  if (id !== selected.workflowVersionId) {
                    allowNextNavigation.current = hasUnsavedChanges
                    select(id)
                  }
                }}
              />
            ) : (
              <Panel>
                <EmptyState icon="history" title="This workflow has no versions" />
              </Panel>
            )}
            {copy && (
              <ConfirmDialog
                title="Copy to a new workflow"
                description="The design of the selected version is copied into a new, independent workflow. Form bindings are not copied, so the original keeps serving its forms."
                confirmLabel="Create copy"
                pending={action.pending}
                confirmDisabled={
                  !copy.workflowName.trim() || Boolean(codeProblem(copy.workflowCode))
                }
                onClose={() => setCopy(null)}
                onConfirm={async () => {
                  const outcome = await action.run(() =>
                    wf2Service.cloneWorkflow(wf.workflowId, {
                      workflowName: copy.workflowName.trim(),
                      workflowCode: copy.workflowCode.trim(),
                      fromVersionId: copy.fromVersionId,
                    }),
                  )
                  if (outcome.status === 'success') {
                    setCopy(null)
                    allowNextNavigation.current = hasUnsavedChanges
                    navigate(PATHS.workflow(outcome.value.workflowId))
                  }
                }}
              >
                <NameCodeFields
                  prefix="wf2-copy"
                  value={{
                    name: copy.workflowName,
                    code: copy.workflowCode,
                    codeAuto: copy.codeAuto,
                  }}
                  codeError={action.fieldErrors.workflowCode}
                  disabled={action.pending}
                  onChange={(next) =>
                    setCopy({
                      ...copy,
                      workflowName: next.name,
                      workflowCode: next.code,
                      codeAuto: next.codeAuto,
                    })
                  }
                />
              </ConfirmDialog>
            )}
            {blocker.state === 'blocked' && (
              <ConfirmDialog
                title="Discard unsaved changes?"
                description={
                  editorStatus?.dirty
                    ? 'Your unsaved edits will be discarded if you continue.'
                    : 'Your changes are saved. Continue to the page you selected.'
                }
                confirmLabel={editorStatus?.dirty ? 'Discard and continue' : 'Continue'}
                pending={Boolean(editorStatus?.pending)}
                onClose={() => blocker.reset()}
                onConfirm={() => blocker.proceed()}
              />
            )}
            {confirmCopy && (
              <ConfirmDialog
                title="Copy the saved version?"
                description="The new workflow will use the saved version. Your unsaved edits will not be included."
                confirmLabel="Continue to copy"
                pending={Boolean(editorStatus?.pending)}
                onClose={() => setConfirmCopy(false)}
                onConfirm={() => {
                  setConfirmCopy(false)
                  copySelected()
                }}
              />
            )}
            {confirmPublish && submitAction && (
              <ConfirmDialog
                title={`Publish version ${selected.versionNo}?`}
                description={`It is checked once more, then forms linked to it use it. No approval is needed. A published version cannot change; make a new version to change it later.${forFormId ? ' Next you return to the form to switch it on (Go live).' : ' The form still has to be switched on before real requests use it.'}`}
                confirmLabel="Publish"
                pending={action.pending}
                onClose={() => setConfirmPublish(false)}
                onConfirm={submit}
              />
            )}
            {confirmActive && (
              <ConfirmDialog
                title={
                  wf.isActive ? `Deactivate ${wf.workflowCode}?` : `Activate ${wf.workflowCode}?`
                }
                description={
                  wf.isActive
                    ? 'A workflow with a published version cannot be deactivated; retire that version first.'
                    : 'The workflow can again receive new versions.'
                }
                confirmLabel={wf.isActive ? 'Deactivate' : 'Activate'}
                danger={wf.isActive}
                pending={action.pending}
                onClose={() => setConfirmActive(false)}
                onConfirm={async () => {
                  const outcome = await action.run(
                    () => wf2Service.setWorkflowActive(wf.workflowId, !wf.isActive, wf.rowVersion),
                    { success: 'Workflow updated.' },
                  )
                  if (outcome.status === 'success') setConfirmActive(false)
                  if (outcome.status !== 'ignored') workflow.reload()
                }}
              />
            )}
            {confirmDelete && (
              <ConfirmDialog
                title={`Delete ${wf.workflowCode}?`}
                description={`This permanently removes ${wf.workflowName} and all ${wf.versions?.length ?? 0} of its versions, with their form bindings. The code ${wf.workflowCode} becomes available again, and this cannot be undone. A workflow already used by approval requests cannot be deleted; it stays deactivated for the approval history.`}
                confirmLabel="Delete workflow"
                danger
                pending={action.pending}
                onClose={() => setConfirmDelete(false)}
                onConfirm={async () => {
                  const outcome = await action.run(() => wf2Service.deleteWorkflow(wf.workflowId), {
                    success: 'Workflow deleted.',
                  })
                  if (outcome.status === 'success') navigate(PATHS.workflows)
                }}
              />
            )}
          </Wf2Page>
        )
      }}
    </ResourceState>
  )
}

function VersionDesigner({
  workflow,
  meta,
  lookupResources,
  savedVersion,
  publicationFindings,
  hasOpenVersion,
  carry,
  onEditorStatus,
  onSelectVersion,
  onChanged,
}) {
  const versionKey = `${meta.workflowVersionId}:${meta.rowVersion}`
  const version = useResource(`wf2-wfv:${versionKey}`, async (signal) => {
    // The draft just saved is exactly this row version: use the server's answer to the save.
    const saved = savedVersion.current
    if (saved?.key === versionKey) return saved.detail
    return wf2Service.getWorkflowVersion(workflow.workflowId, meta.workflowVersionId, { signal })
  })
  const { resolvers, roles, templates, forms } = lookupResources
  const { can } = usePermissions()
  // Start loading recent records while the earlier designer tabs are being filled in. Kept
  // across saves (keyed by the bound forms) and only for users who may see the result.
  // The last loaded bindings are kept while the next row version loads, so a save that leaves
  // the bound forms unchanged keeps the probe's key (and its result).
  const [probeBindings, setProbeBindings] = useState(undefined)
  if (version.data && version.data.bindings !== probeBindings)
    setProbeBindings(version.data.bindings)
  const whoProbe = useWhoProbe(probeBindings, can(WF2.MAPPINGS_VIEW))
  const lookups = useMemo(
    () => ({
      resolvers: resolvers.data ?? [],
      roles: roles.data ?? [],
      forms: forms.data?.items ?? [],
      templates: templates.data?.items ?? [],
    }),
    [resolvers.data, roles.data, forms.data, templates.data],
  )
  return (
    <ResourceState
      resource={version}
      label="workflow version"
      empty=""
      isEmpty={() => false}
      loadingVariant="form"
    >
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
            publicationFindings={publicationFindings}
            hasOpenVersion={hasOpenVersion}
            lookups={lookups}
            whoProbe={whoProbe}
            carry={carry}
            onEditorStatus={onEditorStatus}
            onSelectVersion={onSelectVersion}
            onChanged={onChanged}
          />
        </>
      )}
    </ResourceState>
  )
}

function Designer({
  workflow,
  detail,
  publicationFindings,
  hasOpenVersion,
  lookups,
  whoProbe,
  carry,
  onEditorStatus,
  onSelectVersion,
  onChanged,
}) {
  const { can } = usePermissions()
  const action = useWf2Action()
  // One object per loaded version (the editor is replaced when the version changes), so the
  // unchanged design is the same object and needs no comparison.
  const initial = useMemo(
    () => ({
      designMode: detail.designMode,
      config: detail.config,
      bindings: detail.bindings,
      effectiveFrom: detail.effectiveFrom,
      effectiveTo: detail.effectiveTo,
    }),
    [detail],
  )
  const initialJson = useMemo(() => JSON.stringify(initial), [initial])
  const [design, setDesign] = useState(initial)
  const { step, setStep } = carry
  const [routeIndex, setRouteIndex] = useState(0)
  const [findingPath, setFindingPath] = useState(null)
  const highlightTimer = useRef(0)
  const [showGuide, setShowGuide] = useState(false)
  const [saveIssues, setSaveIssues] = useState([])
  const [confirmDelete, setConfirmDelete] = useState(false)
  const editable = detail.lifecycleState === 'DRAFT' && can(WF2.WORKFLOWS_UPDATE)
  // Compared only when the design changes, not on every render (route selection, hover, ...).
  const dirty = useMemo(
    () => design !== initial && JSON.stringify(design) !== initialJson,
    [design, initial, initialJson],
  )
  const findings = useMemo(
    () => [...detail.findings, ...saveIssues, ...publicationFindings],
    [detail.findings, saveIssues, publicationFindings],
  )
  const counts = useMemo(() => designFindingsByStep(findings), [findings])
  const errors = useMemo(
    () => findings.filter((finding) => finding.severity === 'ERROR').length,
    [findings],
  )
  // Let the page header offer Publish for this version. The rowVersion is the one
  // loaded by the editor, so a concurrent change is reported instead of silently overwritten.
  useEffect(() => {
    onEditorStatus({
      versionId: detail.workflowVersionId,
      rowVersion: detail.rowVersion,
      dirty,
      errors,
      pending: action.pending,
    })
  }, [onEditorStatus, detail.workflowVersionId, detail.rowVersion, dirty, errors, action.pending])
  useEffect(() => () => onEditorStatus(null), [onEditorStatus])
  const readOnly = !editable || action.pending
  const ctx = useMemo(
    () => ({
      ...lookups,
      readOnly,
      routeIndex,
      setRouteIndex,
      connectedFormId: carry.connectedFormId,
    }),
    [lookups, readOnly, routeIndex, carry.connectedFormId],
  )
  const ids = { workflowId: workflow.workflowId, versionId: detail.workflowVersionId }
  // After a change the page reloads and this editor is replaced; the message is carried over.
  const changed = (id, message, saved = null) => {
    carry.setFlash(message ? { kind: 'success', message, details: [] } : null)
    onChanged(id, saved)
  }
  const reload = () => changed(ids.versionId, null)

  const save = async () => {
    const outcome = await action.run(() =>
      wf2Service.updateWorkflowVersion(ids.workflowId, ids.versionId, design, detail.rowVersion),
    )
    if (outcome.status === 'success') {
      setSaveIssues([])
      changed(ids.versionId, 'Draft saved and checked.', outcome.value)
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

  const steps = useMemo(() => designSteps(design.designMode), [design.designMode])
  const shown = steps.some((s) => s.key === step) ? step : 'levels'
  const stepIndex = steps.findIndex((s) => s.key === shown)
  const current = steps[stepIndex]
  const Current = STEPS[shown]
  // Paths and approvers are one step, so route findings open the Approval step.
  const stepOf = useCallback((path) => {
    const key = designStepOf(path)
    return key === 'routes' ? 'levels' : key
  }, [])
  const openFinding = useCallback(
    (path) => {
      const route = findingRouteIndex(path)
      // The design on screen may have fewer routes than the saved checks refer to.
      if (route !== null)
        setRouteIndex(Math.min(route, Math.max(design.config.routes.length - 1, 0)))
      setStep(stepOf(path))
      setFindingPath(path)
    },
    [design.config.routes.length, setRouteIndex, setStep, stepOf],
  )
  // A publish attempt is a one-off event: don't jump the user again when only the
  // route count (and therefore openFinding) changes during normal editing.
  const focusPublishedFinding = useEffectEvent((path) => openFinding(path))
  useEffect(() => {
    if (publicationFindings[0]) focusPublishedFinding(publicationFindings[0].path)
  }, [publicationFindings])
  useEffect(() => {
    if (!findingPath) return undefined
    // Wait for the step and route change to be committed before looking for the control.
    let frame = 0
    const focusIt = () => {
      const nodes = [...document.querySelectorAll('[data-wf2-path]')]
      const matches = nodes.filter(
        (node) =>
          findingPath === node.dataset.wf2Path ||
          findingPath.startsWith(`${node.dataset.wf2Path}.`) ||
          findingPath.startsWith(`${node.dataset.wf2Path}[`),
      )
      const control =
        matches.find(
          (node) => node.dataset.wf2Path === findingPath && node.matches('input, select, textarea'),
        ) ?? matches.sort((a, b) => b.dataset.wf2Path.length - a.dataset.wf2Path.length)[0]
      if (control) {
        const input = control.matches('input, select, textarea, button')
          ? control
          : control.querySelector('input, select, textarea, button')
        if (input && !input.disabled) {
          input.focus({ preventScroll: true })
          input.scrollIntoView({ block: 'center', behavior: 'smooth' })
        } else {
          control.scrollIntoView({ block: 'center', behavior: 'smooth' })
        }
        control.classList.add('is-finding-target')
        window.clearTimeout(highlightTimer.current)
        highlightTimer.current = window.setTimeout(
          () => control.classList.remove('is-finding-target'),
          4000,
        )
      }
      setFindingPath(null)
    }
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(focusIt)
    })
    return () => cancelAnimationFrame(frame)
  }, [findingPath, shown, routeIndex])
  useEffect(() => () => window.clearTimeout(highlightTimer.current), [])
  const stepCounts = (key) => {
    const own = counts[key] ?? { errors: 0, warnings: 0 }
    if (key !== 'levels') return own
    const routes = counts.routes ?? { errors: 0, warnings: 0 }
    return { errors: own.errors + routes.errors, warnings: own.warnings + routes.warnings }
  }
  const checkPercent = findings.length
    ? Math.round(((findings.length - errors) / findings.length) * 100)
    : 100
  const levelCount = design.config.routes.reduce((total, route) => total + route.levels.length, 0)
  const canNewVersion = !hasOpenVersion && workflow.isActive && can(WF2.WORKFLOWS_CREATE)
  const canDeleteDraft = detail.lifecycleState === 'DRAFT' && can(WF2.WORKFLOWS_DELETE)

  return (
    <>
      <IssuesProvider value={findings}>
        <nav
          className="zrv-wf2-tabs zrv-wf2-stepper zrv-wf2-designersteps"
          aria-label="Designer steps"
        >
          {steps.map((s, index) => {
            const c = stepCounts(s.key)
            return (
              <button
                key={s.key}
                type="button"
                className="zrv-wf2-tab"
                data-state={c.errors ? 'todo' : 'none'}
                aria-current={shown === s.key ? 'step' : undefined}
                onPointerEnter={s.key === 'review' ? loadWhoApproves : undefined}
                onFocus={s.key === 'review' ? loadWhoApproves : undefined}
                onClick={() => {
                  setStep(s.key)
                  setShowGuide(false)
                }}
              >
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
        <div className="zrv-wf2-mapwork">
          <section className="zrv-admin-panel zrv-wf2-mapmain" aria-label="Workflow designer">
            <Wf2Feedback
              feedback={confirmDelete ? null : (action.feedback ?? carry.flash)}
              onDismiss={() => {
                action.setFeedback(null)
                carry.setFlash(null)
              }}
              onReload={reload}
              focus
            />
            <div className="zrv-wf2-mapmain__head">
              <div>
                <span className="zrv-wf2-mapmain__count">
                  Step {stepIndex + 1} of {steps.length}
                  {current.optional && <span className="zrv-wf2-mapmain__optional">Optional</span>}
                </span>
                <h2>{current.label}</h2>
                <p>{current.hint}</p>
              </div>
              <div className="zrv-wf2-help">
                <button
                  type="button"
                  className="zrv-wf2-help__trigger"
                  aria-label="What to do here"
                  aria-expanded={showGuide}
                  title="What to do here"
                  onClick={() => setShowGuide((was) => !was)}
                >
                  <OrvexaIcon name="lightbulb" className="size-4" />
                </button>
                {showGuide && (
                  <div className="zrv-wf2-help__pop" role="tooltip">
                    <strong>What to do here</strong>
                    <ol>
                      {current.guide.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ol>
                    <button type="button" onClick={() => setShowGuide(false)}>
                      Got it
                    </button>
                  </div>
                )}
              </div>
            </div>
            {!editable && (
              <p className="zrv-wf2-mapmain__readonly">
                <OrvexaIcon name="lock" className="size-4" /> Read only. A published version never
                changes; use New version to change it.
              </p>
            )}

            <div className="zrv-wf2-mapmain__body">
              {shown === 'review' ? (
                <div className="zrv-wf2-step">
                  <Suspense fallback={null}>
                    <WhoApproves
                      workflowId={ids.workflowId}
                      versionId={ids.versionId}
                      config={detail.config}
                      bindings={detail.bindings}
                      dirty={dirty}
                      probe={whoProbe}
                    />
                  </Suspense>
                  <details className="zrv-wf2-more">
                    <summary>Start or end date (optional)</summary>
                    <div className="zrv-wf2-form-grid">
                      {[
                        ['effectiveFrom', 'Starts on'],
                        ['effectiveTo', 'Ends on'],
                      ].map(([key, label]) => (
                        <div key={key} className="field zrv-admin-field">
                          <label htmlFor={`wf2-${key}`}>{label}</label>
                          <input
                            id={`wf2-${key}`}
                            className="ux-input"
                            type="date"
                            value={dateInput(design[key])}
                            disabled={readOnly}
                            onChange={(e) =>
                              setDesign({ ...design, [key]: isoFromDate(e.target.value) })
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </details>
                </div>
              ) : (
                <Current
                  design={design}
                  onChange={(next) => {
                    setSaveIssues([])
                    setDesign(next)
                  }}
                  ctx={ctx}
                />
              )}
            </div>

            <div className="zrv-wf2-mapmain__nav">
              <button
                type="button"
                className="btn-secondary"
                disabled={stepIndex <= 0}
                onClick={() => setStep(steps[stepIndex - 1].key)}
              >
                <OrvexaIcon name="arrow-left" className="size-4" /> Back
              </button>
              <span>
                Step {stepIndex + 1} of {steps.length}
              </span>
              {stepIndex < steps.length - 1 ? (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setStep(steps[stepIndex + 1].key)}
                >
                  Next: {steps[stepIndex + 1].label}{' '}
                  <OrvexaIcon name="arrow-right" className="size-4" />
                </button>
              ) : carry.publish ? (
                <span className="zrv-wf2-navpublish">
                  {carry.publish.blocked && (
                    <small>
                      {carry.publish.blocked}{' '}
                      <a href={carry.publish.blockedHref}>{carry.publish.blockedLinkLabel}</a>
                    </small>
                  )}
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={Boolean(carry.publish.blocked) || carry.publish.pending}
                    onClick={carry.publish.open}
                  >
                    <OrvexaIcon name="rocket" className="size-4" /> {carry.publish.label}
                  </button>
                </span>
              ) : (
                <span />
              )}
            </div>
          </section>

          <aside
            className="zrv-wf2-mapside zrv-wf2-designside"
            aria-label="Save, checks and publication"
          >
            <section
              className="zrv-wf2-mapside__card zrv-wf2-mapside__savecard zrv-wf2-designside__save zrv-wf2-statuscard"
              aria-label="Workflow status and draft actions"
              id="wf2-save-draft"
              tabIndex={-1}
            >
              <CardHead
                icon="activity"
                title="Workflow status"
                subtitle={
                  workflow.isActive ? 'Available for new requests' : 'Paused for new requests'
                }
                aside={<ActiveBadge active={workflow.isActive} />}
              />
              <div className="zrv-wf2-statuscard__versions">
                <span className="zrv-wf2-cardlabel">Versions</span>
                <nav className="zrv-wf2-versions" aria-label="Versions">
                  {workflow.versions.map((v) => (
                    <button
                      key={v.workflowVersionId}
                      type="button"
                      className="zrv-wf2-version"
                      aria-current={
                        v.workflowVersionId === detail.workflowVersionId ? 'true' : undefined
                      }
                      onClick={() => onSelectVersion(v.workflowVersionId)}
                    >
                      Version {v.versionNo} <LifecycleBadge state={v.lifecycleState} />
                    </button>
                  ))}
                </nav>
              </div>
              {editable && (
                <div className="zrv-wf2-designside__status">
                  <DraftStatus dirty={dirty} />
                </div>
              )}
              {(editable || canDeleteDraft) && (
                <DraftSaveActions
                  dirty={dirty}
                  pending={action.pending}
                  canEdit={editable}
                  onDiscard={() => {
                    setSaveIssues([])
                    setDesign(initial)
                  }}
                  onSave={save}
                  leading={
                    canDeleteDraft ? (
                      <button
                        type="button"
                        className="zrv-wf2-remove zrv-wf2-remove--button"
                        disabled={action.pending}
                        onClick={() => setConfirmDelete(true)}
                      >
                        <OrvexaIcon name="trash-2" className="size-4" /> Delete draft
                      </button>
                    ) : null
                  }
                />
              )}
              {canNewVersion && (
                <div className="zrv-wf2-mapside__more">
                  <button
                    type="button"
                    className="zrv-admin-link"
                    disabled={action.pending}
                    onClick={async () => {
                      const outcome = await action.run(() =>
                        wf2Service.createWorkflowVersion(ids.workflowId, ids.versionId),
                      )
                      if (outcome.status === 'success')
                        changed(
                          outcome.value.workflowVersionId,
                          `Version ${outcome.value.versionNo} created as a draft.`,
                        )
                    }}
                  >
                    <OrvexaIcon name="copy" className="size-4" /> New version
                  </button>
                </div>
              )}
            </section>

            <section
              className="zrv-wf2-mapside__card zrv-wf2-designside__checks"
              aria-labelledby="wf2-checks-title"
            >
              <CardHead
                id="wf2-checks-title"
                icon={errors ? 'shield-alert' : 'shield-check'}
                tone={errors ? 'warn' : 'good'}
                title="Checks"
                subtitle={errors ? 'Fix these before publishing' : 'Everything looks good'}
                aside={
                  <span className={`zrv-wf2-mapside__score${errors ? '' : ' is-done'}`}>
                    {errors ? `${errors} to fix` : 'Ready'}
                  </span>
                }
              />
              <div
                className="zrv-wf2-checkmeter"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={checkPercent}
                aria-label="Checks readiness"
              >
                <span style={{ width: `${checkPercent}%` }} />
              </div>
              {dirty && <p className="zrv-wf2-mapside__note">Save to check your changes.</p>}
              <div className="zrv-wf2-designside__scroll">
                <FindingsPanel
                  findings={findings}
                  stepOf={stepOf}
                  steps={steps}
                  onOpen={openFinding}
                />
              </div>
            </section>

            <section
              className="zrv-wf2-mapside__card zrv-wf2-routecard"
              aria-labelledby="wf2-route-title"
            >
              <CardHead
                id="wf2-route-title"
                icon="route"
                tone="accent"
                title="Approval route"
                subtitle="Updates as you edit the design"
                aside={dirty && <span className="zrv-wf2-designside__live">Live</span>}
              />
              <RouteCard
                config={design.config}
                designMode={design.designMode}
                roles={lookups.roles}
                onOpen={setStep}
              />
              <p className="zrv-wf2-routecard__foot">
                <OrvexaIcon name="info" className="size-4" />
                {levelCount} approval level{levelCount === 1 ? '' : 's'} · select a level to edit it
              </p>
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
            const outcome = await action.run(() =>
              wf2Service.deleteWorkflowVersion(ids.workflowId, ids.versionId, detail.rowVersion),
            )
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
