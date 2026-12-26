import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import usePermissions from '@/features/access/usePermissions.js'
import useAuth from '@/features/auth/useAuth.js'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { recordFeedback } from '@/components/feedback/actionFeedback.js'
import { toast } from '@/components/feedback/toastStore.js'
import { apiConfig } from '@/config/apiConfig.js'
import { ConfirmDialog } from '@/features/security-administration/components/AdminUi.jsx'
import { useRecruitmentForm } from '@/features/hr/recruitment/shared/useRecruitmentForm.js'
import { NewFormDialog } from '@/features/hr/recruitment/shared/components/RecruitmentDialogs.jsx'
import { RecruitmentLoader } from '@/features/hr/recruitment/shared/components/RecruitmentLoader.jsx'
import {
  Orbit,
  RecruitmentShell,
  RouteCard,
  Tilt,
} from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import { STATUS_TEXT } from '@/features/hr/employee-services/shared/formRecords.js'
import { NO_IDENTIFY } from '@/features/hr/employee-services/shared/noIdentify.js'
import '@/styles/hr-employee-services.css'
import '@/styles/hr-employee-services-forms.css'
import '@/styles/quality-technical.css'
import { QT_BREADCRUMB, consumptionPath, permissionOf, reportPath } from './qtConfig.js'
import { editableKeys, ownerName, sectionNote, waitingText } from './qtAccess.js'
import {
  blankForm,
  fieldFailure,
  firstStep,
  headlineOf,
  liveErrors,
  reference,
  requestSections,
  sectionDone,
  sectionOf,
  sectionsOf,
  serverFields,
  validateSections,
} from './qtSpec.js'
import { FileContext } from './fileContext.js'
import { QtField } from './QtInputs.jsx'
import { RecordNote } from './RecordNote.jsx'
import QtPrintSheet from './QtPrintSheet.jsx'

// The entry page of a Quality & Technical form, drawn from its definition. `renderers` maps
// a structured field kind (lines, codes, evidence, answers) to the form's own component:
// ({ name, field, form, lookups, error, disabled, onChange }).
export default function QtFormPage({ spec, service, renderers = {} }) {
  return (
    <RecruitmentLoader
      current={spec.key}
      flow={false}
      identify={NO_IDENTIFY}
      breadcrumb={QT_BREADCRUMB}
      title={spec.title}
      param="recordId"
      load={service.getById}
      loadLookups={(signal) => service.getLookups({ signal })}
    >
      {({ lookups, record, editorKey }) => (
        <QtEditor
          key={editorKey}
          spec={spec}
          service={service}
          renderers={renderers}
          lookups={lookups}
          initial={record}
        />
      )}
    </RecruitmentLoader>
  )
}

