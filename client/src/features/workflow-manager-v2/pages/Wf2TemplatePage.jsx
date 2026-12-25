import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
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
import SetupTrail from '../components/SetupTrail.jsx'
import useFormSetup from '../useFormSetup.js'
import { LifecycleBadge, Wf2Feedback, Wf2Page } from '../components/Wf2Ui.jsx'
import TemplateEditor from '../templates/TemplateEditor.jsx'
import useWf2Action from '../useWf2Action.js'
import { TEMPLATE_EVENT_LABELS } from '../wf2DesignModel.js'
import { publicationActions } from '../wf2MappingModel.js'
import { PATHS, WF2 } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'
import { loadPublishedMapping } from '../wf2PublishedMapping.js'
import '@/styles/workflow-manager-v2.css'
import EmptyState from '@/components/feedback/EmptyState.jsx'

const OPEN = ['DRAFT', 'REVIEW', 'APPROVED']
const KEYS = {
  SUBMIT: WF2.PUBLICATION_SUBMIT,
  APPROVE: WF2.PUBLICATION_APPROVE,
  REJECT: WF2.PUBLICATION_REJECT,
  RELEASE: WF2.PUBLICATION_RELEASE,
  CLOSE: WF2.PUBLICATION_CLOSE,
  // No reviews: the author publishes (2026-11-27).
  DIRECT: WF2.TEMPLATES_UPDATE,
}

