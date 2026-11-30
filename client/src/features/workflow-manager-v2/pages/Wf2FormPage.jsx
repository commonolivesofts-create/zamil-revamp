import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  ActiveBadge,
  ConfirmDialog,
  DetailList,
  Panel,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import SetupTrail from '../components/SetupTrail.jsx'
import useFormSetup from '../useFormSetup.js'
import Wf2FormEditor, { Wf2FormEditorSkeleton } from '../components/Wf2FormEditor.jsx'
import {
  LifecycleBadge,
  LookupProblem,
  ReadinessBadge,
  Wf2Feedback,
  Wf2Page,
} from '../components/Wf2Ui.jsx'
import useWf2Action from '../useWf2Action.js'
import {
  EVENT_LABELS,
  PATHS,
  WF2,
  connectionProblems,
  integrationReady,
  nextSetupStep,
} from '../wf2Model.js'
import { ConnectionCallout, StatusWritePreview } from '../components/FormConnection.jsx'
import { rememberForm } from '../wf2RecentForms.js'
import { wf2Service } from '../wf2Service.js'

// /workflow-manager-v2/forms/new (FORMS:CREATE) registers a form; /forms/:formId shows it with
// edit (FORMS:UPDATE), activate/deactivate and the live-execution switch (FORM_RUNTIME).
export default function Wf2FormPage() {
  const { formId } = useParams()
  return formId ? <FormRecord formId={formId} /> : <NewForm />
}

function useModules() {
  return useResource('wf2-modules', (signal) => wf2Service.listModules({ signal }))
}

function NewForm() {
  const navigate = useNavigate()
  const modules = useModules()
  const formCodes = useResource('wf2-form-codes', (signal) => wf2Service.listFormCodes({ signal }))
  const action = useWf2Action()
  const save = async (payload) => {
    const outcome = await action.run(() => wf2Service.createForm(payload), {
      success: (saved) => `${saved.formName} registered. Next: map its data.`,
    })
    // Straight on to step 2 of the set-up: the data mapping.
    if (outcome.status === 'success') {
      rememberForm(outcome.value.formId)
      navigate(PATHS.mapping(outcome.value.formId), { replace: true })
    }
  }
  return (
    <Wf2Page
      eyebrow="Workflow Manager V2"
      title="Register form"
      description="Pick the form from the permission catalogue — its name and module fill in for you."
    >
      <LookupProblem
        items={[{ resource: formCodes, label: 'the form codes of the permission catalogue' }]}
      />
      <Panel>
        {modules.status === 'loading' || modules.status === 'idle' ? (
          <Wf2FormEditorSkeleton label="Loading the register form" />
        ) : (
          <ResourceState
            resource={modules}
            label="modules"
            empty="No module is available."
            isEmpty={() => false}
            loadingVariant="form"
          >
            {(list) => (
              <Wf2FormEditor
                form={null}
                modules={list}
                formCodes={formCodes.data ?? []}
                pending={action.pending}
                serverErrors={action.fieldErrors}
                onSubmit={save}
                onCancel={() => navigate(PATHS.forms)}
              />
            )}
          </ResourceState>
        )}
      </Panel>
    </Wf2Page>
  )
}