// Opens a saved file in the browser's download list.
function saveBlob(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const link = Object.assign(document.createElement('a'), { href: url, download: fileName })
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

function QtEditor({ spec, service, renderers, lookups, initial }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const permissions = usePermissions()
  // What the user has been through: see liveErrors.
  const [checks, setChecks] = useState({ attempted: [], left: [] })
  const [dialog, setDialog] = useState(null)
  const editor = useRecruitmentForm({
    basePath: spec.path,
    idKey: 'id',
    stepCount: spec.steps.length,
    validationFields: useMemo(() => serverFields(spec), [spec]),
    record: initial,
    initialForm: initial?.form ?? {
      ...blankForm(spec),
      // Shown until the server fills it on the first save.
      ...(spec.ownerField && { [spec.ownerField]: user?.fullName ?? '' }),
    },
  })
  const { form, record, step, setStep, dirty, pending } = editor
  const access = {
    canCreate: permissions.can(permissionOf(spec, 'CREATE')),
    canUpdate: permissions.can(permissionOf(spec, 'UPDATE')),
  }
  const keys = editableKeys(spec, record, access)
  const editable = sectionsOf(spec, keys)
  const locked = editable.length === 0
  const errors = { ...editor.fieldErrors, ...liveErrors(spec, form, editable, checks) }
  const canSubmit = access.canUpdate && (record ? record.canSubmit : access.canCreate)
  const isDraft = !record || record.status === 'DRAFT' || record.status === 'REJECTED'
  const doneOf = (section) => sectionDone(spec, section, form)
  const doneSteps = spec.steps.map((_, index) =>
    spec.sections.filter((section) => section.step === index).every(doneOf),
  )
  const waiting = record?.waitingOn ?? ''
  const recordId = record?.id
  const files = useMemo(
    () =>
      recordId && {
        href: (file) =>
          `${apiConfig.baseUrl}${spec.base}/${recordId}/files/${encodeURIComponent(file.fileId)}`,
        open: async (file) => {
          try {
            saveBlob(await service.downloadFile(recordId, file.fileId), file.fileName)
          } catch (error) {
            toast.error(error?.message || 'The file could not be downloaded.', {
              title: 'Download failed',
            })
          }
        },
      },
    [recordId, service, spec],
  )
  const departments = spec.sections.filter((section) => section.phase === 'department')
  const headline = headlineOf(spec, form, lookups)

  const change = (name, value) => {
    const next = { ...form, [name]: value, ...spec.react?.(name, value, form, lookups) }
    Object.assign(next, spec.derive?.(next, lookups))
    editor.patch(next)
  }
  const leaveField = (name) => {
    if (spec.fields[name] && !checks.left.includes(name))
      setChecks((current) => ({ ...current, left: [...current.left, name] }))
  }
  const valid = (sections) => {
    const found = validateSections(spec, form, sections)
    setChecks((current) => ({
      ...current,
      attempted: [...new Set([...current.attempted, ...sections.map((section) => section.key)])],
    }))
    if (!Object.keys(found).length) return true
    editor.reject(firstStep(spec, found), 'Review the highlighted fields.')
    return false
  }
  // Saves the answers, then the files. `last` is what the server holds now, so a later failure
  // (a file, the submission) never sends the same answers or files twice.
  const persist = async (saved, remember) => {
    const result = await service.save(editor.recordId, form, keys)
    saved(result)
    remember({ record: result, form: result.form, failed: [] })
    const synced = await service.syncFiles(result.id, record?.form, form, keys)
    if (!synced.record) return { record: result, form: result.form, failed: [] }
    saved(synced.record)
    remember(synced)
    return synced
  }
  const run = async (operation, success) => {
    let last = null
    const outcome = await editor.perform(
      async ({ saved }) => {
        try {
          return await operation(saved, (value) => (last = value))
        } catch (error) {
          throw fieldFailure(error)
        }
      },
      { success },
    )
    // A new record moves to its own page and is loaded there.
    if (last && record) {
      editor.resetToSaved(last.record, last.record.form)
      if (last.failed.length) editor.patch(last.form)
    }
    return outcome
  }
  const filesFailed = ({ record: saved, failed }) => ({
    kind: 'warning',
    title: 'Saved, but not every file',
    message: `${spec.noun} ${reference(saved)} was saved, but ${failed.length === 1 ? 'one file was' : `${failed.length} files were`} not. ${record ? 'Check the attachments and save again.' : 'Attach the missing files again and save.'}`,
    details: failed,
  })
  const save = () => {
    if (locked || !valid(editable)) return
    const updated = Boolean(record)
    run(persist, (result) =>
      result.failed.length
        ? filesFailed(result)
        : recordFeedback(spec.noun, reference(result.record), {
            updated,
            draft: result.record.status === 'DRAFT',
          }),
    )
  }
  const askSubmit = () => {
    if (!valid([...new Set([...requestSections(spec), ...editable])])) return
    // Only a submission needs this, so it does not mark the field: a draft can still be saved.
    const missing = spec.submitCheck?.(form)
    if (missing) editor.reject(sectionOf(spec, missing.name).step, missing.message)
    else setDialog({ kind: 'submit' })
  }
  const submit = () => {
    setDialog(null)
    run(
      async (saved, remember) => {
        let current = record
        if (!record || dirty) {
          const result = await persist(saved, remember)
          if (result.failed.length) return result
          current = result.record
        }
        const sent = await service.submit(current.id)
        saved(sent)
        const result = { record: sent, form: sent.form, failed: [] }
        remember(result)
        return result
      },
      (result) =>
        result.failed.length
          ? filesFailed(result)
          : {
              title: 'Submitted',
              message: `${spec.noun} ${reference(result.record)} was sent for approval.`,
            },
    )
  }
  const revise = async () => {
    setDialog(null)
    const outcome = await editor.perform(() => service.revise(record.id))
    if (outcome.status === 'success')
      navigate(`${spec.path}/${outcome.value.id}`, {
        state: {
          notice: {
            kind: 'success',
            title: 'Created',
            message: `${spec.noun} ${reference(outcome.value)} created as a draft.`,
          },
        },
      })
  }
  const leave = (path) => (dirty ? setDialog({ kind: 'leave', path }) : navigate(path))
  // These act on the saved record.
  const saveFirst = dirty ? ' (save first)' : ''
  const tools = [
    {
      icon: 'printer',
      label: `Print${saveFirst}`,
      onClick: () => window.print(),
      visible: Boolean(record),
      disabled: dirty,
    },
    {
      icon: 'package',
      label: 'Consumption',
      onClick: () => leave(consumptionPath(spec.path, record.id)),
      visible: Boolean(record && spec.consumption),
    },
    {
      icon: 'rotate-ccw',
      label: `${spec.revise?.label}${saveFirst}`,
      onClick: () => setDialog({ kind: 'revise' }),
      visible: Boolean(spec.revise && record?.canRevise && access.canCreate),
      disabled: dirty,
    },
    { icon: 'chart-column', label: 'Report', onClick: () => leave(reportPath(spec.path)) },
    {
      icon: 'file-plus',
      label: 'New',
      onClick: () => leave(spec.path),
      visible: access.canCreate,
    },
    { icon: 'house', label: 'Home', onClick: () => leave('/dashboard') },
  ]
  const done = spec.sections.filter(doneOf).length
  return (
    <>
      <RecruitmentShell
        current={spec.key}
        flow={false}
        compact
        breadcrumb={QT_BREADCRUMB}
        title={spec.title}
        tools={tools}
        primary={{
          label: isDraft ? 'Save draft' : 'Save',
          icon: 'save',
          onClick: save,
        }}
        secondaryAction={
          canSubmit ? { label: 'Submit', icon: 'send', onClick: askSubmit } : undefined
        }
        locked={locked}
        pending={pending}
        focusError={editor.focusError}
        feedback={editor.feedback}
        onDismissFeedback={editor.dismiss}
        banner={record?.legacy || record?.approval ? <RecordNote record={record} /> : null}
        steps={spec.steps.map(({ title }, index) => [
          title,
          doneSteps[index]
            ? 'Done'
            : spec.sections.some((section) => section.step === index && editable.includes(section))
              ? 'Open'
              : 'Read-only',
        ])}
        step={step}
        onStep={setStep}
        doneSteps={doneSteps}
        onContinue={() => valid(editable.filter((section) => section.step === step))}
        finalLabel={isDraft ? 'Save draft' : 'Save'}
        onFinal={save}
        side={
          <>
            <Tilt aria-label={`${spec.noun} summary`}>
              <div className="zrv-hr-dark__top">
                <span className="zrv-hr-mono">
                  {record ? reference(record) : `${spec.short} · New`}
                </span>
                <span className="zrv-hr-dark__status">
                  {record ? STATUS_TEXT[record.status] : 'Not saved'}
                </span>
              </div>
              <h3 className="zrv-hr-dark__title zrv-qt-clamp">{headline.title || spec.noun}</h3>
              <div className="zrv-hr-dark__sub">{headline.sub || '—'}</div>
              <dl className="zrv-hr-esf-grid">
                {headline.facts.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value || '—'}</dd>
                  </div>
                ))}
              </dl>
            </Tilt>
            <Orbit
              done={done}
              total={spec.sections.length}
              hint={waiting ? `Waiting for: ${waitingText(waiting)}` : 'Sections with answers'}
            />
            {departments.length > 0 && (
              <RouteCard
                title="Department sections"
                steps={departments.map((section) => ({
                  code: section.key,
                  label: ownerName(section.owner),
                  note: `${section.title} · ${doneOf(section) ? 'recorded' : 'open'}`,
                }))}
              />
            )}
          </>
        }
      >
        <FileContext.Provider value={files || null}>
          {spec.sections
            .filter((section) => section.step === step)
            .map((section) => (
              <QtSection
                key={section.key}
                spec={spec}
                section={section}
                form={form}
                lookups={lookups}
                errors={errors}
                renderers={renderers}
                disabled={pending || !keys.includes(section.key)}
                note={sectionNote(section, record, keys)}
                onChange={change}
                onLeave={leaveField}
              />
            ))}
        </FileContext.Provider>
      </RecruitmentShell>
      {record && <QtPrintSheet spec={spec} record={record} lookups={lookups} />}
      {dialog?.kind === 'leave' && (
        <NewFormDialog onConfirm={() => navigate(dialog.path)} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'submit' && (
        <ConfirmDialog
          title={`Submit this ${spec.noun.toLowerCase()}?`}
          description="The request goes to the first approver and the request sections become read-only until the approval is finished or the request is returned."
          confirmLabel="Submit"
          pending={false}
          onConfirm={submit}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'revise' && (
        <ConfirmDialog
          title={spec.revise.title}
          description={spec.revise.body}
          confirmLabel={spec.revise.label}
          pending={false}
          onConfirm={revise}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  )
}

function QtSection({
  spec,
  section,
  form,
  lookups,
  errors,
  renderers,
  disabled,
  note,
  onChange,
  onLeave,
}) {
  // One handler for every control: inputs carry the field's id, groups of buttons its name.
  const onBlur = ({ target, relatedTarget }) => {
    const group = target.closest('[data-qt-field]')
    if (group) {
      if (!group.contains(relatedTarget)) onLeave(group.dataset.qtField)
    } else if (target.id.startsWith('qt-')) onLeave(target.id.slice(3))
  }
  return (
    <section className="zrv-hr-esf-section zrv-qt-section" onBlur={onBlur}>
      <div className="zrv-hr-esf-sectionhead">
        <h2 tabIndex={-1}>{section.title}</h2>
        {note && (
          <span className="zrv-qt-note">
            <OrvexaIcon name="lock" size={12} /> {note}
          </span>
        )}
      </div>
      <fieldset disabled={disabled} className="zrv-qt-fs">
        {section.rows.map((row) => (
          <div
            key={row.names[0]}
            className={row.cols === 1 ? 'zrv-qt-stack' : `zrv-hr-grid zrv-hr-is-${row.cols}`}
          >
            {row.names
              .filter((name) => !spec.hides?.(name, form))
              .map((name) => {
                const field = spec.fields[name]
                const Control = renderers[field.kind] ?? QtField
                return (
                  <Control
                    key={name}
                    name={name}
                    field={field}
                    label={spec.labelOf?.(name, form)}
                    form={form}
                    lookups={lookups}
                    error={errors[name]}
                    disabled={disabled}
                    onChange={onChange}
                  />
                )
              })}
          </div>
        ))}
      </fieldset>
    </section>
  )
}