// /workflow-manager-v2/templates/:templateId (TEMPLATES:VIEW): versions, editor, preview,
// test-send and maker/checker actions of one email template.
export default function Wf2TemplatePage() {
  const { templateId } = useParams()
  const [params, setParams] = useSearchParams()
  const { can } = usePermissions()
  const { user } = useAuth()
  const template = useResource(`wf2-template:${templateId}`, (signal) =>
    wf2Service.getTemplate(templateId, { signal }),
  )
  // The editor's lookups do not depend on the template, so they load alongside it and are kept
  // when the editor is replaced after a save.
  const vocabulary = useResource('wf2-template-vocabulary', (signal) =>
    wf2Service.templateVocabulary({ signal }),
  )
  const resolvers = useResource('wf2-resolvers', (signal) => wf2Service.resolvers({ signal }))
  const roles = useResource('wf2-roles', (signal) => wf2Service.listRoles({ signal }))
  const lookupResources = { vocabulary, resolvers, roles }
  // A saved draft comes back with its new row version and checks; it seeds the reloaded version.
  const savedVersion = useRef(null)
  const action = useWf2Action()
  const [toggle, setToggle] = useState(false)
  // Kept here so it survives the editor's reload after a save.
  const [flash, setFlash] = useState(null)
  const [editorStatus, setEditorStatus] = useState(null)
  const [confirmPublish, setConfirmPublish] = useState(false)
  const [confirmGlobalApply, setConfirmGlobalApply] = useState(false)
  const [confirmDeleteTemplate, setConfirmDeleteTemplate] = useState(false)
  const navigate = useNavigate()
  // Opened from a form's set-up (?forForm=): show its trail and return to its emails afterwards.
  const setup = useFormSetup(params.get('forForm'))
  // The editor's placeholder palette needs this form's published mapping (two requests in a
  // row); start them now instead of after the template, version and vocabulary have loaded.
  const prefetchFormId = params.get('forForm')
  useEffect(() => {
    if (prefetchFormId && can(WF2.FORMS_VIEW)) loadPublishedMapping(prefetchFormId).catch(() => {})
  }, [prefetchFormId, can])

  return (
    <ResourceState
      resource={template}
      label="template"
      empty="Template not found."
      notFound="This template does not exist."
      loadingVariant="form"
    >
      {(t) => {
        const selected =
          t.versions.find((v) => v.templateVersionId === params.get('version')) ??
          t.versions.find((v) => OPEN.includes(v.lifecycleState)) ??
          t.versions.find((v) => v.lifecycleState === 'PUBLISHED') ??
          t.versions[0] ??
          null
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
        const forForm = params.get('forForm')
        // Publish sits in the header beside Activate/Deactivate, like the workflow page.
        const publishAction =
          selected && editorStatus?.versionId === selected.templateVersionId
            ? publicationActions(selected, { can, userId: user?.id ?? null, keys: KEYS }).find(
                (item) => item.action === 'publish-now',
              )
            : null
        const publish = async () => {
          const outcome = await action.run(
            () =>
              wf2Service.templateAction(
                t.templateId,
                selected.templateVersionId,
                publishAction.action,
                { rowVersion: editorStatus.rowVersion, comment: null, formId: forForm },
              ),
            {
              success: (value) =>
                `Version ${value.versionNo} is now ${value.lifecycleState.toLowerCase()}.`,
            },
          )
          setConfirmPublish(false)
          if (outcome.status === 'success') {
            // Return to the list so another template can be created straight away.
            navigate(
              forForm
                ? `${PATHS.templates}?forForm=${encodeURIComponent(forForm)}`
                : PATHS.templates,
            )
          }
        }
        return (
          <Wf2Page
            eyebrow={`Workflow Manager V2 · Email template · ${TEMPLATE_EVENT_LABELS[t.eventCode]}`}
            title={t.templateName}
            description={t.description || `Code ${t.templateCode}`}
            actions={
              <>
                <Link
                  className="btn-secondary"
                  to={
                    forForm
                      ? `${PATHS.templates}?forForm=${encodeURIComponent(forForm)}`
                      : PATHS.templates
                  }
                >
                  <OrvexaIcon name="arrow-left" className="size-4" />{' '}
                  {forForm ? 'Back to the form’s emails' : 'All templates'}
                </Link>
                {can(WF2.TEMPLATES_UPDATE) && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      action.reset()
                      setToggle(true)
                    }}
                  >
                    {t.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                )}
                {!t.isActive && can(WF2.TEMPLATES_DELETE) && (
                  <button
                    type="button"
                    className="btn-secondary zrv-admin-danger"
                    disabled={action.pending}
                    title="Permanently delete this template and free its code."
                    onClick={() => {
                      action.reset()
                      setConfirmDeleteTemplate(true)
                    }}
                  >
                    <OrvexaIcon name="trash-2" className="size-4" /> Delete template
                  </button>
                )}
                {t.isActive && t.publishedVersionNo && can(WF2.TEMPLATES_UPDATE) && (
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={action.pending}
                    title="Set this published template as the Global Email for all forms right away."
                    onClick={() => {
                      action.reset()
                      setConfirmGlobalApply(true)
                    }}
                  >
                    <OrvexaIcon name="globe" className="size-4" /> Set Global for All Forms
                  </button>
                )}
                {publishAction && (
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={editorStatus.dirty || editorStatus.errors > 0 || action.pending}
                    title={
                      editorStatus.dirty
                        ? 'Save or discard your changes first.'
                        : editorStatus.errors > 0
                          ? 'Fix the listed problems before publishing.'
                          : undefined
                    }
                    onClick={() => setConfirmPublish(true)}
                  >
                    <OrvexaIcon name="rocket" className="size-4" /> {publishAction.label}
                  </button>
                )}
              </>
            }
          >
            <Wf2Feedback feedback={toggle ? null : action.feedback} />
            {setup.form.data && (
              <SetupTrail
                form={setup.form.data}
                workflows={setup.items}
                emailsConfigured={setup.emailsConfigured}
                here="emails"
              />
            )}
            {selected && (
              <VersionEditor
                key={selected.templateVersionId}
                template={t}
                meta={selected}
                lookupResources={lookupResources}
                savedVersion={savedVersion}
                hasOpenVersion={t.versions.some((v) => OPEN.includes(v.lifecycleState))}
                carry={{ flash, setFlash }}
                formId={forForm}
                onEditorStatus={setEditorStatus}
                onSelectVersion={(id) => {
                  setFlash(null)
                  select(id)
                }}
                onChanged={(id, saved) => {
                  savedVersion.current = saved
                    ? { key: `${id}:${saved.rowVersion}`, detail: saved }
                    : null
                  template.reload()
                  select(id)
                }}
              />
            )}
            {!t.versions.length && (
              <Panel>
                <EmptyState icon="history" title="This template has no versions" />
              </Panel>
            )}
            {confirmPublish && selected && (
              <ConfirmDialog
                title={`Publish version ${selected.versionNo}?`}
                description="It is checked once more, then workflows can use it. Published versions cannot change; make a new version to change it later."
                confirmLabel="Publish"
                pending={action.pending}
                onClose={() => setConfirmPublish(false)}
                onConfirm={publish}
              />
            )}
            {confirmGlobalApply && (
              <ConfirmDialog
                title="Set as Global Email for All Forms?"
                description={`Applies "${t.templateName}" as the global ${TEMPLATE_EVENT_LABELS[t.eventCode]} email across every active and draft workflow right away.`}
                confirmLabel="Apply globally"
                pending={action.pending}
                onClose={() => setConfirmGlobalApply(false)}
                onConfirm={async () => {
                  const outcome = await action.run(
                    () => wf2Service.applyGlobalTemplate(t.templateId, { resetOverrides: true }),
                    {
                      success: (res) =>
                        `Applied "${t.templateName}" globally across ${res.updatedWorkflows} workflow(s).`,
                    },
                  )
                  setConfirmGlobalApply(false)
                  if (outcome.status === 'success') template.reload()
                }}
              />
            )}
            {confirmDeleteTemplate && (
              <ConfirmDialog
                title={`Delete ${t.templateCode}?`}
                description={`This permanently removes ${t.templateName} and all ${t.versions.length} of its versions. The code ${t.templateCode} becomes available again, and this cannot be undone. Any workflow still using this template will need another one.`}
                confirmLabel="Delete template"
                danger
                pending={action.pending}
                onClose={() => setConfirmDeleteTemplate(false)}
                onConfirm={async () => {
                  const outcome = await action.run(() => wf2Service.deleteTemplate(t.templateId), {
                    success: 'Template deleted.',
                  })
                  if (outcome.status === 'success') {
                    setConfirmDeleteTemplate(false)
                    navigate(
                      forForm
                        ? `${PATHS.templates}?forForm=${encodeURIComponent(forForm)}`
                        : PATHS.templates,
                    )
                  }
                }}
              />
            )}
            {toggle && (
              <ConfirmDialog
                title={t.isActive ? `Deactivate ${t.templateCode}?` : `Activate ${t.templateCode}?`}
                description={
                  t.isActive
                    ? 'Workflows that use this template will show a problem until another template is chosen.'
                    : 'The template can be used again.'
                }
                confirmLabel={t.isActive ? 'Deactivate' : 'Activate'}
                danger={t.isActive}
                pending={action.pending}
                onClose={() => setToggle(false)}
                onConfirm={async () => {
                  const outcome = await action.run(
                    () => wf2Service.setTemplateActive(t.templateId, !t.isActive, t.rowVersion),
                    { success: 'Template updated.' },
                  )
                  if (outcome.status === 'success') setToggle(false)
                  if (outcome.status !== 'ignored') template.reload()
                }}
              />
            )}
          </Wf2Page>
        )
      }}
    </ResourceState>
  )
}

