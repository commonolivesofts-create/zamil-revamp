import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import usePermissions from '@/features/access/usePermissions.js'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { useRecruitmentForm } from '@/features/hr/recruitment/shared/useRecruitmentForm.js'
import { NewFormDialog } from '@/features/hr/recruitment/shared/components/RecruitmentDialogs.jsx'
import {
  RecruitmentHeader,
  RecruitmentShell,
  Ticket,
} from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import { STATUS_TEXT } from '@/features/hr/employee-services/shared/formRecords.js'
import '@/styles/hr-employee-services.css'
import '@/styles/hr-employee-services-forms.css'
import '@/styles/quality-technical.css'
import { QT_BREADCRUMB, permissionOf, reportPath } from './qtConfig.js'
import { EMPTY_ROW, consumptionRows, hasProblem, isBlankRow, rowErrors } from './consumption.js'
import { NumberInput } from './QtInputs.jsx'
import { headlineOf, reference } from './qtSpec.js'

const TITLE = 'Material consumption report'

export default function QtConsumptionPage({ spec, service }) {
  const { recordId } = useParams()
  const resource = useResource(`${spec.key}-consumption:${recordId}`, async (signal) => {
    const [record, lookups] = await Promise.all([
      service.getById(recordId, { signal }),
      service.getLookups({ signal }),
    ])
    return { record, lookups }
  })
  if (resource.status !== 'ready')
    return (
      <div className={`zrv-hr zrv-hr--${spec.key}`}>
        <RecruitmentHeader title={TITLE} breadcrumb={[...QT_BREADCRUMB, spec.title]} />
        <ResourceState
          resource={resource}
          label="consumption report"
          empty="The record was not found."
          notFound="The record was not found."
        >
          {() => null}
        </ResourceState>
      </div>
    )
  return <ConsumptionEditor key={recordId} spec={spec} service={service} {...resource.data} />
}