function FormRecord({ formId }) {
  const navigate = useNavigate()
  const { can } = usePermissions()
  const setup = useFormSetup(formId)
  const form = setup.form
  const modules = useModules()
  const action = useWf2Action()
  const [mode, setMode] = useState(null) // null | 'edit' | 'toggle' | 'runtime' | 'delete'
  const [confirmed, setConfirmed] = useState(false)
  const [note, setNote] = useState('')

  const close = () => {
    setMode(null)
    setConfirmed(false)
    setNote('')
  }
  const finish = (outcome) => {
    if (outcome.status === 'success') close()
    if (outcome.status !== 'ignored') setup.reload()
  }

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
          eyebrow="Workflow Manager V2 · Form"
          title={record.formName}
          description={record.description || undefined}
          actions={
            <>
              <Link className="btn-secondary" to={PATHS.forms}>
                <OrvexaIcon name="arrow-left" className="size-4" /> All forms
              </Link>
              {can(WF2.FORMS_UPDATE) && mode !== 'edit' && (
                <button
                  type="button"
                  className="btn-primary zrv-wf2-primary-action"
                  onClick={() => {
                    action.reset()
                    setMode('edit')
                  }}
                >
                  <OrvexaIcon name="pencil" className="size-4" /> Edit
                </button>
              )}
            </>
          }
        >
          {!mode && <Wf2Feedback feedback={action.feedback} />}

          <SetupTrail
            form={record}
            workflows={setup.items}
            emailsConfigured={setup.emailsConfigured}
            here="register"
          />
          <Panel
            title="Set-up"
            description="Each step opens the next one. You can come back to any finished step."
            actions={
              can(WF2.MAPPINGS_VIEW) && (
                <Link className="btn-secondary" to={PATHS.mapping(record.formId)}>
                  <OrvexaIcon name="database" className="size-4" /> Data mapping
                </Link>
              )
            }
          >
            <NextStep
              form={record}
              workflows={setup.items}
              emailsConfigured={setup.emailsConfigured}
              canGoLive={can(WF2.RUNTIME_ACTIVATE)}
              onGoLive={() => {
                action.reset()
                setMode('runtime')
              }}
            />
            {setup.items.length > 0 && (
              <ul className="zrv-wf2-nextstep__list" aria-label="Workflows of this form">
                {setup.items.map((wf) => (
                  <li key={wf.workflowId}>
                    <span>
                      <OrvexaIcon name="git-branch" className="size-4" /> <b>{wf.workflowName}</b>{' '}
                      {wf.publishedVersionNo ? `· v${wf.publishedVersionNo} live` : ''}
                    </span>
                    <span>
                      <LifecycleBadge state={wf.latestState} />{' '}
                      <Link
                        className="zrv-admin-link"
                        to={`${PATHS.workflow(wf.workflowId)}?forForm=${encodeURIComponent(record.formId)}`}
                      >
                        Open
                      </Link>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {!record.runtimeEnabled && <ConnectionCallout form={record} />}
          </Panel>

          {mode === 'edit' ? (
            <Panel title="Edit form">
              <Wf2FormEditor
                form={record}
                modules={modules.data || []}
                pending={action.pending}
                serverErrors={action.fieldErrors}
                onCancel={close}
                onSubmit={async (payload) =>
                  finish(
                    await action.run(
                      () => wf2Service.updateForm(record.formId, payload, record.rowVersion),
                      {
                        success: 'Form saved.',
                      },
                    ),
                  )
                }
              />
            </Panel>
          ) : (
            <Panel
              title="Details"
              actions={
                <>
                  {can(record.isActive ? WF2.FORMS_DEACTIVATE : WF2.FORMS_ACTIVATE) && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        action.reset()
                        setMode('toggle')
                      }}
                    >
                      {record.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  )}
                  {!record.isActive && can(WF2.FORMS_DEACTIVATE) && (
                    <button
                      type="button"
                      className="btn-secondary zrv-admin-danger"
                      title="Permanently delete this form and free its code."
                      onClick={() => {
                        action.reset()
                        setMode('delete')
                      }}
                    >
                      <OrvexaIcon name="trash-2" className="size-4" /> Delete form
                    </button>
                  )}
                  {can(record.runtimeEnabled ? WF2.RUNTIME_DEACTIVATE : WF2.RUNTIME_ACTIVATE) && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        action.reset()
                        setMode('runtime')
                      }}
                    >
                      {record.runtimeEnabled ? 'Stop live approvals' : 'Go live'}
                    </button>
                  )}
                </>
              }
            >
              <DetailList
                items={[
                  [
                    'Form code',
                    <span key="c" className="zrv-wf2-code">
                      {record.formCode}
                    </span>,
                  ],
                  ['Module', record.moduleName || record.moduleCode],
                  ['Business owner', record.businessOwner],
                  ['Form page', record.detailRoute],
                  [
                    'Approval starts on',
                    record.triggerEvents.map((e) => EVENT_LABELS[e] ?? e).join(', '),
                  ],
                  ['Status', <ActiveBadge key="s" active={record.isActive} />],
                  ['Readiness', <ReadinessBadge key="r" form={record} />],
                  [
                    'Data mapping',
                    record.publishedMappingNo ? (
                      `Version ${record.publishedMappingNo} published`
                    ) : (
                      <LifecycleBadge key="m" state={record.latestMappingState} />
                    ),
                  ],
                  ['Published workflows', String(record.publishedWorkflowCount)],
                  [
                    'Live approvals',
                    record.runtimeEnabled
                      ? `On since ${formatInstant(record.runtimeChangedAt)}`
                      : 'Off',
                  ],
                  [
                    'Last updated',
                    `${formatInstant(record.updatedAt)}${record.updatedByName ? ` by ${record.updatedByName}` : ''}`,
                  ],
                ]}
              />
            </Panel>
          )}

          {mode === 'toggle' && (
            <ConfirmDialog
              title={
                record.isActive ? `Deactivate ${record.formCode}?` : `Activate ${record.formCode}?`
              }
              description={
                record.isActive
                  ? 'The form stays registered with its history. Live approvals stop for new submissions.'
                  : 'The form can again receive data mappings and workflows.'
              }
              confirmLabel={record.isActive ? 'Deactivate' : 'Activate'}
              danger={record.isActive}
              pending={action.pending}
              onClose={close}
              onConfirm={async () =>
                finish(
                  await action.run(
                    () =>
                      wf2Service.setFormActive(record.formId, !record.isActive, record.rowVersion),
                    {
                      success: (saved) =>
                        `${saved.formCode} ${saved.isActive ? 'activated' : 'deactivated'}.`,
                    },
                  ),
                )
              }
            />
          )}

          {mode === 'delete' && (
            <ConfirmDialog
              title={`Delete ${record.formCode}?`}
              description={`This permanently removes ${record.formName} with its data mapping, its workflow bindings and its delegation rules. The code ${record.formCode} becomes available again, and this cannot be undone. A form already used by approval requests cannot be deleted; it stays deactivated for the approval history.`}
              confirmLabel="Delete form"
              danger
              pending={action.pending}
              onClose={close}
              onConfirm={async () => {
                const outcome = await action.run(() => wf2Service.deleteForm(record.formId), {
                  success: 'Form deleted.',
                })
                if (outcome.status === 'success') navigate(PATHS.forms)
              }}
            />
          )}

          {mode === 'runtime' && (
            <ConfirmDialog
              title={
                record.runtimeEnabled
                  ? 'Stop live approvals?'
                  : `Start live approvals for ${record.formCode}?`
              }
              description={
                record.runtimeEnabled
                  ? 'New submissions will no longer start a V2 workflow. Requests already running continue.'
                  : 'New submissions of this form will be routed by its published V2 workflow.'
              }
              confirmLabel={record.runtimeEnabled ? 'Stop' : 'Go live'}
              danger={record.runtimeEnabled}
              pending={action.pending}
              confirmDisabled={!record.runtimeEnabled && !confirmed}
              onClose={close}
              onConfirm={async () =>
                finish(
                  await action.run(
                    () =>
                      wf2Service.setFormRuntime(record.formId, !record.runtimeEnabled, {
                        rowVersion: record.rowVersion,
                        confirmation: confirmed,
                        note: note.trim() || null,
                      }),
                    {
                      success: (saved) =>
                        saved.runtimeEnabled
                          ? 'Live approvals started.'
                          : 'Live approvals stopped.',
                    },
                  ),
                )
              }
            >
              {!record.runtimeEnabled && <StatusWritePreview form={record} />}
              {!record.runtimeEnabled && (
                <div className="zrv-wf2-golive-confirm">
                  <label className="zrv-wf2-check">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(event) => setConfirmed(event.target.checked)}
                    />
                    No other approval engine (Workflow Manager V1 or the legacy system) handles this
                    form&apos;s events.
                  </label>
                </div>
              )}
              <div className="field zrv-admin-field">
                <label htmlFor="wf2-runtime-note">Note (optional)</label>
                <textarea
                  id="wf2-runtime-note"
                  className="ux-input"
                  rows={2}
                  maxLength={1000}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
              </div>
            </ConfirmDialog>
          )}
        </Wf2Page>
      )}
    </ResourceState>
  )
}