function VersionEditor({
  template,
  meta,
  lookupResources,
  savedVersion,
  hasOpenVersion,
  carry,
  formId,
  onEditorStatus,
  onSelectVersion,
  onChanged,
}) {
  const versionKey = `${meta.templateVersionId}:${meta.rowVersion}`
  const version = useResource(`wf2-tplv:${versionKey}`, async (signal) => {
    // The draft just saved is exactly this row version: use the server's answer to the save.
    const saved = savedVersion.current
    if (saved?.key === versionKey) return saved.detail
    return wf2Service.getTemplateVersion(template.templateId, meta.templateVersionId, {
      formId,
      signal,
    })
  })
  const { vocabulary, resolvers, roles } = lookupResources
  return (
    <ResourceState
      resource={version}
      label="template version"
      empty=""
      isEmpty={() => false}
      loadingVariant="form"
    >
      {(detail) => (
        <ResourceState
          resource={vocabulary}
          label="placeholder list"
          empty=""
          isEmpty={() => false}
          loadingVariant="form"
        >
          {(words) => (
            <Editor
              key={detail.rowVersion}
              template={template}
              detail={detail}
              hasOpenVersion={hasOpenVersion}
              vocabulary={words}
              resolvers={resolvers.data ?? []}
              roles={roles.data ?? []}
              carry={carry}
              formId={formId}
              onEditorStatus={onEditorStatus}
              onSelectVersion={onSelectVersion}
              onChanged={onChanged}
            />
          )}
        </ResourceState>
      )}
    </ResourceState>
  )
}

