import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import useAuth from '@/features/auth/useAuth.js'
import usePermissions from '@/features/access/usePermissions.js'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  AdminPage,
  ConfirmDialog,
  Feedback,
  Panel,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import FindingsPanel from '../components/FindingsPanel.jsx'
import PublicationBar from '../components/PublicationBar.jsx'
import { Callout, LifecycleBadge, StepDot, Wf2Feedback } from '../components/Wf2Ui.jsx'
import {
  FieldsStep,
  LinesStep,
  PreviewStep,
  RecordStep,
  RelatedStep,
  StatusStep,
} from '../mapping/MappingSteps.jsx'
import useSourceDetails, { columnsOf } from '../mapping/useSourceDetails.js'
import useWf2Action from '../useWf2Action.js'
import {
  STEPS,
  emptyConfig,
  findingsByStep,
  isEditable,
  objectsOf,
  publicationActions,
  stepOf,
} from '../wf2MappingModel.js'
import { PATHS, WF2 } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'
import '@/styles/workflow-manager-v2.css'

const OPEN = ['DRAFT', 'REVIEW', 'APPROVED']
const PUBLICATION_KEYS = {
  SUBMIT: WF2.PUBLICATION_SUBMIT,
  APPROVE: WF2.PUBLICATION_APPROVE,
  REJECT: WF2.PUBLICATION_REJECT,
  RELEASE: WF2.PUBLICATION_RELEASE,
  CLOSE: WF2.PUBLICATION_CLOSE,
}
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
  const form = useResource(`wf2-form:${formId}`, (signal) => wf2Service.getForm(formId, { signal }))
  const versions = useResource(`wf2-mappings:${formId}`, (signal) => wf2Service.listMappings(formId, { signal }))
  // Kept here so they survive the editor's reload after a save: the message and the open step.
  const [flash, setFlash] = useState(null)
  const [step, setStep] = useState('record')

  const list = versions.data ?? []
  const requested = params.get('version')
  const selected =
    list.find((v) => v.mappingId === requested) ??
    list.find((v) => OPEN.includes(v.lifecycleState)) ??
    list.find((v) => v.lifecycleState === 'PUBLISHED') ??
    list[0] ??
    null
  const select = (mappingId) => setParams(mappingId ? { version: mappingId } : {}, { replace: true })

  return (
    <ResourceState resource={form} label="form" empty="Form not found." notFound="This form does not exist." loadingVariant="form">
      {(record) => (
        <AdminPage
          eyebrow={`Workflow Manager V2 · ${record.formName}`}
          title="Data mapping"
          description="Connect the form to its Oracle records: the request, the people and organization around it, and the values approval rules and emails use."
          actions={
            <Link className="btn-secondary" to={PATHS.form(formId)}>
              <OrvexaIcon name="arrow-left" className="size-4" /> {record.formCode}
            </Link>
          }
        >
          <ResourceState resource={versions} label="mapping versions" empty="" isEmpty={() => false} loadingVariant="content" skeletonPageChrome={false}>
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
                        onClick={() => { setFlash(null); select(v.mappingId) }}
                      >
                        Version {v.versionNo} <LifecycleBadge state={v.lifecycleState} />
                      </button>
                    ))}
                  </nav>
                  {selected && (
                    <VersionEditor
                      key={`${selected.mappingId}:${selected.rowVersion}`}
                      formId={formId}
                      form={record}
                      versionMeta={selected}
                      hasOpenVersion={list.some((v) => OPEN.includes(v.lifecycleState))}
                      carry={{ flash, setFlash, step, setStep }}
                      onChanged={(mappingId) => {
                        versions.reload()
                        form.reload()
                        select(mappingId)
                      }}
                    />
                  )}
                </>
              ) : (
                <StartMapping formId={formId} form={record} onCreated={(mappingId) => { versions.reload(); select(mappingId) }} />
              )
            }
          </ResourceState>
        </AdminPage>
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
    return <Panel><p className="zrv-admin-state">This form has no data mapping yet.</p></Panel>
  }
  if (!form.isActive) {
    return <Panel><Callout><p>Activate the form before mapping its data.</p></Callout></Panel>
  }
  return (
    <Panel title="Start the data mapping" description="Choose the table or view that holds one request, its key and its status column. Everything else is added in the editor.">
      <Feedback feedback={action.feedback} onDismiss={() => action.setFeedback(null)} />
      <RecordStep config={config} onChange={setConfig} details={details} readOnly={action.pending} />
      {config.main.object && (
        <div className="field zrv-admin-field">
          <label htmlFor="wf2-start-status">Status column</label>
          <select id="wf2-start-status" className="ux-select" value={config.status.column} onChange={(e) => setConfig({ ...config, status: { ...config.status, column: e.target.value } })}>
            <option value="">Choose the column that stores the request status</option>
            {textColumns.map((c) => (
              <option key={c.name} value={c.name}>{c.label} ({c.name})</option>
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

function VersionEditor({ formId, form, versionMeta, hasOpenVersion, carry, onChanged }) {
  const { can } = usePermissions()
  const { user } = useAuth()
  const version = useResource(`wf2-mapping:${versionMeta.mappingId}:${versionMeta.rowVersion}`, (signal) =>
    wf2Service.getMapping(formId, versionMeta.mappingId, { signal }),
  )
  const history = useResource(`wf2-mapping-history:${versionMeta.mappingId}:${versionMeta.rowVersion}`, (signal) =>
    wf2Service.mappingHistory(formId, versionMeta.mappingId, { signal }),
  )
  return (
    <ResourceState resource={version} label="mapping version" empty="" isEmpty={() => false} loadingVariant="form">
      {(detail) => (
        <Editor
          key={detail.rowVersion}
          formId={formId}
          form={form}
          detail={detail}
          history={history}
          canEdit={isEditable(detail) && can(WF2.MAPPINGS_UPDATE)}
          canDelete={isEditable(detail) && can(WF2.MAPPINGS_DELETE)}
          canClone={!hasOpenVersion && can(WF2.MAPPINGS_CREATE) && form.isActive}
          actions={publicationActions(detail, { can, userId: user?.id ?? null, keys: PUBLICATION_KEYS })}
          carry={carry}
          onChanged={onChanged}
        />
      )}
    </ResourceState>
  )
}

function Editor({ formId, detail, history, canEdit, canDelete, canClone, actions, carry, onChanged }) {
  const action = useWf2Action()
  const [config, setConfig] = useState(detail.config)
  const { step, setStep } = carry
  const [confirmDelete, setConfirmDelete] = useState(false)
  const dirty = JSON.stringify(config) !== JSON.stringify(detail.config)
  const details = useSourceDetails(objectsOf(config))
  const counts = findingsByStep(detail.findings)
  const StepComponent = STEP_COMPONENTS[step]
  const readOnly = !canEdit || action.pending
  // After a change the page reloads and this editor is replaced; the message is carried over.
  const changed = (id, message) => {
    carry.setFlash(message ? { kind: 'success', message, details: [] } : null)
    onChanged(id)
  }
  const reload = () => changed(detail.mappingId, null)

  const save = async () => {
    const outcome = await action.run(() => wf2Service.updateMapping(formId, detail.mappingId, config, detail.rowVersion))
    if (outcome.status === 'success') changed(detail.mappingId, 'Draft saved and checked against the database.')
  }

  return (
    <>
      <Panel
        title={`Version ${detail.versionNo}`}
        description={
          canEdit
            ? 'Draft: changes are checked against the live database every time you save.'
            : `${detail.lifecycleState.charAt(0)}${detail.lifecycleState.slice(1).toLowerCase()} — read only. Published versions never change; create a new version instead.`
        }
        actions={
          <>
            {canEdit && (
              <>
                <button type="button" className="btn-secondary" disabled={!dirty || action.pending} onClick={() => setConfig(detail.config)}>
                  Discard changes
                </button>
                <button type="button" className="btn-primary" disabled={!dirty || action.pending} onClick={save}>
                  {action.pending ? 'Saving…' : 'Save draft'}
                </button>
              </>
            )}
            {canClone && (
              <button
                type="button"
                className="btn-secondary"
                disabled={action.pending}
                onClick={async () => {
                  const outcome = await action.run(() => wf2Service.createMapping(formId, { cloneFromMappingId: detail.mappingId }))
                  if (outcome.status === 'success') changed(outcome.value.mappingId, `Version ${outcome.value.versionNo} created as a draft.`)
                }}
              >
                <OrvexaIcon name="copy" className="size-4" /> New version from this
              </button>
            )}
            {canDelete && (
              <button type="button" className="btn-secondary zrv-admin-danger" disabled={action.pending} onClick={() => setConfirmDelete(true)}>
                Delete draft
              </button>
            )}
          </>
        }
      >
        <Wf2Feedback
          feedback={confirmDelete ? null : (action.feedback ?? carry.flash)}
          onDismiss={() => { action.setFeedback(null); carry.setFlash(null) }}
          onReload={reload}
          focus
        />
        <nav className="zrv-wf2-tabs" aria-label="Mapping steps">
          {STEPS.map((s, index) => (
            <button key={s.key} type="button" className="zrv-wf2-tab" aria-current={step === s.key ? 'step' : undefined} onClick={() => setStep(s.key)}>
              <span className="zrv-wf2-tab__no">{index + 1}</span> {s.label}
              <StepDot counts={counts[s.key]} />
            </button>
          ))}
        </nav>
        <p className="zrv-admin-hint">{STEPS.find((s) => s.key === step).hint}</p>
        {step === 'preview' ? (
          <PreviewStep formId={formId} version={detail} config={config} dirty={dirty} />
        ) : (
          <StepComponent config={config} onChange={setConfig} details={details} readOnly={readOnly} />
        )}
      </Panel>

      <Panel title="Checks" description={dirty ? 'Showing the checks of the last saved draft.' : 'Re-checked against the live database when this version was opened.'}>
        <FindingsPanel findings={detail.findings} stepOf={stepOf} steps={STEPS} onOpen={setStep} />
      </Panel>

      <Panel title="Review and publication" description="An independent reviewer approves; an authorized publisher publishes. Publishing alone does not start live approvals.">
        <PublicationBar
          actions={actions}
          pending={action.pending}
          feedback={action.feedback}
          disabled={dirty}
          note={dirty ? 'Save or discard your changes first.' : undefined}
          onReload={reload}
          onAction={async (path, comment) => {
            const outcome = await action.run(() =>
              wf2Service.mappingAction(formId, detail.mappingId, path, { rowVersion: detail.rowVersion, comment }),
            )
            if (outcome.status === 'success') changed(detail.mappingId, `Version ${outcome.value.versionNo} is now ${outcome.value.lifecycleState.toLowerCase()}.`)
            return outcome
          }}
        />
        <ResourceState resource={history} label="history" empty="No review activity yet." loadingVariant="inline">
          {(items) => (
            <ol className="zrv-wf2-history">
              {items.map((item) => (
                <li key={item.reviewId}>
                  <b>{item.action.replace('_', ' ').toLowerCase()}</b> by {item.actorName ?? 'unknown'} · {formatInstant(item.actedAt)}
                  {item.comment && <q>{item.comment}</q>}
                </li>
              ))}
            </ol>
          )}
        </ResourceState>
      </Panel>

      {confirmDelete && (
        <ConfirmDialog
          title={`Delete draft version ${detail.versionNo}?`}
          description="The draft and its unsaved work are removed. Published versions are not affected."
          confirmLabel="Delete draft"
          danger
          pending={action.pending}
          feedback={action.feedback}
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            const outcome = await action.run(() => wf2Service.deleteMapping(formId, detail.mappingId, detail.rowVersion))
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
