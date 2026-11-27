import { useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { Callout } from '../components/Wf2Ui.jsx'
import { ROLE_LABELS, TYPE_LABELS, localName } from '../wf2MappingModel.js'
import { TEMPLATE_EVENTS } from '../wf2Contract.js'
import {
  ACTION_LABELS,
  MAIN_EMAIL_EVENTS,
  TEMPLATE_EVENT_HINTS,
  TEMPLATE_EVENT_LABELS,
  EVENT_LABELS,
  MODE_LABELS,
  REJECTION_LABELS,
  describeCondition,
  fieldUsage,
  addFormValue,
  linkForm,
  move,
  newLevel,
  newRoute,
  reorder,
  suggestFieldMap,
  typesCompatible,
} from '../wf2DesignModel.js'
import { PATHS } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'
import ApproverEditor from './ApproverEditor.jsx'
import ConditionBuilder from './ConditionBuilder.jsx'
import { IssueList } from './Issues.jsx'
import { issueTone, issuesAt, useAllIssues } from './designIssues.js'

// The editing steps of the workflow designer. `design` = { designMode, config, bindings } and
// `onChange(nextDesign)`; `ctx` carries lookups (forms, roles, resolvers) and readOnly.

const hours = (value) => (value === '' || value === null ? null : Math.max(1, Math.min(2160, Number.parseInt(value, 10) || 1)))

function useDragReorder(items, onReorder) {
  const [dragging, setDragging] = useState(null)
  const [over, setOver] = useState(null)
  return {
    over,
    handle: (index) => ({
      draggable: true,
      onDragStart: (event) => {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', String(index))
        setDragging(index)
      },
      onDragEnd: () => { setDragging(null); setOver(null) },
    }),
    target: (index) => ({
      onDragOver: (event) => {
        if (dragging === null) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        setOver(index)
      },
      onDrop: (event) => {
        if (dragging === null) return
        event.preventDefault()
        onReorder(reorder(items, dragging, index))
        setDragging(null)
        setOver(null)
      },
      onDragLeave: () => { if (over === index) setOver(null) },
    }),
  }
}

// --- 1. Form ----------------------------------------------------------------------------------------
function BindingCard({ binding, index, design, onChange, ctx }) {
  const [selectedValue, setSelectedValue] = useState('')
  const fields = useResource(`wf2-form-fields:${binding.formId}`, (signal) => wf2Service.formFields(binding.formId, { signal }))
  const formFields = fields.data?.fields ?? []
  const { config, bindings } = design
  const update = (changes) => onChange({ ...design, bindings: bindings.map((b, i) => (i === index ? { ...b, ...changes } : b)) })
  const setTarget = (key, target) => {
    const fieldMap = { ...binding.fieldMap }
    if (target) fieldMap[key] = target
    else delete fieldMap[key]
    update({ fieldMap })
  }
  const name = binding.formName ?? fields.data?.formName ?? `Form ${binding.formId}`
  const issues = issuesAt(useAllIssues(), `bindings[${index}]`)
  const rowIssues = (key) => issues.filter((f) => f.path === `bindings[${index}].fieldMap.${key}`)
  const cardIssues = issues.filter((f) => !f.path.includes('.fieldMap.'))
  const linked = config.fields.filter((f) => binding.fieldMap[f.key]).length
  const suggested = suggestFieldMap(config.fields, formFields)
  const canFill = Object.keys(suggested).filter((key) => !binding.fieldMap[key]).length
  const extraValues = design.bindings.length === 1
    ? formFields.filter((field) => ['STRING', 'NUMBER', 'DATE'].includes(field.type) && !Object.values(binding.fieldMap).includes(field.key))
    : []
  return (
    <section className="zrv-wf2-fcard" aria-label={name} data-issue={issueTone(issues)} data-wf2-path={`bindings[${index}]`}>
      <header className="zrv-wf2-fcard__head">
        <span className="zrv-wf2-fcard__icon" aria-hidden="true">
          <OrvexaIcon name="file-text" />
        </span>
        <div className="zrv-wf2-fcard__title">
          <b>{name}</b>
          <small>
            {binding.formCode ? `${binding.formCode} · ` : ''}
            {linked} of {config.fields.length} values linked
          </small>
        </div>
        <label className="zrv-wf2-fcard__event">
          <span>Starts on</span>
          <select className="ux-select" value={binding.eventCode} disabled={ctx.readOnly} onChange={(e) => update({ eventCode: e.target.value })}>
            {Object.entries(EVENT_LABELS).map(([code, label]) => (
              <option key={code} value={code}>{label}</option>
            ))}
          </select>
        </label>
        {!ctx.readOnly && (
          <button type="button" className="zrv-wf2-remove" aria-label={`Remove ${name} from this workflow`} onClick={() => onChange({ ...design, bindings: bindings.filter((_, i) => i !== index) })}>
            <OrvexaIcon name="trash-2" className="size-4" /> Remove
          </button>
        )}
      </header>

      <IssueList items={cardIssues} />
      {fields.status === 'error' && (
        <p className="zrv-wf2-fcard__warn" role="alert">
          Could not load this form&apos;s values. <button type="button" className="zrv-admin-link" onClick={fields.reload}>Retry</button>
        </p>
      )}
      {fields.status === 'ready' && fields.data.mappingVersionNo === null && (
        <p className="zrv-wf2-fcard__warn">
          <OrvexaIcon name="triangle-alert" className="size-4" /> Publish this form&apos;s data mapping first.
        </p>
      )}
      {!ctx.readOnly && canFill > 0 && (
        <div className="zrv-wf2-fcard__auto">
          <OrvexaIcon name="sparkles" className="size-4" />
          <span>{canFill} value{canFill === 1 ? '' : 's'} can be linked automatically.</span>
          <button type="button" className="btn-secondary" onClick={() => update({ fieldMap: { ...binding.fieldMap, ...suggested } })}>
            Link them
          </button>
        </div>
      )}

      <ul className="zrv-wf2-fmap" aria-label={`Values of ${name}`}>
        {config.fields.map((field) => {
          const target = binding.fieldMap[field.key] ?? ''
          const problems = rowIssues(field.key)
          return (
            <li key={field.key} data-ok={target ? 'true' : 'false'} data-issue={issueTone(problems)} data-wf2-path={`bindings[${index}].fieldMap.${field.key}`}>
              <span className="zrv-wf2-fmap__mark" aria-hidden="true">
                <OrvexaIcon name={target ? 'check' : 'minus'} />
              </span>
              <span className="zrv-wf2-fmap__name">
                {field.label}
                <small>{TYPE_LABELS[field.type]}</small>
              </span>
              <select className="ux-select" aria-label={`Form value for ${field.label}`} value={target} disabled={ctx.readOnly} onChange={(e) => setTarget(field.key, e.target.value)}>
                <option value="">Not linked</option>
                {formFields.filter((f) => typesCompatible(field.type, f.type)).map((f) => (
                  <option key={f.key} value={f.key}>{f.label}</option>
                ))}
              </select>
              {problems.length > 0 && (
                <div className="zrv-wf2-rowissue">
                  <IssueList items={problems} />
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {!ctx.readOnly && extraValues.length > 0 && (
        <div className="zrv-wf2-addrow">
          <select className="ux-select" aria-label="Form value to use in this workflow" value={selectedValue} onChange={(e) => setSelectedValue(e.target.value)}>
            <option value="">Use another form value…</option>
            {extraValues.map((field) => <option key={field.key} value={field.key}>{field.label}</option>)}
          </select>
          <button type="button" className="btn-secondary" disabled={!selectedValue} onClick={() => {
            const field = extraValues.find((item) => item.key === selectedValue)
            if (field) onChange(addFormValue(design, index, field))
            setSelectedValue('')
          }}>
            <OrvexaIcon name="plus" className="size-4" /> Add value
          </button>
        </div>
      )}

      <details className="zrv-wf2-more">
        <summary>More options</summary>
        <div className="zrv-wf2-fcard__options">
          <label className="field zrv-admin-field">
            <span>Organizations</span>
            <input className="ux-input" maxLength={400} value={binding.scopeKey} disabled={ctx.readOnly} placeholder="*" onChange={(e) => update({ scopeKey: e.target.value })} onBlur={(e) => update({ scopeKey: e.target.value.trim() || '*' })} />
            <small className="zrv-admin-hint">* means every organization.</small>
          </label>
        </div>
      </details>
    </section>
  )
}

export function FormsStep({ design, onChange, ctx }) {
  const { config, bindings } = design
  const [formId, setFormId] = useState('')
  const candidateFields = useResource(formId ? `wf2-form-fields:${formId}` : null, (signal) => wf2Service.formFields(formId, { signal }))
  const setFields = (fields) => onChange({ ...design, config: { ...config, fields } })
  const addField = () => {
    const key = localName('New value', config.fields.map((f) => f.key))
    setFields([...config.fields, { key, label: 'New value', type: 'STRING', role: null }])
  }
  const available = ctx.forms.filter((f) => !bindings.some((b) => b.formId === f.formId))
  const all = useAllIssues()
  const formIssues = all.filter((f) => f.path === 'bindings')
  const fieldIssues = issuesAt(all, 'fields')
  return (
    <div className="zrv-wf2-step">
      <IssueList items={formIssues} />
      {bindings.map((binding, index) => (
        <BindingCard key={`${binding.formId}-${index}`} binding={binding} index={index} design={design} onChange={onChange} ctx={ctx} />
      ))}
      {!bindings.length && (
        <p className="zrv-wf2-empty-line">
          <OrvexaIcon name="file-plus" className="size-4" /> No form uses this workflow yet. Add one below.
        </p>
      )}
      {!ctx.readOnly && available.length > 0 && (
        <div className="zrv-wf2-addrow">
          <select className="ux-select" aria-label="Form to add" value={formId} onChange={(e) => setFormId(e.target.value)}>
            <option value="">{bindings.length ? 'Add another form…' : 'Choose a form…'}</option>
            {available.map((f) => (
              <option key={f.formId} value={f.formId}>{f.formName} ({f.formCode})</option>
            ))}
          </select>
          <button
            type="button"
            className="btn-secondary"
            disabled={!formId || candidateFields.status !== 'ready' || candidateFields.data.mappingVersionNo === null}
            onClick={() => {
              const form = ctx.forms.find((f) => f.formId === formId)
              if (!form) return
              onChange(linkForm(design, form, candidateFields.data.fields ?? []))
              setFormId('')
            }}
          >
            <OrvexaIcon name="plus" className="size-4" /> Add
          </button>
          {candidateFields.status === 'error' && <span role="alert">Could not load this form&apos;s values. <button type="button" className="zrv-admin-link" onClick={candidateFields.reload}>Retry</button></span>}
          {candidateFields.status === 'ready' && candidateFields.data.mappingVersionNo === null && <span role="alert">Publish this form&apos;s data mapping before adding it.</span>}
        </div>
      )}

      <details className="zrv-wf2-more" open={fieldIssues.length > 0 || undefined} data-issue={issueTone(fieldIssues)} data-wf2-path="fields">
        <summary>Workflow values ({config.fields.length})</summary>
        <IssueList items={fieldIssues.filter((f) => f.path === 'fields')} />
        <ul className="zrv-wf2-vals" aria-label="Workflow values">
          {config.fields.map((field, index) => {
            const usage = fieldUsage(config, field.key)
            const used = usage.conditions + usage.approvers
            const set = (changes) => setFields(config.fields.map((f, i) => (i === index ? { ...f, ...changes } : changes.role && f.role === changes.role ? { ...f, role: null } : f)))
            const problems = issuesAt(fieldIssues, `fields[${index}]`)
            return (
              <li key={field.key} data-issue={issueTone(problems)} data-wf2-path={`fields[${index}]`}>
                <input className="ux-input" aria-label="Value name" maxLength={120} value={field.label} disabled={ctx.readOnly} onChange={(e) => set({ label: e.target.value })} />
                <select className="ux-select" aria-label={`Type of ${field.label}`} value={field.type} disabled={ctx.readOnly || used > 0} onChange={(e) => set({ type: e.target.value })}>
                  {Object.entries(TYPE_LABELS).map(([type, label]) => (
                    <option key={type} value={type}>{label}</option>
                  ))}
                </select>
                <select className="ux-select" aria-label={`Meaning of ${field.label}`} value={field.role ?? ''} disabled={ctx.readOnly} onChange={(e) => set({ role: e.target.value || null })}>
                  <option value="">No special meaning</option>
                  {Object.entries(ROLE_LABELS).map(([role, label]) => (
                    <option key={role} value={role}>{label}</option>
                  ))}
                </select>
                {used > 0 ? (
                  <span className="zrv-wf2-vals__used" title={`Used by ${used} rule${used === 1 ? '' : 's'}`}>
                    <OrvexaIcon name="lock" className="size-4" /> In use
                  </span>
                ) : (
                  !ctx.readOnly && (
                    <button type="button" className="zrv-wf2-remove zrv-wf2-remove--icon" aria-label={`Remove ${field.label}`} title="Remove" onClick={() => onChange({
                      ...design,
                      config: { ...config, fields: config.fields.filter((_, i) => i !== index) },
                      bindings: bindings.map((binding) => ({ ...binding, fieldMap: Object.fromEntries(Object.entries(binding.fieldMap).filter(([key]) => key !== field.key)) })),
                    })}>
                      <OrvexaIcon name="trash-2" className="size-4" />
                    </button>
                  )
                )}
                {problems.length > 0 && (
                  <div className="zrv-wf2-rowissue">
                    <IssueList items={problems} />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        {!ctx.readOnly && (
          <button type="button" className="zrv-admin-link zrv-wf2-vals__add" onClick={addField}>
            <OrvexaIcon name="plus" className="size-4" /> Add a custom value
          </button>
        )}
      </details>
    </div>
  )
}

// --- 2. Routes and conditions ----------------------------------------------------------------------
export function RoutesStep({ design, onChange, ctx }) {
  const { config, designMode } = design
  const setRoutes = (routes) => onChange({ ...design, config: { ...config, routes } })
  const drag = useDragReorder(config.routes, setRoutes)
  const lastIsDefault = !config.routes.at(-1)?.condition
  const all = useAllIssues()
  return (
    <div className="zrv-wf2-step">
      <fieldset className="field zrv-admin-field">
        <legend>Design mode</legend>
        <div className="zrv-wf2-checks">
          {[
            ['STANDARD', 'Standard', 'One route for every request.'],
            ['ADVANCED', 'Advanced', 'Different routes chosen by conditions, checked in order.'],
          ].map(([mode, title, hint]) => (
            <label key={mode} className="zrv-wf2-check zrv-wf2-check--card">
              <input type="radio" name="wf2-design-mode" checked={designMode === mode} disabled={ctx.readOnly} onChange={() => onChange({ ...design, designMode: mode })} />
              <span>
                <b>{title}</b>
                <small>{hint}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {designMode === 'STANDARD' ? (
        <Callout>
          <p>Every request follows one route. Switch to Advanced to route, for example, Production and Shared Services differently.</p>
        </Callout>
      ) : (
        <>
          <Callout>
            <p>
              Routes are checked from top to bottom and the <b>first match</b> is used. Make the last
              route the default (no condition), or requests matching no route stop with an exception
              for an administrator to resolve — never an automatic approval.
            </p>
          </Callout>
          {config.routes.map((route, index) => (
            <section key={route.id} className="zrv-wf2-card" aria-label={route.name} data-issue={issueTone(issuesAt(all, `routes[${index}]`, 'routes'))} data-wf2-path={`routes[${index}]`} data-drag-over={drag.over === index || undefined} {...drag.target(index)}>
              <div className="zrv-wf2-card__head">
                <span className="zrv-wf2-route-no">{index + 1}</span>
                <input className="ux-input" aria-label="Route name" maxLength={120} value={route.name} disabled={ctx.readOnly} onChange={(e) => setRoutes(config.routes.map((r, i) => (i === index ? { ...r, name: e.target.value } : r)))} />
                {!ctx.readOnly && (
                  <span className="zrv-wf2-row-actions">
                    <button type="button" className="zrv-wf2-drag-handle" aria-label={`Drag ${route.name} to reorder paths`} title="Drag to reorder" {...drag.handle(index)}><OrvexaIcon name="grip-vertical" className="size-4" /></button>
                    <button type="button" className="zrv-admin-link" disabled={index === 0} aria-label={`Move ${route.name} up`} onClick={() => setRoutes(move(config.routes, index, -1))}>
                      <OrvexaIcon name="arrow-up" className="size-4" />
                    </button>
                    <button type="button" className="zrv-admin-link" disabled={index === config.routes.length - 1} aria-label={`Move ${route.name} down`} onClick={() => setRoutes(move(config.routes, index, 1))}>
                      <OrvexaIcon name="arrow-down" className="size-4" />
                    </button>
                    {config.routes.length > 1 && (
                      <button type="button" className="zrv-wf2-remove" onClick={() => setRoutes(config.routes.filter((_, i) => i !== index))}>Remove<span className="sr-only"> route {route.name}</span></button>
                    )}
                  </span>
                )}
              </div>
              <IssueList items={issuesAt(all, `routes[${index}]`, 'routes')} />
              {route.condition ? (
                <>
                  <ConditionBuilder group={route.condition} path={`routes[${index}].condition`} fields={config.fields} readOnly={ctx.readOnly} onChange={(condition) => setRoutes(config.routes.map((r, i) => (i === index ? { ...r, condition } : r)))} />
                  {!ctx.readOnly && (
                    <button type="button" className="zrv-admin-link zrv-wf2-align-start" onClick={() => setRoutes(config.routes.map((r, i) => (i === index ? { ...r, condition: null } : r)))}>
                      Make this the default route (no condition)
                    </button>
                  )}
                </>
              ) : (
                <p className="zrv-admin-hint">
                  Default route — used for {describeCondition(null).toLowerCase()}.{' '}
                  {!ctx.readOnly && (
                    <button type="button" className="zrv-admin-link" onClick={() => setRoutes(config.routes.map((r, i) => (i === index ? { ...r, condition: newRoute(config).condition } : r)))}>
                      Add a condition
                    </button>
                  )}
                </p>
              )}
              <small className="zrv-admin-sub">{route.levels.length} approval level{route.levels.length === 1 ? '' : 's'} — edit them in the next step.</small>
            </section>
          ))}
          {!lastIsDefault && <p className="zrv-admin-hint">No default route: requests matching no route stop with an exception.</p>}
          {!ctx.readOnly && config.routes.length < 20 && (
            <button type="button" className="btn-secondary zrv-wf2-align-start" onClick={() => setRoutes([...config.routes, newRoute(config)])}>
              <OrvexaIcon name="plus" className="size-4" /> Add route
            </button>
          )}
        </>
      )}
    </div>
  )
}

// --- 3. Approval levels ---------------------------------------------------------------------------
function RoutePicker({ config, routeIndex, onSelect }) {
  if (config.routes.length < 2) return null
  return (
    <div className="zrv-wf2-tabs" role="group" aria-label="Routes">
      {config.routes.map((route, index) => (
        <button key={route.id} type="button" aria-pressed={routeIndex === index} className="zrv-wf2-tab" onClick={() => onSelect(index)}>
          {route.name}
        </button>
      ))}
    </div>
  )
}

function useRouteLevels(design, onChange, routeIndex) {
  const { config } = design
  const route = config.routes[Math.min(routeIndex, config.routes.length - 1)]
  const setLevels = (levels) =>
    onChange({ ...design, config: { ...config, routes: config.routes.map((r) => (r === route ? { ...r, levels } : r)) } })
  const setLevel = (index, changes) => setLevels(route.levels.map((l, i) => (i === index ? { ...l, ...changes } : l)))
  return { route, setLevels, setLevel }
}

function EmailRows({ events, config, setEmail, ctx, findings }) {
  return events.map((event) => {
    const value = config.emails?.[event] ?? ''
    const options = ctx.templates.filter((template) => template.eventCode === event || template.templateCode === value)
    const picked = options.find((template) => template.templateCode === value)
    const state = !value ? 'none' : picked && !picked.publishedVersionNo ? 'draft' : 'on'
    const problems = issuesAt(findings, `emails.${event}`)
    return (
      <li key={event} className="zrv-wf2-emailrow" data-state={state} data-issue={issueTone(problems)} data-wf2-path={`emails.${event}`}>
        <span className="zrv-wf2-emailrow__icon" aria-hidden="true">
          <OrvexaIcon name={state === 'none' ? 'mail-x' : 'mail-check'} />
        </span>
        <div className="zrv-wf2-emailrow__text">
          <label htmlFor={`wf2-email-${event}`}>{TEMPLATE_EVENT_LABELS[event]}</label>
          <small>{TEMPLATE_EVENT_HINTS[event]}</small>
          <IssueList items={problems} />
        </div>
        <select id={`wf2-email-${event}`} className="ux-select zrv-wf2-lf__control" value={value} disabled={ctx.readOnly} onChange={(e) => setEmail(event, e.target.value)}>
          <option value="">No email</option>
          {options.map((template) => (
            <option key={template.templateId} value={template.templateCode}>
              {template.templateName}{template.publishedVersionNo ? '' : ' (not published yet)'}
            </option>
          ))}
          {value && !options.length && <option value={value}>{value}</option>}
        </select>
        <span className="zrv-wf2-emailrow__state">
          {state === 'on' ? 'Sends email' : state === 'draft' ? 'Template not published yet' : options.length ? 'No email' : 'No template for this yet'}
        </span>
      </li>
    )
  })
}

export function LevelsStep({ design, onChange, ctx }) {
  const { routeIndex, setRouteIndex } = ctx
  const { route, setLevels, setLevel } = useRouteLevels(design, onChange, routeIndex)
  const drag = useDragReorder(route.levels, setLevels)
  const { config } = design
  const all = useAllIssues()
  const r = config.routes.indexOf(route)
  // In Standard mode there is no Paths step, so route-wide problems show here.
  const routeIssues = design.designMode === 'ADVANCED' ? [] : issuesAt(all, `routes[${r}]`, 'routes')
  return (
    <div className="zrv-wf2-step">
      <RoutePicker config={config} routeIndex={routeIndex} onSelect={setRouteIndex} />
      <IssueList items={routeIssues} />
      {route.levels.map((level, index) => {
        const levelPath = `routes[${r}].levels[${index}]`
        const extraIssues = [
          ...issuesAt(all, `${levelPath}.rejectionPolicy`),
          ...issuesAt(all, `${levelPath}.skipIfSameAsPrevious`),
          ...issuesAt(all, `${levelPath}.fyi`),
        ]
        return (
        <section key={level.id} className="zrv-wf2-card" aria-label={level.name} data-issue={issueTone(issuesAt(all, levelPath, 'levels'))} data-wf2-path={levelPath} data-drag-over={drag.over === index || undefined} {...drag.target(index)}>
          <div className="zrv-wf2-card__head">
            <span className="zrv-wf2-route-no">{index + 1}</span>
            <input className="ux-input" aria-label="Level name" maxLength={120} value={level.name} disabled={ctx.readOnly} onChange={(e) => setLevel(index, { name: e.target.value })} />
            {!ctx.readOnly && (
              <span className="zrv-wf2-row-actions">
                <button type="button" className="zrv-wf2-drag-handle" aria-label={`Drag ${level.name} to reorder approval levels`} title="Drag to reorder" {...drag.handle(index)}><OrvexaIcon name="grip-vertical" className="size-4" /></button>
                <button type="button" className="zrv-admin-link" disabled={index === 0} aria-label={`Move ${level.name} up`} onClick={() => setLevels(move(route.levels, index, -1))}>
                  <OrvexaIcon name="arrow-up" className="size-4" />
                </button>
                <button type="button" className="zrv-admin-link" disabled={index === route.levels.length - 1} aria-label={`Move ${level.name} down`} onClick={() => setLevels(move(route.levels, index, 1))}>
                  <OrvexaIcon name="arrow-down" className="size-4" />
                </button>
                <button type="button" className="zrv-wf2-remove" onClick={() => setLevels(route.levels.filter((_, i) => i !== index))}>Remove<span className="sr-only"> level {level.name}</span></button>
              </span>
            )}
          </div>
          <IssueList items={issuesAt(all, `routes[${r}].levels[${index}]`, 'levels')} />
          <ApproverEditor
            label="Approvers"
            path={`routes[${r}].levels[${index}].approvers`}
            rules={level.approvers}
            onChange={(approvers) => setLevel(index, { approvers })}
            fields={config.fields}
            roles={ctx.roles}
            resolvers={ctx.resolvers}
            readOnly={ctx.readOnly}
            emptyText="Add at least one approver."
          />
          {(level.approvers.length > 1 || level.mode !== 'ANY') && (
            <div className="zrv-wf2-form-grid">
              <div className="field zrv-admin-field">
                <label htmlFor={`wf2-mode-${level.id}`}>How many people must approve?</label>
                <select id={`wf2-mode-${level.id}`} className="ux-select" value={level.mode} disabled={ctx.readOnly} onChange={(e) => setLevel(index, { mode: e.target.value, quorum: e.target.value === 'QUORUM' ? level.quorum ?? 2 : null })}>
                  {Object.entries(MODE_LABELS).map(([mode, label]) => (
                    <option key={mode} value={mode}>{label}</option>
                  ))}
                </select>
              </div>
              {level.mode === 'QUORUM' && (
                <div className="field zrv-admin-field">
                  <label htmlFor={`wf2-quorum-${level.id}`}>Approvals needed</label>
                  <input id={`wf2-quorum-${level.id}`} className="ux-input" type="number" min={2} max={50} value={level.quorum ?? 2} disabled={ctx.readOnly} onChange={(e) => setLevel(index, { quorum: Math.max(1, Math.min(50, Number.parseInt(e.target.value, 10) || 2)) })} />
                </div>
              )}
            </div>
          )}
          <details className="zrv-wf2-more" open={extraIssues.length > 0 || undefined} data-issue={issueTone(extraIssues)}>
            <summary>More options (FYI, skip repeated approvers)</summary>
            {level.mode !== 'ANY' && (
              <div className="field zrv-admin-field">
                <label htmlFor={`wf2-reject-${level.id}`}>When should rejections stop approval?</label>
                <select id={`wf2-reject-${level.id}`} className="ux-select" value={level.rejectionPolicy} disabled={ctx.readOnly} onChange={(e) => setLevel(index, { rejectionPolicy: e.target.value })}>
                  {Object.entries(REJECTION_LABELS).map(([policy, label]) => (
                    <option key={policy} value={policy}>{label}</option>
                  ))}
                </select>
              </div>
            )}
            <label className="zrv-wf2-check zrv-wf2-align-start">
              <input type="checkbox" checked={level.skipIfSameAsPrevious} disabled={ctx.readOnly} onChange={(e) => setLevel(index, { skipIfSameAsPrevious: e.target.checked })} />
              Skip this level when its approver already approved the previous level
            </label>
            <ApproverEditor
              label="FYI (information only)"
              path={`${levelPath}.fyi`}
              rules={level.fyi}
              onChange={(fyi) => setLevel(index, { fyi })}
              fields={config.fields}
              roles={ctx.roles}
              resolvers={ctx.resolvers}
              readOnly={ctx.readOnly}
              emptyText="Nobody is informed at this level. FYI recipients never vote or block approval."
            />
          </details>
        </section>
        )
      })}
      {!ctx.readOnly && route.levels.length < 20 && (
        <button type="button" className="btn-secondary zrv-wf2-align-start" onClick={() => setLevels([...route.levels, newLevel(route.levels, `Level ${route.levels.length + 1}`)])}>
          <OrvexaIcon name="plus" className="size-4" /> Add level
        </button>
      )}
    </div>
  )
}

// --- 4. Actions and timing ------------------------------------------------------------------------
export function ActionsStep({ design, onChange, ctx }) {
  const { routeIndex, setRouteIndex } = ctx
  const { route, setLevel } = useRouteLevels(design, onChange, routeIndex)
  const all = useAllIssues()
  const r = design.config.routes.indexOf(route)
  const { config } = design
  const toggle = (list, item) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item])
  return (
    <div className="zrv-wf2-step">
      <RoutePicker config={config} routeIndex={routeIndex} onSelect={setRouteIndex} />
      <Callout icon="mail">
        <p>Every action always offers a comment box; tick where a comment is required.</p>
      </Callout>
      {route.levels.map((level, index) => {
        const levelPath = `routes[${r}].levels[${index}]`
        const slaPath = `${levelPath}.sla`
        const slaIssues = issuesAt(all, slaPath, 'actions')
        const configured = Boolean(level.sla.dueHours || level.sla.reminderEveryHours || level.sla.escalateAfterHours || level.sla.escalateTo)
        return (
        <section key={level.id} className="zrv-wf2-card" aria-label={`${level.name} actions`} data-issue={issueTone(issuesAt(all, levelPath, 'actions'))} data-wf2-path={levelPath}>
          <div className="zrv-wf2-card__head">
            <span className="zrv-wf2-route-no">{index + 1}</span>
            <b>{level.name}</b>
          </div>
          <IssueList items={issuesAt(all, `routes[${r}].levels[${index}]`, 'actions')} />
          <div className="ux-table-wrap">
            <table className="ux-table zrv-admin-table">
              <caption className="sr-only">Actions of {level.name}</caption>
              <thead>
                <tr>
                  <th scope="col">Action</th>
                  <th scope="col">Allowed</th>
                  <th scope="col">Comment required</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(ACTION_LABELS).map(([action, label]) => (
                  <tr key={action}>
                    <td>{label}</td>
                    <td>
                      <input type="checkbox" aria-label={`${label} allowed`} checked={level.actions.includes(action)} disabled={ctx.readOnly || action === 'APPROVE'} onChange={() => setLevel(index, { actions: toggle(level.actions, action) })} />
                    </td>
                    <td>
                      {action === 'RFI' ? (
                        <small className="zrv-admin-sub">Always (question and answer)</small>
                      ) : (
                        <input type="checkbox" aria-label={`${label} comment required`} checked={level.commentRequired.includes(action)} disabled={ctx.readOnly} onChange={() => setLevel(index, { commentRequired: toggle(level.commentRequired, action) })} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className="zrv-wf2-more" open={slaIssues.length > 0 || undefined} data-issue={issueTone(slaIssues)} data-wf2-path={slaPath}>
            <summary>Timing and escalation (optional){configured ? ' · configured' : ''}</summary>
            <div className="zrv-wf2-form-grid">
              {[
                ['dueHours', 'Due within (hours)'],
                ['reminderEveryHours', 'Remind every (hours)'],
                ['escalateAfterHours', 'Escalate after (hours)'],
              ].map(([key, label]) => (
                <div key={key} className="field zrv-admin-field">
                  <label htmlFor={`wf2-${key}-${level.id}`}>{label}</label>
                  <input id={`wf2-${key}-${level.id}`} className="ux-input" type="number" min={1} max={2160} placeholder="Not set" value={level.sla[key] ?? ''} disabled={ctx.readOnly} onChange={(e) => setLevel(index, { sla: { ...level.sla, [key]: hours(e.target.value) } })} />
                </div>
              ))}
            </div>
            {level.sla.escalateAfterHours && (
              <ApproverEditor
                label="Escalate to"
                path={`${slaPath}.escalateTo`}
                rules={level.sla.escalateTo ? [level.sla.escalateTo] : []}
                onChange={(rules) => setLevel(index, { sla: { ...level.sla, escalateTo: rules[0] ?? null } })}
                fields={config.fields}
                roles={ctx.roles}
                resolvers={ctx.resolvers}
                readOnly={ctx.readOnly}
                max={1}
                emptyText="Choose who is notified when the task is overdue. Escalation never approves automatically."
              />
            )}
          </details>
        </section>
        )
      })}
    </div>
  )
}

// --- 5. Emails ------------------------------------------------------------------------------------
export function EmailsStep({ design, onChange, ctx }) {
  const { config } = design
  const chosen = TEMPLATE_EVENTS.filter((event) => config.emails?.[event]).length
  const all = useAllIssues()
  const mainEvents = TEMPLATE_EVENTS.filter((event) => MAIN_EMAIL_EVENTS.includes(event))
  const otherEvents = TEMPLATE_EVENTS.filter((event) => !MAIN_EMAIL_EVENTS.includes(event))
  const otherChosen = otherEvents.filter((event) => config.emails?.[event]).length
  const otherIssues = otherEvents.flatMap((event) => issuesAt(all, `emails.${event}`))
  const setEmail = (event, code) => {
    const emails = { ...(config.emails ?? {}) }
    if (code) emails[event] = code
    else delete emails[event]
    onChange({ ...design, config: { ...config, emails } })
  }
  return (
    <div className="zrv-wf2-step">
      <Callout icon="mail">
        <p>
          Pick the email people get at each moment. <b>No email</b> is fine — people still see their tasks in
          <b> My approvals</b>. Approvers on leave are covered by their own delegations: their emails go to the substitute.
        </p>
      </Callout>
      <div className="zrv-wf2-emailbar">
        <span>
          <b>{chosen}</b> of {TEMPLATE_EVENTS.length} moments send an email
        </span>
        <Link className="zrv-admin-link" to={PATHS.templates}>
          <OrvexaIcon name="plus" className="size-4" /> Create or edit email templates
        </Link>
      </div>
      <ul className="zrv-wf2-emails">
        <EmailRows events={mainEvents} config={config} setEmail={setEmail} ctx={ctx} findings={all} />
      </ul>
      {otherEvents.length > 0 && (
        <details className="zrv-wf2-more" open={otherIssues.length > 0 || undefined} data-issue={issueTone(otherIssues)}>
          <summary>Other email moments (optional) · {otherChosen} configured</summary>
          <ul className="zrv-wf2-emails">
            <EmailRows events={otherEvents} config={config} setEmail={setEmail} ctx={ctx} findings={all} />
          </ul>
        </details>
      )}
    </div>
  )
}