function Editor({
  template,
  detail,
  hasOpenVersion,
  vocabulary,
  resolvers,
  roles,
  carry,
  formId,
  onEditorStatus,
  onSelectVersion,
  onChanged,
}) {
  const { can } = usePermissions()
  const action = useWf2Action()
  const [config, setConfig] = useState(detail.config)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const editable = detail.lifecycleState === 'DRAFT' && can(WF2.TEMPLATES_UPDATE)
  // Compared only when the content changes; the unchanged content is the loaded object itself.
  const savedJson = useMemo(() => JSON.stringify(detail.config), [detail.config])
  const dirty = useMemo(
    () => config !== detail.config && JSON.stringify(config) !== savedJson,
    [config, detail.config, savedJson],
  )
  const ids = { templateId: template.templateId, versionId: detail.templateVersionId }
  // The header needs the loaded version, its row version and its unsaved/error state.
  useEffect(() => {
    onEditorStatus({
      versionId: detail.templateVersionId,
      rowVersion: detail.rowVersion,
      dirty,
      errors: detail.findings.filter((finding) => finding.severity === 'ERROR').length,
    })
  }, [onEditorStatus, detail.templateVersionId, detail.rowVersion, detail.findings, dirty])
  useEffect(() => () => onEditorStatus(null), [onEditorStatus])
  // After a change the page reloads and this editor is replaced; the message is carried over.
  const changed = (id, message, saved = null) => {
    carry.setFlash(message ? { kind: 'success', message, details: [] } : null)
    onChanged(id, saved)
  }
  const reload = () => changed(ids.versionId, null)
  const save = async () => {
    const outcome = await action.run(() =>
      wf2Service.updateTemplateVersion(
        ids.templateId,
        ids.versionId,
        config,
        detail.rowVersion,
        formId,
      ),
    )
    if (outcome.status === 'success')
      changed(ids.versionId, 'Draft saved and checked.', outcome.value)
  }

  return (
    <>
      <div className="zrv-wf2-tplframe">
        <div className="zrv-wf2-tplbar">
          <div className="zrv-wf2-tplbar__info">
            <div>
              <b>Template content</b>
              <small>
                {editable
                  ? 'Draft — checked on every save.'
                  : 'Read only. Published versions never change; start a new version to make changes.'}
              </small>
            </div>
            <div className="zrv-wf2-tplbar__meta">
              <ActiveBadge active={template.isActive} />
              <nav className="zrv-wf2-versions zrv-wf2-tplversions" aria-label="Versions">
                {template.versions.map((version) => (
                  <button
                    key={version.templateVersionId}
                    type="button"
                    className="zrv-wf2-version"
                    aria-current={
                      version.templateVersionId === detail.templateVersionId ? 'true' : undefined
                    }
                    onClick={() => onSelectVersion(version.templateVersionId)}
                  >
                    V{version.versionNo} <LifecycleBadge state={version.lifecycleState} />
                  </button>
                ))}
              </nav>
            </div>
          </div>
          <div className="zrv-wf2-tplbar__actions">
            <>
              {editable && (
                <>
                  <DraftStatus dirty={dirty} />
                  <DraftSaveActions
                    dirty={dirty}
                    pending={action.pending}
                    discardLabel="Reset"
                    saveLabel="Save template"
                    onDiscard={() => setConfig(detail.config)}
                    onSave={save}
                  />
                </>
              )}
              {!hasOpenVersion && template.isActive && can(WF2.TEMPLATES_CREATE) && (
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={action.pending}
                  onClick={async () => {
                    const outcome = await action.run(() =>
                      wf2Service.createTemplateVersion(ids.templateId, ids.versionId),
                    )
                    if (outcome.status === 'success')
                      changed(
                        outcome.value.templateVersionId,
                        `Version ${outcome.value.versionNo} created as a draft.`,
                      )
                  }}
                >
                  <OrvexaIcon name="copy" className="size-4" /> New version from this
                </button>
              )}
              {detail.lifecycleState === 'DRAFT' && can(WF2.TEMPLATES_DELETE) && (
                <button
                  type="button"
                  className="btn-secondary zrv-admin-danger"
                  disabled={action.pending}
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete draft
                </button>
              )}
            </>
          </div>
        </div>
        <Wf2Feedback
          feedback={confirmDelete ? null : (action.feedback ?? carry.flash)}
          onDismiss={() => {
            action.setFeedback(null)
            carry.setFlash(null)
          }}
          onReload={reload}
          focus
        />
        <TemplateEditor
          ids={ids}
          eventCode={detail.eventCode}
          config={config}
          onChange={setConfig}
          readOnly={!editable || action.pending}
          vocabulary={vocabulary}
          resolvers={resolvers}
          roles={roles}
          dirty={dirty}
          findings={detail.findings}
          formId={formId}
        />
      </div>
      {confirmDelete && (
        <ConfirmDialog
          title={`Delete draft version ${detail.versionNo}?`}
          description="The draft is removed. Published versions are not affected."
          confirmLabel="Delete draft"
          danger
          pending={action.pending}
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            const outcome = await action.run(() =>
              wf2Service.deleteTemplateVersion(ids.templateId, ids.versionId, detail.rowVersion),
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
