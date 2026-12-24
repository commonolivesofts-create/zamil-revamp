import { useState } from 'react'
import { useNavigate } from 'react-router'
import useAuth from '@/features/auth/useAuth.js'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { recordFeedback } from '@/components/feedback/actionFeedback.js'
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
import { STATUS_TEXT, isEditable } from '@/features/hr/employee-services/shared/formRecords.js'
import { NO_IDENTIFY } from '@/features/hr/employee-services/shared/noIdentify.js'
import '@/styles/hr-employee-services.css'
import '@/styles/hr-employee-services-forms.css'
import '@/styles/quality-technical.css'
import { QT_BREADCRUMB, QT_DEMO, consumptionPath, reportPath } from './qtConfig.js'
import { canEditSection, roleName, sectionNote, waitingText } from './qtAccess.js'
import { useDemoRole } from './demoRole.js'
import {
  blankForm,
  editableSections,
  firstStep,
  headlineOf,
  reference,
  requestSections,
  sectionDone,
  validateSections,
  waitingOn,
} from './qtSpec.js'
import { QtField } from './QtInputs.jsx'
import { RoleSwitcher } from './RoleSwitcher.jsx'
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
      demo={QT_DEMO}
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

function QtEditor({ spec, service, renderers, lookups, initial }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const role = useDemoRole()
  const [errors, setErrors] = useState({})
  const [dialog, setDialog] = useState(null)
  const editor = useRecruitmentForm({
    basePath: spec.path,
    idKey: 'id',
    stepCount: spec.steps.length,
    record: initial,
    initialForm: initial?.form ?? {
      ...blankForm(spec),
      ...(spec.fields.trialOwner && { trialOwner: user?.fullName ?? '' }),
    },
  })
  const { form, record, step, setStep, dirty, pending } = editor
  const status = record?.status ?? 'NEW'
  const owned = spec.sections.some((section) => section.owner)
  const editable = editableSections(spec, status, role)
  const locked = editable.length === 0
  const canSubmit = !record || isEditable(record.status)
  const doneOf = (section) => sectionDone(spec, section, form)
  const doneSteps = spec.steps.map((_, index) =>
    spec.sections.filter((section) => section.step === index).every(doneOf),
  )
  const waiting = record ? waitingOn(spec, form, record.status) : ''
  const departments = spec.sections.filter((section) => section.phase === 'department')
  const headline = headlineOf(spec, form, lookups)

  const change = (name, value) => {
    const next = { ...form, [name]: value, ...spec.react?.(name, value, form, lookups) }
    Object.assign(next, spec.derive?.(next, lookups))
    editor.patch(next)
    // Shown problems disappear as soon as they are solved.
    if (Object.keys(errors).length) {
      const left = validateSections(spec, next, spec.sections)
      setErrors((current) =>
        Object.fromEntries(
          Object.entries(current).flatMap(([key]) =>
            key !== name && left[key] ? [[key, left[key]]] : [],
          ),
        ),
      )
    }
  }
  const valid = (sections) => {
    const found = validateSections(spec, form, sections)
    setErrors(found)
    if (!Object.keys(found).length) return true
    editor.reject(firstStep(spec, found), 'Review the highlighted fields.')
    return false
  }
  const persist = async (saved) => {
    const result = await service.save(editor.recordId, form)
    saved(result)
    return result
  }
  const save = () => {
    if (locked || !valid(editable)) return
    const updated = Boolean(record)
    editor.perform(({ saved }) => persist(saved), {
      success: (result) =>
        recordFeedback(spec.noun, reference(result), { updated, draft: result.status === 'DRAFT' }),
    })
  }
  const askSubmit = () => {
    if (valid([...new Set([...requestSections(spec), ...editable])])) setDialog({ kind: 'submit' })
  }
  const submit = () => {
    setDialog(null)
    editor.perform(
      async ({ saved }) => {
        const current = !record || dirty ? await persist(saved) : record
        const result = await service.submit(current.id)
        saved(result)
        return result
      },
      {
        success: (result) => ({
          title: 'Submitted',
          message: `${spec.noun} ${reference(result)} is now in process. No approval request was sent.`,
        }),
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
      visible: Boolean(record && spec.revise?.allowed(record)),
      disabled: dirty,
    },
    { icon: 'chart-column', label: 'Report', onClick: () => leave(reportPath(spec.path)) },
    { icon: 'file-plus', label: 'New', onClick: () => leave(spec.path) },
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
        demo={QT_DEMO}
        tools={tools}
        primary={{ label: canSubmit ? 'Save draft' : 'Save', icon: 'save', onClick: save }}
        secondaryAction={
          canSubmit ? { label: 'Submit', icon: 'send', onClick: askSubmit } : undefined
        }
        locked={locked}
        pending={pending}
        focusError={editor.focusError}
        feedback={editor.feedback}
        onDismissFeedback={editor.dismiss}
        banner={
          owned && QT_DEMO ? (
            <RoleSwitcher
              spec={spec}
              role={role}
              dirty={dirty}
              target={editable[0]}
              onGo={setStep}
            />
          ) : null
        }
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
        finalLabel={canSubmit ? 'Save draft' : 'Save'}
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
                  label: roleName(section.owner),
                  note: `${section.title} · ${doneOf(section) ? 'recorded' : 'open'}`,
                }))}
              />
            )}
          </>
        }
      >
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
              disabled={pending || !canEditSection(section, status, role)}
              note={sectionNote(section, status, role)}
              onChange={change}
            />
          ))}
      </RecruitmentShell>
      {record && <QtPrintSheet spec={spec} record={record} lookups={lookups} />}
      {dialog?.kind === 'leave' && (
        <NewFormDialog onConfirm={() => navigate(dialog.path)} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'submit' && (
        <ConfirmDialog
          title={`Submit this ${spec.noun.toLowerCase()}?`}
          description="The request moves to In process and the request sections become read-only. This is a demo: no approval request or e-mail is sent."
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

function QtSection({ spec, section, form, lookups, errors, renderers, disabled, note, onChange }) {
  return (
    <section className="zrv-hr-esf-section zrv-qt-section">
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