const NEXT_TEXT = {
  mapping: 'Connect the form to its record and the values approvals and emails use.',
  emails: 'Pick the email for each moment. Optional — you can skip to the workflow.',
  workflow: 'Choose who approves, then test and publish. No review is needed.',
  live: 'Everything is published. Switch the form on so new submissions use the workflow.',
}

/** The one thing to do next for this form, as a single call to action. */
function NextStep({ form, workflows, emailsConfigured = false, canGoLive, onGoLive }) {
  const next = nextSetupStep(form, workflows, emailsConfigured)
  if (!next) {
    return (
      <div className="zrv-wf2-nextstep">
        <div>
          <b>
            <OrvexaIcon name="circle-check" className="size-4" /> Set-up complete — this form is
            live.
          </b>
          <p>
            New submissions follow its published workflow. Publish a new version any time to change
            it.
          </p>
        </div>
      </div>
    )
  }
  const live = next.key === 'live'
  return (
    <div className="zrv-wf2-nextstep">
      <div>
        <b>Next: {next.label}</b>
        <p>
          {live && !integrationReady(form)
            ? (connectionProblems(form)[0] ??
              'Published. The form’s development team connects it to Workflow Manager; then you can go live.')
            : NEXT_TEXT[next.key]}
        </p>
      </div>
      {live
        ? integrationReady(form) &&
          canGoLive && (
            <button type="button" className="btn-primary" onClick={onGoLive}>
              <OrvexaIcon name="zap" className="size-4" /> Go live
            </button>
          )
        : next.to && (
            <Link className="btn-primary" to={next.to}>
              {next.action} <OrvexaIcon name="arrow-right" className="size-4" />
            </Link>
          )}
    </div>
  )
}
