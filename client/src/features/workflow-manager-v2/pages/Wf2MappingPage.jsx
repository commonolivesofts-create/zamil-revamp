import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import {
  ConfirmDialog,
  Panel,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import SetupTrail from '../components/SetupTrail.jsx'
import useFormSetup from '../useFormSetup.js'
import { Callout, LifecycleBadge, StepDot, Wf2Feedback, Wf2Page } from '../components/Wf2Ui.jsx'
import {
  FieldsStep,
  LinesStep,
  PreviewStep,
  RecordStep,
  RelatedStep,
  StatusStep,
} from '../mapping/MappingSteps.jsx'
import MappingSidebar from '../mapping/MappingSidebar.jsx'
import useSourceDetails, { columnsOf } from '../mapping/useSourceDetails.js'
import useWf2Action from '../useWf2Action.js'
import {
  STEPS,
  emptyConfig,
  findingsByStep,
  isEditable,
  liveChecks,
  objectsOf,
} from '../wf2MappingModel.js'
import { PATHS, WF2 } from '../wf2Model.js'
import { rememberForm } from '../wf2RecentForms.js'
import { wf2Service } from '../wf2Service.js'
import '@/styles/workflow-manager-v2.css'
import EmptyState from '@/components/feedback/EmptyState.jsx'

const OPEN = ['DRAFT', 'REVIEW', 'APPROVED']
const STEP_COMPONENTS = {
  record: RecordStep,
  related: RelatedStep,
  lines: LinesStep,
  fields: FieldsStep,
  status: StatusStep,
}

// /workflow-manager-v2/forms/:formId/mapping (MAPPINGS:VIEW): versions of the form's data
// mapping, the guided editor for a draft, live findings, a real-record preview and the
// maker/checker review and publication actions.
export default function Wf2MappingPage() {
  const { formId } = useParams()
  const [params, setParams] = useSearchParams()
  const setup = useFormSetup(formId)
  const form = setup.form
  const versions = useResource(`wf2-mappings:${formId}`, (signal) =>
    wf2Service.listMappings(formId, { signal }),
  )
  // Kept here so they survive the editor's reload after a save: the message and the open step.
  const [flash, setFlash] = useState(null)
  const [step, setStep] = useState('record')
  // A saved draft comes back with its new row version and checks; it seeds the reloaded version.
  const savedVersion = useRef(null)

  const list = versions.data ?? []
  const requested = params.get('version')
  const selected =
    list.find((v) => v.mappingId === requested) ??
    list.find((v) => OPEN.includes(v.lifecycleState)) ??
    list.find((v) => v.lifecycleState === 'PUBLISHED') ??
    list[0] ??
    null
  const select = (mappingId) =>
    setParams(mappingId ? { version: mappingId } : {}, { replace: true })

  return (
    <ResourceState
      resource={form}
      label="form"
      empty="Form not found."
      notFound="This form does not exist."
      loadingVariant="form"
    >
      {(record) => (
        <Wf2Page
          eyebrow={`Workflow Manager V2 · ${record.formName}`}
          title="Data mapping"
          description="Connect the form to its records and the values approvals and emails use."
          actions={
            <Link className="btn-secondary" to={PATHS.form(formId)}>
              <OrvexaIcon name="arrow-left" className="size-4" /> {record.formCode}
            </Link>
          }
        >
          <SetupTrail
            form={record}
            workflows={setup.items}
            emailsConfigured={setup.emailsConfigured}
            here="mapping"
          />
          <ResourceState
            resource={versions}
            label="mapping versions"
            empty=""
            isEmpty={() => false}
            loadingVariant="content"
            skeletonPageChrome={false}
          >
            {() =>
              list.length ? (
                <>
                  <nav className="zrv-wf2-versions" aria-label="Mapping versions">
                    {list.map((v) => (
                      <button
                        key={v.mappingId}
                        type="button"
                        className="zrv-wf2-version"
                        aria-current={v.mappingId === selected?.mappingId ? 'true' : undefined}
                        onClick={() => {
                          setFlash(null)
                          select(v.mappingId)
                        }}
                      >
                        Version {v.versionNo} <LifecycleBadge state={v.lifecycleState} />
                      </button>
                    ))}
                  </nav>
                  {selected && (
                    <VersionEditor
                      key={selected.mappingId}
                      savedVersion={savedVersion}
                      formId={formId}
                      form={record}
                      versionMeta={selected}
                      hasOpenVersion={list.some((v) => OPEN.includes(v.lifecycleState))}
                      carry={{ flash, setFlash, step, setStep }}
                      onChanged={(mappingId, saved) => {
                        savedVersion.current = saved
                          ? { key: `${mappingId}:${saved.rowVersion}`, detail: saved }
                          : null
                        versions.reload()
                        setup.reload()
                        select(mappingId)
                      }}
                    />
                  )}
                </>
              ) : (
                <StartMapping
                  formId={formId}
                  form={record}
                  onCreated={(mappingId) => {
                    versions.reload()
                    select(mappingId)
                  }}
                />
              )
            }
          </ResourceState>
        </Wf2Page>
      )}
    </ResourceState>
  )
}

function StartMapping({ formId, form, onCreated }) {
  const { can } = usePermissions()
  const action = useWf2Action()
  const [config, setConfig] = useState(emptyConfig)
  const details = useSourceDetails([config.main.object])
  const textColumns = columnsOf(details, config.main.object).filter((c) => c.type === 'STRING')
  const ready = config.main.object && config.main.key.length && config.status.column

  if (!can(WF2.MAPPINGS_CREATE)) {
    return (
      <Panel>
        <EmptyState icon="database" title="This form has no data mapping yet" />
      </Panel>
    )
  }
  if (!form.isActive) {
    return (
      <Panel>
        <Callout>
          <p>Activate the form before mapping its data.</p>
        </Callout>
      </Panel>
    )
  }
  return (
    <Panel
      title="Start the data mapping"
      description="Choose the table or view that holds one request, its key and its status column. Everything else is added in the editor."
    >
      <Wf2Feedback feedback={action.feedback} />
      <RecordStep
        config={config}
        onChange={setConfig}
        details={details}
        readOnly={action.pending}
        form={form}
      />
      {config.main.object && (
        <div className="field zrv-admin-field">
          <label htmlFor="wf2-start-status">Status column</label>
          <select
            id="wf2-start-status"
            className="ux-select"
            value={config.status.column}
            onChange={(e) =>
              setConfig({ ...config, status: { ...config.status, column: e.target.value } })
            }
          >
            <option value="">Choose the column that stores the request status</option>
            {textColumns.map((c) => (
              <option key={c.name} value={c.name}>
                {c.label} ({c.name})
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="zrv-wf2-form-actions">
        <button
          type="button"
          className="btn-primary"
          disabled={!ready || action.pending}
          onClick={async () => {
            const outcome = await action.run(() => wf2Service.createMapping(formId, { config }))
            if (outcome.status === 'success') onCreated(outcome.value.mappingId)
          }}
        >
          {action.pending ? 'Creating…' : 'Create draft'}
        </button>
      </div>
    </Panel>
  )
}

function VersionEditor({
  formId,
  form,
  versionMeta,
  savedVersion,
  hasOpenVersion,
  carry,
  onChanged,
}) {
  const { can } = usePermissions()
  const versionKey = `${versionMeta.mappingId}:${versionMeta.rowVersion}`
  const version = useResource(`wf2-mapping:${versionKey}`, async (signal) => {
    // The draft just saved is exactly this row version: use the server's answer to the save.
    const saved = savedVersion.current
    if (saved?.key === versionKey) return saved.detail
    return wf2Service.getMapping(formId, versionMeta.mappingId, { signal })
  })
  const history = useResource(
    `wf2-mapping-history:${versionMeta.mappingId}:${versionMeta.rowVersion}`,
    (signal) => wf2Service.mappingHistory(formId, versionMeta.mappingId, { signal }),
  )
  return (
    <ResourceState
      resource={version}
      label="mapping version"
      empty=""
      isEmpty={() => false}
      loadingVariant="form"
    >
      {(detail) => (
        <Editor
          key={detail.rowVersion}
          formId={formId}
          form={form}
          detail={detail}
          history={history}
          canEdit={isEditable(detail) && can(WF2.MAPPINGS_UPDATE)}
          canPublish={OPEN.includes(detail.lifecycleState) && can(WF2.MAPPINGS_UPDATE)}
          canDelete={isEditable(detail) && can(WF2.MAPPINGS_DELETE)}
          canClone={!hasOpenVersion && can(WF2.MAPPINGS_CREATE) && form.isActive}
          carry={carry}
          onChanged={onChanged}
        />
      )}
    </ResourceState>
  )
}

function Editor({
  formId,
  form,
  detail,
  history,
  canEdit,
  canPublish,
  canDelete,
  canClone,
  carry,
  onChanged,
}) {
  const action = useWf2Action()
  const navigate = useNavigate()
  const [config, setConfig] = useState(detail.config)
  const { step, setStep } = carry
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmPublish, setConfirmPublish] = useState(false)
  // Compared only when the mapping changes; the unchanged mapping is the loaded object itself.
  const savedJson = useMemo(() => JSON.stringify(detail.config), [detail.config])
  const dirty = useMemo(
    () => config !== detail.config && JSON.stringify(config) !== savedJson,
    [config, detail.config, savedJson],
  )
  // Load sample records while the user works through the earlier steps, so the Test tab is ready.
  const samples = useResource(
    dirty ? null : `wf2-samples:${detail.mappingId}:${detail.rowVersion}`,
    (signal) => wf2Service.sampleKeys(formId, detail.mappingId, { signal }),
  )
  const details = useSourceDetails(objectsOf(config))
  const counts = findingsByStep(detail.findings)
  const StepComponent = STEP_COMPONENTS[step]
  const readOnly = !canEdit || action.pending
  // After a change the page reloads and this editor is replaced; the message is carried over.
  const changed = (id, message, saved = null) => {
    carry.setFlash(message ? { kind: 'success', message, details: [] } : null)
    onChanged(id, saved)
  }
  const reload = () => changed(detail.mappingId, null)

  const save = async () => {
    const outcome = await action.run(() =>
      wf2Service.updateMapping(formId, detail.mappingId, config, detail.rowVersion),
    )
    if (outcome.status === 'success')
      changed(detail.mappingId, 'Draft saved and checked against the database.', outcome.value)
  }

  const checks = liveChecks(config, details)
  const stepIndex = STEPS.findIndex((s) => s.key === step)
  const current = STEPS[stepIndex]
  const stepState = (key) => {
    const mine = checks.filter((c) => c.step === key)
    return mine.length && mine.every((c) => c.ok)
      ? 'done'
      : mine.some((c) => !c.ok)
        ? 'todo'
        : 'none'
  }

  return (
    <>
      <div className="zrv-wf2-mapwork">
        <section className="zrv-admin-panel zrv-wf2-mapmain" aria-label="Mapping editor">
          <Wf2Feedback
            feedback={confirmDelete ? null : (action.feedback ?? carry.flash)}
            onReload={reload}
            focus
          />
          <nav className="zrv-wf2-tabs zrv-wf2-stepper zrv-wf2-mapsteps" aria-label="Mapping steps">
            {STEPS.map((s, index) => (
              <button
                key={s.key}
                type="button"
                className="zrv-wf2-tab"
                data-state={stepState(s.key)}
                aria-current={step === s.key ? 'step' : undefined}
                onClick={() => setStep(s.key)}
              >
                <span className="zrv-wf2-tab__no">
                  {stepState(s.key) === 'done' ? <OrvexaIcon name="check" /> : index + 1}
                </span>
                <span className="zrv-wf2-tab__label">
                  {s.label}
                  {s.optional && <small>Optional</small>}
                </span>
                <StepDot counts={counts[s.key]} />
              </button>
            ))}
          </nav>

          <div className="zrv-wf2-mapmain__head">
            <div>
              <span className="zrv-wf2-mapmain__count">
                Step {stepIndex + 1} of {STEPS.length}
                {current.optional && <span className="zrv-wf2-mapmain__optional">Optional</span>}
              </span>
              <h2>{current.label}</h2>
              <p>{current.hint}</p>
            </div>
            <div className="zrv-wf2-mapmain__tools">
              {canClone && (
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={action.pending}
                  onClick={async () => {
                    const outcome = await action.run(() =>
                      wf2Service.createMapping(formId, { cloneFromMappingId: detail.mappingId }),
                    )
                    if (outcome.status === 'success')
                      changed(
                        outcome.value.mappingId,
                        `Version ${outcome.value.versionNo} created as a draft.`,
                      )
                  }}
                >
                  <OrvexaIcon name="copy" className="size-4" /> New version
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  className="btn-secondary zrv-admin-danger"
                  disabled={action.pending}
                  onClick={() => setConfirmDelete(true)}
                >
                  <OrvexaIcon name="trash-2" className="size-4" /> Delete draft
                </button>
              )}
            </div>
          </div>
          {!canEdit && (
            <p className="zrv-wf2-mapmain__readonly">
              <OrvexaIcon name="lock" className="size-4" /> Read only — published versions never
              change. Create a new version to edit.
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
            {step === 'preview' ? (
              <PreviewStep
                formId={formId}
                version={detail}
                config={config}
                dirty={dirty}
                samples={samples}
              />
            ) : (
              <StepComponent
                config={config}
                onChange={setConfig}
                details={details}
                readOnly={readOnly}
                form={form}
              />
            )}
          </div>

          <div className="zrv-wf2-mapmain__nav">
            <button
              type="button"
              className="btn-secondary"
              disabled={stepIndex <= 0}
              onClick={() => setStep(STEPS[stepIndex - 1].key)}
            >
              <OrvexaIcon name="arrow-left" className="size-4" /> Back
            </button>
            <span>
              Step {stepIndex + 1} of {STEPS.length}
            </span>
            {stepIndex < STEPS.length - 1 ? (
              <button
                type="button"
                className="btn-primary"
                onClick={() => setStep(STEPS[stepIndex + 1].key)}
              >
                Next: {STEPS[stepIndex + 1].label}{' '}
                <OrvexaIcon name="arrow-right" className="size-4" />
              </button>
            ) : (
              <span />
            )}
          </div>
        </section>

        <MappingSidebar
          checks={checks}
          findings={detail.findings}
          savedConfig={detail.config}
          config={config}
          dirty={dirty}
          canEdit={canEdit}
          pending={action.pending}
          onSave={save}
          onDiscard={() => setConfig(detail.config)}
          onOpen={setStep}
          history={history}
          publication={
            <PublishNow
              state={detail.lifecycleState}
              canPublish={canPublish}
              ready={checks.every((c) => c.ok)}
              dirty={dirty}
              pending={action.pending}
              onPublish={() => setConfirmPublish(true)}
              formId={formId}
            />
          }
        />
      </div>

      {confirmPublish && (
        <ConfirmDialog
          title={`Publish version ${detail.versionNo}?`}
          description="It is checked against the database once more, then you go straight on to its emails and workflow. A published version cannot change; make a new version to change it later."
          confirmLabel="Publish mapping"
          pending={action.pending}
          onClose={() => setConfirmPublish(false)}
          onConfirm={async () => {
            const outcome = await action.run(() =>
              wf2Service.publishMapping(formId, detail.mappingId, detail.rowVersion),
            )
            setConfirmPublish(false)
            // Published: go straight on to this form's emails, then its workflow (step by step).
            if (outcome.status === 'success') {
              rememberForm(formId)
              navigate(`${PATHS.templates}?forForm=${encodeURIComponent(formId)}`)
            }
          }}
        />
      )}
      {confirmDelete && (
        <ConfirmDialog
          title={`Delete draft version ${detail.versionNo}?`}
          description="The draft and its unsaved work are removed. Published versions are not affected."
          confirmLabel="Delete draft"
          danger
          pending={action.pending}
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            const outcome = await action.run(() =>
              wf2Service.deleteMapping(formId, detail.mappingId, detail.rowVersion),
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

/** Publish card of a data mapping: no review — the person who maps it publishes it. */
function PublishNow({ state, canPublish, ready, dirty, pending, onPublish, formId }) {
  if (state === 'PUBLISHED') {
    return (
      <div className="zrv-wf2-publishnow is-done">
        <p>
          <OrvexaIcon name="circle-check" className="size-4" /> Published. Workflows can use these
          values now.
        </p>
        <Link
          className="btn-primary"
          to={`${PATHS.templates}?forForm=${encodeURIComponent(formId)}`}
        >
          <OrvexaIcon name="mail" className="size-4" /> Next: emails
        </Link>
      </div>
    )
  }
  if (!OPEN.includes(state))
    return <p className="zrv-wf2-mapside__note">This version is retired.</p>
  const reason = !canPublish
    ? 'You can view this mapping but not publish it.'
    : state !== 'DRAFT'
      ? 'This version was sent for review before reviews were removed. No review is needed now — publish it directly.'
      : dirty
        ? 'Save your changes first.'
        : !ready
          ? 'Finish the items above first.'
          : 'Ready. Publishing checks it against the database once more.'
  return (
    <div className="zrv-wf2-publishnow">
      <p>{reason}</p>
      <button
        type="button"
        className="btn-primary"
        disabled={!canPublish || dirty || !ready || pending}
        onClick={onPublish}
      >
        <OrvexaIcon name="rocket" className="size-4" /> Publish mapping
      </button>
    </div>
  )
}