function ConsumptionEditor({ spec, service, record: initial, lookups }) {
  const navigate = useNavigate()
  const fixed = spec.consumption === 'lines'
  const [leaving, setLeaving] = useState(null)
  const [checked, setChecked] = useState(false)
  // The row being typed in: what it still misses shows once it was left.
  const [current, setCurrent] = useState(-1)
  const [typed, setTyped] = useState({})
  const recordPath = `${spec.path}/${initial.id}`
  const editor = useRecruitmentForm({
    basePath: spec.path,
    idKey: 'id',
    stepCount: 1,
    record: initial,
    initialForm: { rows: consumptionRows(initial, fixed) },
  })
  const { record, form, dirty, pending } = editor
  const { rows } = form
  const permissions = usePermissions()
  const locked = !record.canConsume || !permissions.can(permissionOf(spec, 'UPDATE'))
  const headline = headlineOf(spec, record.form, lookups)
  const update = (index, key, value) =>
    editor.patch({
      rows: rows.map((row, position) => (position === index ? { ...row, [key]: value } : row)),
    })
  const save = () => {
    setChecked(true)
    if (rows.some((row) => hasProblem(row, fixed))) {
      editor.reject(0, 'Review the highlighted fields.')
      return
    }
    const kept = fixed
      ? rows.map(({ item, actualKg, comments }) => ({ item, actualKg, comments }))
      : rows.filter((row) => !isBlankRow(row))
    editor.perform(
      async ({ saved }) => {
        const result = await service.saveConsumption(record.id, kept)
        saved(result)
        return result
      },
      {
        success: (result) => ({
          title: 'Saved',
          message: `Consumption report of ${reference(result)} saved.`,
        }),
      },
    )
  }
  const leave = (path) => (dirty ? setLeaving(path) : navigate(path))
  const errorOf = (row, index, key) => {
    if (locked) return ''
    if (typed.message && typed.index === index && typed.key === key) return typed.message
    const { wrong, missing } = rowErrors(row, fixed)
    return wrong[key] || (checked || current !== index ? missing[key] : '')
  }
  const cell = (row, index, key, label, numeric = false) => {
    const error = errorOf(row, index, key)
    const errorId = `qt-use-${index}-${key}`
    const props = {
      className: 'ux-input zrv-hr-input',
      'aria-label': `${label}, line ${index + 1}`,
      'aria-invalid': error ? true : undefined,
      'aria-describedby': error ? errorId : undefined,
      value: row[key],
    }
    return (
      <td data-label={label}>
        {numeric ? (
          <NumberInput
            {...props}
            onChange={(value) => update(index, key, value)}
            onProblem={(message) => setTyped({ index, key, message })}
          />
        ) : (
          <input
            {...props}
            onChange={(event) => update(index, key, event.target.value.replaceAll('\t', ' '))}
          />
        )}
        {error && (
          <small id={errorId} className="zrv-auth-field-error">
            {error}
          </small>
        )}
      </td>
    )
  }
  const focus = (index) => ({
    onFocus: () => setCurrent(index),
    onBlur: (event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setCurrent(-1)
    },
  })
  const columns = fixed
    ? ['Type', 'Item', 'Description', 'Dosage %', 'Planned KG', 'Actual KG', 'Comments']
    : ['Material code', 'Description', 'Quantity', 'Remarks', '']
  return (
    <>
      <RecruitmentShell
        current={spec.key}
        flow={false}
        compact
        singlePage
        breadcrumb={[...QT_BREADCRUMB, spec.title]}
        title={TITLE}
        tools={[
          { icon: 'arrow-left', label: 'Back to request', onClick: () => leave(recordPath) },
          { icon: 'chart-column', label: 'Report', onClick: () => leave(reportPath(spec.path)) },
        ]}
        primary={{ label: 'Save', icon: 'save', onClick: save, disabled: !rows.length }}
        locked={locked}
        pending={pending}
        focusError={editor.focusError}
        feedback={editor.feedback}
        onDismissFeedback={editor.dismiss}
        ticket={
          <Ticket
            avatar={<OrvexaIcon name="package" size={20} />}
            items={[
              { k: `${spec.short} no.`, v: reference(record), big: true },
              { k: 'Request', v: headline.title || '—' },
              { k: 'Status', v: STATUS_TEXT[record.status] },
            ]}
            code={spec.formCode}
          />
        }
        steps={[['Consumption', `${rows.length} line${rows.length === 1 ? '' : 's'}`]]}
        step={0}
        onStep={() => {}}
        doneSteps={[false]}
      >
        <section className="zrv-hr-esf-section">
          <div className="zrv-hr-esf-sectionhead">
            <h2 tabIndex={-1}>Materials used</h2>
          </div>
          {fixed && !locked && rows.length > 0 && (
            <p className="zrv-admin-hint">
              Every line needs its actual KG and comments before the production approval.
            </p>
          )}
          {rows.length === 0 ? (
            <p className="zrv-admin-hint">
              This request has no material lines yet. Add them in the Materials step first.
            </p>
          ) : (
            <div className="zrv-qt-tablewrap">
              <table className="zrv-qt-table zrv-qt-table--edit">
                <caption className="zrv-hr-sr">Materials used</caption>
                <thead>
                  <tr>
                    {columns.map((column) => (
                      <th key={column} scope="col">
                        {column || <span className="zrv-hr-sr">Remove</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => {
                    return fixed ? (
                      <tr key={index} {...focus(index)}>
                        <td data-label="Type">{row.type}</td>
                        <td data-label="Item">{row.item}</td>
                        <td data-label="Description">{row.description || '—'}</td>
                        <td data-label="Dosage %">{row.dosage || '—'}</td>
                        <td data-label="Planned KG">{row.kg || '—'}</td>
                        {cell(row, index, 'actualKg', 'Actual KG', true)}
                        {cell(row, index, 'comments', 'Comments')}
                      </tr>
                    ) : (
                      <tr key={index} {...focus(index)}>
                        {cell(row, index, 'code', 'Material code')}
                        {cell(row, index, 'description', 'Description')}
                        {cell(row, index, 'quantity', 'Quantity', true)}
                        {cell(row, index, 'remarks', 'Remarks')}
                        <td>
                          <button
                            type="button"
                            className="zrv-qt-line__remove"
                            aria-label={`Remove line ${index + 1}`}
                            disabled={rows.length === 1}
                            onClick={() =>
                              editor.patch({
                                rows: rows.filter((_, position) => position !== index),
                              })
                            }
                          >
                            <OrvexaIcon name="trash-2" size={15} />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          {!fixed && (
            <button
              type="button"
              className="btn-secondary zrv-hr-btn zrv-hr-mt"
              onClick={() => editor.patch({ rows: [...rows, EMPTY_ROW] })}
            >
              <OrvexaIcon name="plus" size={14} /> Add line
            </button>
          )}
        </section>
      </RecruitmentShell>
      {leaving && (
        <NewFormDialog onConfirm={() => navigate(leaving)} onClose={() => setLeaving(null)} />
      )}
    </>
  )
}
