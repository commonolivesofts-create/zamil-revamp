import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import SearchSelect from '../components/SearchSelect.jsx'
import { Callout } from '../components/Wf2Ui.jsx'
import { rememberForm, recentFormIds } from '../wf2RecentForms.js'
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
  describeApprover,
  describeCondition,
  fieldUsage,
  addFormValue,
  bindingGroups,
  setFormEvents,
  updateFormBindings,
  linkForm,
  newLevel,
  newRoute,
  reorder,
  suggestFieldMap,
  typesCompatible,
} from '../wf2DesignModel.js'
import { PATHS } from '../wf2Model.js'
import { loadFormFields } from '../wf2PublishedMapping.js'
import ApproverEditor from './ApproverEditor.jsx'
import ConditionBuilder from './ConditionBuilder.jsx'
import { IssueList } from './Issues.jsx'
import { issueTone, issuesAt, useAllIssues } from './designIssues.js'
import EmptyState from '@/components/feedback/EmptyState.jsx'

// The editing steps of the workflow designer. `design` = { designMode, config, bindings } and
// `onChange(nextDesign)`; `ctx` carries lookups (forms, roles, resolvers) and readOnly.

const hours = (value) =>
  value === '' || value === null
    ? null
    : Math.max(1, Math.min(2160, Number.parseInt(value, 10) || 1))

function useDragReorder(items, onReorder) {
  const [dragging, setDragging] = useState(null)
  const [over, setOver] = useState(null)
  const [announcement, setAnnouncement] = useState('')
  const activeDrag = useRef(null)
  const hoveredIndex = useRef(null)
  const latest = useRef({ items, onReorder })
  useEffect(() => {
    latest.current = { items, onReorder }
    hoveredIndex.current = over
  }, [items, onReorder, over])

  useEffect(() => {
    if (dragging === null) return undefined
    const targetAt = (event) => {
      const row = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest('[data-wf2-sortable-index]')
      return row ? Number(row.dataset.wf2SortableIndex) : null
    }
    const onPointerMove = (event) => {
      if (event.pointerId !== activeDrag.current?.pointerId) return
      const target = targetAt(event)
      if (target !== null) {
        hoveredIndex.current = target
        setOver(target)
      }
    }
    const finish = (event, cancelled = false) => {
      const drag = activeDrag.current
      if (event.pointerId !== drag?.pointerId) return
      const target = cancelled ? null : (targetAt(event) ?? hoveredIndex.current)
      if (
        target !== null &&
        target !== drag.from &&
        target >= 0 &&
        target < latest.current.items.length
      ) {
        const itemName = latest.current.items[drag.from]?.name ?? 'Item'
        latest.current.onReorder(reorder(latest.current.items, drag.from, target))
        setAnnouncement(
          `${itemName} moved to position ${target + 1} of ${latest.current.items.length}.`,
        )
      }
      activeDrag.current = null
      hoveredIndex.current = null
      setDragging(null)
      setOver(null)
    }
    const onPointerUp = (event) => finish(event)
    const onPointerCancel = (event) => finish(event, true)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
    }
  }, [dragging])

  return {
    over,
    announcement,
    handle: (index) => ({
      onPointerDown: (event) => {
        if (event.button !== 0 || !event.isPrimary) return
        activeDrag.current = { from: index, pointerId: event.pointerId }
        hoveredIndex.current = null
        setAnnouncement('')
        setDragging(index)
        setOver(null)
      },
    }),
    moveTo: (from, to, name) => {
      if (from === to || to < 0 || to >= items.length) return
      onReorder(reorder(items, from, to))
      setAnnouncement(`${name} moved to position ${to + 1} of ${items.length}.`)
    },
  }
}

// --- 1. Form ----------------------------------------------------------------------------------------
function BindingCard({ group, design, onChange, ctx }) {
  const index = group.indices[0]
  const binding = design.bindings[index]
  const [selectedValue, setSelectedValue] = useState('')
  // Shared with "Add form" and kept for a minute, so switching tabs does not ask again.
  const fields = useResource(`wf2-form-fields:${binding.formId}`, () =>
    loadFormFields(binding.formId),
  )
  const formFields = fields.data?.fields ?? []
  const { config, bindings } = design
  // A form bound on several events (submit, resubmit) keeps one set of values for all of them.
  const update = (changes) => onChange(updateFormBindings(design, binding.formId, changes))
  const events = group.indices.map((i) => bindings[i].eventCode)
  const toggleEvent = (code) => {
    const next = events.includes(code) ? events.filter((e) => e !== code) : [...events, code]
    const ordered = Object.keys(EVENT_LABELS).filter((e) => next.includes(e))
    if (ordered.length) onChange(setFormEvents(design, binding.formId, ordered))
  }
  const setTarget = (key, target) => {
    const fieldMap = { ...binding.fieldMap }
    if (target) fieldMap[key] = target
    else delete fieldMap[key]
    update({ fieldMap })
  }
  const name = binding.formName ?? fields.data?.formName ?? `Form ${binding.formId}`
  const all = useAllIssues()
  const issues = group.indices.flatMap((i) => issuesAt(all, `bindings[${i}]`))
  const rowIssues = (key) =>
    issues.filter((f) => group.indices.some((i) => f.path === `bindings[${i}].fieldMap.${key}`))
  const cardIssues = issues.filter((f) => !f.path.includes('.fieldMap.'))
  const linked = config.fields.filter((f) => binding.fieldMap[f.key]).length
  const suggested = suggestFieldMap(config.fields, formFields)
  const canFill = Object.keys(suggested).filter((key) => !binding.fieldMap[key]).length
  const extraValues =
    bindingGroups(design.bindings).length === 1
      ? formFields.filter(
          (field) =>
            ['STRING', 'NUMBER', 'DATE'].includes(field.type) &&
            !Object.values(binding.fieldMap).includes(field.key),
        )
      : []
  return (
    <section
      className="zrv-wf2-fcard"
      aria-label={name}
      data-issue={issueTone(issues)}
      data-wf2-path={`bindings[${index}]`}
    >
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
        <fieldset className="zrv-wf2-fcard__events">
          <legend>Starts on</legend>
          {Object.entries(EVENT_LABELS).map(([code, label]) => (
            <label
              key={code}
              className="zrv-wf2-check"
              title={
                events.length === 1 && events[0] === code
                  ? 'At least one event is needed.'
                  : undefined
              }
            >
              <input
                type="checkbox"
                checked={events.includes(code)}
                disabled={ctx.readOnly || (events.length === 1 && events[0] === code)}
                onChange={() => toggleEvent(code)}
              />
              {label}
            </label>
          ))}
        </fieldset>
        {!ctx.readOnly && (
          <button
            type="button"
            className="zrv-wf2-remove"
            aria-label={`Remove ${name} from this workflow`}
            onClick={() =>
              onChange({ ...design, bindings: bindings.filter((b) => b.formId !== binding.formId) })
            }
          >
            <OrvexaIcon name="trash-2" className="size-4" /> Remove
          </button>
        )}
      </header>

      <IssueList items={cardIssues} />
      {fields.status === 'error' && (
        <p className="zrv-wf2-fcard__warn" role="alert">
          Could not load this form&apos;s values.{' '}
          <button type="button" className="zrv-admin-link" onClick={fields.reload}>
            Retry
          </button>
        </p>
      )}
      {fields.status === 'ready' && fields.data.mappingVersionNo === null && (
        <p className="zrv-wf2-fcard__warn">
          <OrvexaIcon name="triangle-alert" className="size-4" /> Publish this form&apos;s data
          mapping first.
        </p>
      )}
      {!ctx.readOnly && canFill > 0 && (
        <div className="zrv-wf2-fcard__auto">
          <OrvexaIcon name="sparkles" className="size-4" />
          <span>
            {canFill} value{canFill === 1 ? '' : 's'} can be linked automatically.
          </span>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => update({ fieldMap: { ...binding.fieldMap, ...suggested } })}
          >
            Link them
          </button>
        </div>
      )}

      <ul className="zrv-wf2-fmap" aria-label={`Values of ${name}`}>
        {config.fields.map((field) => {
          const target = binding.fieldMap[field.key] ?? ''
          const problems = rowIssues(field.key)
          return (
            <li
              key={field.key}
              data-ok={target ? 'true' : 'false'}
              data-issue={issueTone(problems)}
              data-wf2-path={`bindings[${index}].fieldMap.${field.key}`}
            >
              <span className="zrv-wf2-fmap__mark" aria-hidden="true">
                <OrvexaIcon name={target ? 'check' : 'minus'} />
              </span>
              <span className="zrv-wf2-fmap__name">
                {field.label}
                <small>{TYPE_LABELS[field.type]}</small>
              </span>
              <SearchSelect
                ariaLabel={`Form value for ${field.label}`}
                placeholder="Not linked"
                value={target}
                disabled={ctx.readOnly}
                options={[
                  { value: '', label: 'Not linked' },
                  ...formFields
                    .filter((f) => typesCompatible(field.type, f.type))
                    .map((f) => ({ value: f.key, label: f.label })),
                ]}
                onChange={(next) => setTarget(field.key, next)}
              />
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
          <SearchSelect
            ariaLabel="Form value to use in this workflow"
            placeholder="Use another form value…"
            value={selectedValue}
            options={[
              { value: '', label: 'Use another form value…' },
              ...extraValues.map((field) => ({ value: field.key, label: field.label })),
            ]}
            onChange={setSelectedValue}
          />
          <button
            type="button"
            className="btn-secondary"
            disabled={!selectedValue}
            onClick={() => {
              const field = extraValues.find((item) => item.key === selectedValue)
              if (field) onChange(addFormValue(design, index, field))
              setSelectedValue('')
            }}
          >
            <OrvexaIcon name="plus" className="size-4" /> Add value
          </button>
        </div>
      )}

      <details className="zrv-wf2-more">
        <summary>More options</summary>
        <div className="zrv-wf2-fcard__options">
          <label className="field zrv-admin-field">
            <span>Organizations</span>
            <input
              className="ux-input"
              maxLength={400}
              value={binding.scopeKey}
              disabled={ctx.readOnly}
              placeholder="*"
              onChange={(e) => update({ scopeKey: e.target.value })}
              onBlur={(e) => update({ scopeKey: e.target.value.trim() || '*' })}
            />
            <small className="zrv-admin-hint">* means every organization.</small>
          </label>
        </div>
      </details>
    </section>
  )
}

export function FormsStep({ design, onChange, ctx }) {
  const { config, bindings } = design
  const available = useMemo(() => {
    const bound = new Set(bindings.map((b) => b.formId))
    return ctx.forms.filter((f) => !bound.has(f.formId))
  }, [ctx.forms, bindings])
  // Arriving from the data-mapping → emails → workflow flow preselects that form.
  const [formId, setFormId] = useState(() =>
    ctx.connectedFormId && available.some((f) => f.formId === ctx.connectedFormId)
      ? ctx.connectedFormId
      : '',
  )
  const [adding, setAdding] = useState(null)
  const [formError, setFormError] = useState('')
  const setFields = (fields) => onChange({ ...design, config: { ...config, fields } })
  const addField = () => {
    const key = localName(
      'New value',
      config.fields.map((f) => f.key),
    )
    setFields([...config.fields, { key, label: 'New value', type: 'STRING', role: null }])
  }
  const all = useAllIssues()
  const formIssues = all.filter((f) => f.path === 'bindings')
  const fieldIssues = issuesAt(all, 'fields')
  // Browser storage is read once per visit to this step, not on every keystroke; a form added
  // here leaves the suggestions anyway, so they need no re-read.
  const [recentRank] = useState(() => new Map(recentFormIds().map((id, index) => [id, index])))
  const suggestions = useMemo(() => {
    const rank = (form) => recentRank.get(form.formId) ?? recentRank.size + 1
    return available
      .filter((form) => form.publishedMappingNo !== null)
      .sort(
        (a, b) =>
          rank(a) - rank(b) || String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')),
      )
      .slice(0, 3)
  }, [available, recentRank])
  const addForm = async (form) => {
    if (!form || ctx.readOnly || adding) return
    setAdding(form.formId)
    setFormError('')
    try {
      const fields = await loadFormFields(form.formId)
      if (fields.mappingVersionNo === null) {
        setFormError('Publish this form’s data mapping before adding it.')
        return
      }
      onChange(linkForm(design, form, fields.fields ?? []))
      rememberForm(form.formId)
      setFormId('')
    } catch {
      setFormError('Could not load this form’s values. Retry, or publish its data mapping first.')
    } finally {
      setAdding(null)
    }
  }
  const connected = ctx.forms.find((f) => f.formId === ctx.connectedFormId)
  const connectedAdded = Boolean(connected && bindings.some((b) => b.formId === connected.formId))
  return (
    <div className="zrv-wf2-step">
      <div className="zrv-wf2-formpick">
        <div className="zrv-wf2-formpick__label">
          <span className="zrv-wf2-formpick__icon" aria-hidden="true">
            <OrvexaIcon name="file-plus" />
          </span>
          <div>
            <b>{bindings.length ? 'Add another form' : 'Choose a form to start this workflow'}</b>
            <small>Requests from this form follow the approval steps you set below.</small>
          </div>
        </div>
        {connectedAdded && (
          <p className="zrv-wf2-connected">
            <OrvexaIcon name="link" className="size-4" /> {connected.formName} was selected for you
            from the setup flow.
          </p>
        )}
        {!ctx.readOnly && available.length > 0 && (
          <div className="zrv-wf2-formpick__control">
            <SearchSelect
              className="zrv-wf2-formpick__select"
              ariaLabel="Form to add"
              placeholder={
                bindings.length
                  ? 'Search forms to add…'
                  : 'Search forms — personal requisition, leave, visa…'
              }
              value={formId}
              options={[
                { value: '', label: bindings.length ? 'Add another form…' : 'Choose a form…' },
                ...available.map((f) => ({
                  value: f.formId,
                  label: `${f.formName} (${f.formCode})`,
                })),
              ]}
              onChange={setFormId}
            />
            <button
              type="button"
              className="btn-primary zrv-wf2-formpick__add"
              disabled={!formId || Boolean(adding)}
              onClick={() => addForm(available.find((f) => f.formId === formId))}
            >
              <OrvexaIcon name="plus" className="size-4" /> {adding ? 'Adding…' : 'Add form'}
            </button>
          </div>
        )}
        {suggestions.length > 0 && !ctx.readOnly && (
          <div className="zrv-wf2-formpick__suggest">
            <span>
              <OrvexaIcon name="sparkles" className="size-4" /> Suggested for you
            </span>
            {suggestions.map((form) => (
              <button
                key={form.formId}
                type="button"
                disabled={Boolean(adding)}
                onClick={() => addForm(form)}
              >
                {form.formName} <small>{form.formCode}</small>{' '}
                <OrvexaIcon name="plus" className="size-4" />
              </button>
            ))}
          </div>
        )}
        {formError && (
          <span role="alert" className="zrv-auth-field-error">
            {formError}
          </span>
        )}
      </div>
      <IssueList items={formIssues} />
      {bindingGroups(bindings).map((group) => (
        <BindingCard
          key={group.formId}
          group={group}
          design={design}
          onChange={onChange}
          ctx={ctx}
        />
      ))}

      <details
        className="zrv-wf2-more"
        open={fieldIssues.length > 0 || undefined}
        data-issue={issueTone(fieldIssues)}
        data-wf2-path="fields"
      >
        <summary>Workflow values ({config.fields.length})</summary>
        <IssueList items={fieldIssues.filter((f) => f.path === 'fields')} />
        <ul className="zrv-wf2-vals" aria-label="Workflow values">
          {config.fields.map((field, index) => {
            const usage = fieldUsage(config, field.key)
            const used = usage.conditions + usage.approvers
            const set = (changes) =>
              setFields(
                config.fields.map((f, i) =>
                  i === index
                    ? { ...f, ...changes }
                    : changes.role && f.role === changes.role
                      ? { ...f, role: null }
                      : f,
                ),
              )
            const problems = issuesAt(fieldIssues, `fields[${index}]`)
            return (
              <li
                key={field.key}
                data-issue={issueTone(problems)}
                data-wf2-path={`fields[${index}]`}
              >
                <input
                  className="ux-input"
                  aria-label="Value name"
                  maxLength={120}
                  value={field.label}
                  disabled={ctx.readOnly}
                  onChange={(e) => set({ label: e.target.value })}
                />
                <select
                  className="ux-select"
                  aria-label={`Type of ${field.label}`}
                  value={field.type}
                  disabled={ctx.readOnly || used > 0}
                  onChange={(e) => set({ type: e.target.value })}
                >
                  {Object.entries(TYPE_LABELS).map(([type, label]) => (
                    <option key={type} value={type}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  className="ux-select"
                  aria-label={`Meaning of ${field.label}`}
                  value={field.role ?? ''}
                  disabled={ctx.readOnly}
                  onChange={(e) => set({ role: e.target.value || null })}
                >
                  <option value="">No special meaning</option>
                  {Object.entries(ROLE_LABELS).map(([role, label]) => (
                    <option key={role} value={role}>
                      {label}
                    </option>
                  ))}
                </select>
                {used > 0 ? (
                  <span
                    className="zrv-wf2-vals__used"
                    title={`Used by ${used} rule${used === 1 ? '' : 's'}`}
                  >
                    <OrvexaIcon name="lock" className="size-4" /> In use
                  </span>
                ) : (
                  !ctx.readOnly && (
                    <button
                      type="button"
                      className="zrv-wf2-remove zrv-wf2-remove--icon"
                      aria-label={`Remove ${field.label}`}
                      title="Remove"
                      onClick={() =>
                        onChange({
                          ...design,
                          config: {
                            ...config,
                            fields: config.fields.filter((_, i) => i !== index),
                          },
                          bindings: bindings.map((binding) => ({
                            ...binding,
                            fieldMap: Object.fromEntries(
                              Object.entries(binding.fieldMap).filter(([key]) => key !== field.key),
                            ),
                          })),
                        })
                      }
                    >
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
  const fieldSuggestions = config.fields
    .filter((field) => ['NUMBER', 'DATE', 'STRING'].includes(field.type))
    .slice(0, 3)
  const addCondition = (index, field) => {
    const operator = field.type === 'NUMBER' ? 'GREATER_THAN' : 'EQUALS'
    setRoutes(
      config.routes.map((route, i) =>
        i === index
          ? {
              ...route,
              condition: { op: 'AND', rules: [{ field: field.key, operator, value: '' }] },
            }
          : route,
      ),
    )
  }
  return (
    <div className="zrv-wf2-step">
      <div className="zrv-wf2-routepick">
        <div className="zrv-wf2-routepick__label">
          <span className="zrv-wf2-routepick__icon" aria-hidden="true">
            <OrvexaIcon name="git-fork" />
          </span>
          <div>
            <b>How should requests be routed?</b>
            <small>
              One path for everything, or conditions that send different requests to different
              approvers.
            </small>
          </div>
        </div>
        <div className="zrv-wf2-routepick__modes" role="group" aria-label="Design mode">
          {[
            ['STANDARD', 'Standard', 'Same approvers for every request', 'list-ordered'],
            ['ADVANCED', 'Advanced', 'Different approvers by condition', 'git-fork'],
          ].map(([mode, title, hint, icon]) => (
            <button
              key={mode}
              type="button"
              aria-pressed={designMode === mode}
              disabled={ctx.readOnly}
              onClick={() => onChange({ ...design, designMode: mode })}
            >
              <OrvexaIcon name={icon} className="size-4" />
              <span>
                <b>{title}</b>
                <small>{hint}</small>
              </span>
            </button>
          ))}
        </div>
      </div>
      {designMode === 'STANDARD' ? (
        <Callout icon="git-fork">
          <p>
            Every request follows one route. To add conditions such as <b>= is</b>,{' '}
            <b>&gt; more than</b> or <b>&lt; less than</b>, switch to Advanced — then different
            requests can follow different approvers.
          </p>
          {!ctx.readOnly && (
            <button
              type="button"
              className="btn-secondary zrv-wf2-align-start"
              onClick={() => onChange({ ...design, designMode: 'ADVANCED' })}
            >
              <OrvexaIcon name="git-fork" className="size-4" /> Switch to Advanced
            </button>
          )}
        </Callout>
      ) : (
        <>
          <p className="sr-only" role="status" aria-live="polite">
            {drag.announcement}
          </p>
          <p className="zrv-wf2-routehint">
            <OrvexaIcon name="info" className="size-4" /> Paths are checked top to bottom — the{' '}
            <b>first match</b> wins. Keep the last path with no condition as the default.
          </p>
          {config.routes.map((route, index) => (
            <section
              key={route.id}
              className="zrv-wf2-card"
              aria-label={route.name}
              data-wf2-sortable-index={index}
              data-issue={issueTone(issuesAt(all, `routes[${index}]`, 'routes'))}
              data-wf2-path={`routes[${index}]`}
              data-drag-over={drag.over === index || undefined}
            >
              <div className="zrv-wf2-card__head">
                <span className="zrv-wf2-route-no">{index + 1}</span>
                <input
                  className="ux-input"
                  aria-label="Route name"
                  maxLength={120}
                  value={route.name}
                  disabled={ctx.readOnly}
                  onChange={(e) =>
                    setRoutes(
                      config.routes.map((r, i) =>
                        i === index ? { ...r, name: e.target.value } : r,
                      ),
                    )
                  }
                />
                {!ctx.readOnly && (
                  <span className="zrv-wf2-row-actions">
                    <button
                      type="button"
                      className="zrv-wf2-drag-handle"
                      aria-label={`Drag ${route.name} to reorder paths`}
                      title="Drag to reorder; arrow buttons also work"
                      {...drag.handle(index)}
                    >
                      <OrvexaIcon name="grip-vertical" className="size-4" />
                    </button>
                    <button
                      type="button"
                      className="zrv-admin-link"
                      disabled={index === 0}
                      aria-label={`Move ${route.name} up`}
                      onClick={() => drag.moveTo(index, index - 1, route.name)}
                    >
                      <OrvexaIcon name="arrow-up" className="size-4" />
                    </button>
                    <button
                      type="button"
                      className="zrv-admin-link"
                      disabled={index === config.routes.length - 1}
                      aria-label={`Move ${route.name} down`}
                      onClick={() => drag.moveTo(index, index + 1, route.name)}
                    >
                      <OrvexaIcon name="arrow-down" className="size-4" />
                    </button>
                    {config.routes.length > 1 && (
                      <button
                        type="button"
                        className="zrv-wf2-remove"
                        onClick={() => setRoutes(config.routes.filter((_, i) => i !== index))}
                      >
                        Remove<span className="sr-only"> route {route.name}</span>
                      </button>
                    )}
                  </span>
                )}
              </div>
              <IssueList items={issuesAt(all, `routes[${index}]`, 'routes')} />
              {route.condition ? (
                <>
                  <ConditionBuilder
                    group={route.condition}
                    path={`routes[${index}].condition`}
                    fields={config.fields}
                    readOnly={ctx.readOnly}
                    onChange={(condition) =>
                      setRoutes(
                        config.routes.map((r, i) => (i === index ? { ...r, condition } : r)),
                      )
                    }
                  />
                  {!ctx.readOnly && (
                    <button
                      type="button"
                      className="zrv-admin-link zrv-wf2-align-start"
                      onClick={() =>
                        setRoutes(
                          config.routes.map((r, i) =>
                            i === index ? { ...r, condition: null } : r,
                          ),
                        )
                      }
                    >
                      Make this the default route (no condition)
                    </button>
                  )}
                </>
              ) : (
                <div className="zrv-wf2-route-suggest">
                  <p>
                    <OrvexaIcon name="sparkles" className="size-4" /> Quick conditions{' '}
                    <small>default path — used for {describeCondition(null).toLowerCase()}</small>
                  </p>
                  <div>
                    {fieldSuggestions.map((field) => (
                      <button
                        key={field.key}
                        type="button"
                        disabled={ctx.readOnly}
                        onClick={() => addCondition(index, field)}
                      >
                        {field.label}{' '}
                        <small>{field.type === 'NUMBER' ? '> more than' : '= is'}</small>{' '}
                        <OrvexaIcon name="plus" className="size-4" />
                      </button>
                    ))}
                    {!ctx.readOnly && (
                      <button
                        type="button"
                        onClick={() =>
                          setRoutes(
                            config.routes.map((r, i) =>
                              i === index ? { ...r, condition: newRoute(config).condition } : r,
                            ),
                          )
                        }
                      >
                        Build a condition <OrvexaIcon name="chevron-right" className="size-4" />
                      </button>
                    )}
                  </div>
                </div>
              )}
              <small className="zrv-admin-sub">
                {route.levels.length} approval level{route.levels.length === 1 ? '' : 's'} — edit
                them in the next step.
              </small>
            </section>
          ))}
          {!lastIsDefault && (
            <p className="zrv-admin-hint">
              No default route: requests matching no route stop with an exception.
            </p>
          )}
          {!ctx.readOnly && config.routes.length < 20 && (
            <button
              type="button"
              className="btn-secondary zrv-wf2-align-start"
              onClick={() => setRoutes([...config.routes, newRoute(config)])}
            >
              <OrvexaIcon name="plus" className="size-4" /> Add route
            </button>
          )}
        </>
      )}
    </div>
  )
}

// --- 3. Approval graph --------------------------------------------------------------------------
/** A vertical flow: Submitted → each approval level → Approved. Levels are dragged to reorder. */
function ApprovalGraph({ design, onChange, ctx }) {
  const { config } = design
  const { routeIndex } = ctx
  const route = config.routes[Math.min(routeIndex, config.routes.length - 1)]
  const r = config.routes.indexOf(route)
  const setLevels = (levels) =>
    onChange({
      ...design,
      config: {
        ...config,
        routes: config.routes.map((item, i) => (i === r ? { ...item, levels } : item)),
      },
    })
  const setLevelsCapped = (levels) => setLevels(levels.slice(0, 20))
  const setLevel = (index, changes) =>
    setLevels(route.levels.map((level, i) => (i === index ? { ...level, ...changes } : level)))
  const drag = useDragReorder(route?.levels ?? [], setLevelsCapped)
  // No level is expanded on load — the user chooses which one to set up.
  const [openLevel, setOpenLevel] = useState(-1)
  const all = useAllIssues()
  if (!route) return null
  return (
    <div className="zrv-wf2-agraph">
      <p className="sr-only" role="status" aria-live="polite">
        {drag.announcement}
      </p>
      <div className="zrv-wf2-agraph__caption">
        <OrvexaIcon name="route" className="size-4" /> How a request moves{' '}
        <small>top to bottom</small>
      </div>
      <div className="zrv-wf2-agraph__end is-start">
        <OrvexaIcon name="send" className="size-4" /> <b>Submitted</b>{' '}
        <small>by the requester</small>
      </div>
      {route.levels.map((level, index) => {
        const levelPath = `routes[${r}].levels[${index}]`
        const problems = issuesAt(all, levelPath, 'levels')
        return (
          <div
            key={level.id}
            id={`wf2-level-${level.id}`}
            className="zrv-wf2-agraph__step"
            data-wf2-sortable-index={index}
            data-wf2-path={levelPath}
            data-issue={issueTone(problems)}
            data-drag-over={drag.over === index || undefined}
          >
            <span className="zrv-wf2-agraph__connector" aria-hidden="true" />
            <div className="zrv-wf2-agraph__node" data-kind={level.approvers[0]?.type ?? 'EMPTY'}>
              <div className="zrv-wf2-agraph__nodehead">
                <span className="zrv-wf2-agraph__num">{index + 1}</span>
                <input
                  className="ux-input"
                  aria-label="Level name"
                  maxLength={120}
                  value={level.name}
                  disabled={ctx.readOnly}
                  onChange={(event) => setLevel(index, { name: event.target.value })}
                />
                <span className="zrv-wf2-agraph__mode">{MODE_LABELS[level.mode]}</span>
                {!ctx.readOnly && (
                  <span className="zrv-wf2-row-actions">
                    <button
                      type="button"
                      className="zrv-wf2-drag-handle"
                      aria-label={`Drag ${level.name} to reorder`}
                      title="Drag to reorder"
                      {...drag.handle(index)}
                    >
                      <OrvexaIcon name="grip-vertical" className="size-4" />
                    </button>
                    <button
                      type="button"
                      className="zrv-admin-link"
                      disabled={index === 0}
                      aria-label={`Move ${level.name} up`}
                      onClick={() => drag.moveTo(index, index - 1, level.name)}
                    >
                      <OrvexaIcon name="arrow-up" className="size-4" />
                    </button>
                    <button
                      type="button"
                      className="zrv-admin-link"
                      disabled={index === route.levels.length - 1}
                      aria-label={`Move ${level.name} down`}
                      onClick={() => drag.moveTo(index, index + 1, level.name)}
                    >
                      <OrvexaIcon name="arrow-down" className="size-4" />
                    </button>
                    <button
                      type="button"
                      className="zrv-wf2-remove"
                      onClick={() => setLevels(route.levels.filter((_, i) => i !== index))}
                    >
                      Remove<span className="sr-only"> {level.name}</span>
                    </button>
                  </span>
                )}
              </div>
              <div className="zrv-wf2-agraph__who">
                {level.approvers.length ? (
                  level.approvers.map((rule, k) => (
                    <span key={k} className="zrv-wf2-agraph__chip">
                      <OrvexaIcon name="user" className="size-3" />{' '}
                      {describeApprover(rule, config.fields, ctx.roles)}
                    </span>
                  ))
                ) : (
                  <span className="is-empty">No approver yet</span>
                )}
                <button
                  type="button"
                  className="zrv-wf2-agraph__edit"
                  onClick={() => setOpenLevel(openLevel === index ? -1 : index)}
                >
                  {openLevel === index
                    ? 'Done'
                    : level.approvers.length
                      ? 'Edit approvers'
                      : 'Choose approvers'}
                </button>
              </div>
              <IssueList items={problems} />
              {openLevel === index && (
                <div className="zrv-wf2-agraph__panel">
                  <div className="zrv-wf2-agraph__edithint">
                    <span className="zrv-wf2-agraph__edithint-tag">
                      <OrvexaIcon name="list-ordered" className="size-4" /> Level {index + 1}
                    </span>
                    <span className="zrv-wf2-agraph__edithint-text">
                      <b>Same-level approvers.</b> Adding here adds another person to this level.
                      Use “Add approval level” below for the next step.
                    </span>
                  </div>
                  <ApproverEditor
                    label={`Level ${index + 1} approvers`}
                    addLabel="Add person to this level"
                    path={`${levelPath}.approvers`}
                    rules={level.approvers}
                    onChange={(approvers) => setLevel(index, { approvers })}
                    fields={config.fields}
                    roles={ctx.roles}
                    resolvers={ctx.resolvers}
                    readOnly={ctx.readOnly}
                    emptyText="Add at least one approver."
                    canSkipLevel
                  />
                  <label className="zrv-wf2-check zrv-wf2-align-start">
                    <input
                      type="checkbox"
                      checked={Boolean(level.excludeRequester)}
                      disabled={ctx.readOnly}
                      onChange={(event) =>
                        setLevel(index, { excludeRequester: event.target.checked })
                      }
                    />
                    <span>
                      Nobody approves their own request at this level
                      <br />
                      <small>
                        If the requester is the only approver, their direct supervisor approves
                        instead.
                      </small>
                    </span>
                  </label>
                  <div className="zrv-wf2-agraph__options">
                    <label>
                      How many must approve?
                      <select
                        className="ux-select"
                        value={level.mode}
                        disabled={ctx.readOnly}
                        onChange={(event) =>
                          setLevel(index, {
                            mode: event.target.value,
                            quorum: event.target.value === 'QUORUM' ? (level.quorum ?? 2) : null,
                          })
                        }
                      >
                        {Object.entries(MODE_LABELS).map(([mode, label]) => (
                          <option key={mode} value={mode}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {level.mode === 'QUORUM' && (
                      <label>
                        Approvals needed
                        <input
                          className="ux-input"
                          type="number"
                          min={2}
                          max={50}
                          value={level.quorum ?? 2}
                          disabled={ctx.readOnly}
                          onChange={(event) =>
                            setLevel(index, {
                              quorum: Math.max(
                                1,
                                Math.min(50, Number.parseInt(event.target.value, 10) || 2),
                              ),
                            })
                          }
                        />
                      </label>
                    )}
                  </div>
                  <details className="zrv-wf2-more">
                    <summary>More options (FYI, rejection, skip)</summary>
                    {level.mode !== 'ANY' && (
                      <label>
                        When rejections stop approval
                        <select
                          className="ux-select"
                          value={level.rejectionPolicy}
                          disabled={ctx.readOnly}
                          onChange={(event) =>
                            setLevel(index, { rejectionPolicy: event.target.value })
                          }
                        >
                          {Object.entries(REJECTION_LABELS).map(([policy, label]) => (
                            <option key={policy} value={policy}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className="zrv-wf2-check zrv-wf2-align-start">
                      <input
                        type="checkbox"
                        checked={level.skipIfSameAsPrevious}
                        disabled={ctx.readOnly}
                        onChange={(event) =>
                          setLevel(index, { skipIfSameAsPrevious: event.target.checked })
                        }
                      />
                      Skip this level when its approver already approved the previous level
                    </label>
                    <ApproverEditor
                      label={`Level ${index + 1} FYI (information only)`}
                      addLabel="Add person to inform"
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
                </div>
              )}
            </div>
          </div>
        )
      })}
      <span className="zrv-wf2-agraph__connector" aria-hidden="true" />
      {!ctx.readOnly && route.levels.length < 20 && (
        <button
          type="button"
          className="zrv-wf2-agraph__add"
          onClick={() =>
            setLevelsCapped([
              ...route.levels,
              newLevel(route.levels, `Level ${route.levels.length + 1}`),
            ])
          }
        >
          <OrvexaIcon name="plus" className="size-4" /> Add approval level
        </button>
      )}
      <span className="zrv-wf2-agraph__connector" aria-hidden="true" />
      <div className="zrv-wf2-agraph__end is-end">
        <OrvexaIcon name="flag" className="size-4" /> <b>Approved</b>{' '}
        <small>form updated · requester told</small>
      </div>
    </div>
  )
}

// --- 3b. Approval: one path = one condition + its ordered levels ----------------------------------
export function ApprovalStep({ design, onChange, ctx }) {
  const { config } = design
  const { routeIndex, setRouteIndex } = ctx
  // The server ties mode to the route shape: STANDARD = exactly one unconditional route.
  const updateRoutes = (routes, mode = design.designMode ?? 'STANDARD') =>
    onChange({ ...design, designMode: mode, config: { ...config, routes } })
  const setRoutes = (routes) => updateRoutes(routes)
  const drag = useDragReorder(config.routes, setRoutes)
  const index = Math.min(routeIndex, config.routes.length - 1)
  const route = config.routes[index]
  const all = useAllIssues()
  const fieldSuggestions = config.fields
    .filter((field) => ['NUMBER', 'DATE', 'STRING'].includes(field.type))
    .slice(0, 3)
  if (!route) return <EmptyState variant="compact" title="No approval path yet" text="Add one below." />
  // One route with no condition is the server's representation of a simple approval — no paths.
  const simple = config.routes.length === 1 && !config.routes[0].condition
  const makeSimple = () => {
    if (simple || ctx.readOnly) return
    const levels = config.routes.flatMap((item) => item.levels)
    const taken = []
    const merged = levels.length
      ? levels.map((level) => {
          const id = localName(level.id, taken)
          taken.push(id)
          return { ...level, id }
        })
      : [newLevel([], 'Level 1')]
    updateRoutes(
      [{ ...config.routes[0], name: 'Approval', condition: null, levels: merged.slice(0, 20) }],
      'STANDARD',
    )
    setRouteIndex(0)
  }
  const makePaths = () => {
    if (!simple || ctx.readOnly) return
    updateRoutes([config.routes[0], newRoute(config)], 'ADVANCED')
    setRouteIndex(1)
  }
  const setCondition = (condition) =>
    updateRoutes(
      config.routes.map((r, i) => (i === index ? { ...r, condition } : r)),
      'ADVANCED',
    )
  const addCondition = (field) => {
    const operator = field.type === 'NUMBER' ? 'GREATER_THAN' : 'EQUALS'
    setCondition({ op: 'AND', rules: [{ field: field.key, operator, value: '' }] })
  }
  return (
    <div className="zrv-wf2-step">
      <p className="sr-only" role="status" aria-live="polite">
        {drag.announcement}
      </p>
      <div className="zrv-wf2-approvalpick">
        <span className="zrv-wf2-approvalpick__icon" aria-hidden="true">
          <OrvexaIcon name={simple ? 'list-ordered' : 'git-fork'} />
        </span>
        <div>
          <b>Set up approval</b>
          <small>
            {simple
              ? 'Every request follows these approval levels in order. No paths or conditions needed.'
              : 'Each path says when it applies and who approves. The first matching path is used; a path with no condition is the default.'}
          </small>
        </div>
        <div className="zrv-wf2-approvalpick__modes" role="group" aria-label="Approval type">
          <button
            type="button"
            aria-pressed={simple}
            disabled={ctx.readOnly || simple}
            onClick={makeSimple}
          >
            <OrvexaIcon name="list-ordered" className="size-4" /> No paths
          </button>
          <button type="button" aria-pressed={!simple} disabled={ctx.readOnly} onClick={makePaths}>
            <OrvexaIcon name="git-fork" className="size-4" /> Conditional paths
          </button>
        </div>
      </div>
      {simple ? (
        <p className="zrv-wf2-routehint">
          <OrvexaIcon name="info" className="size-4" /> Simple approval — add the levels below in
          the order they should act. Choose <b>Conditional paths</b> if different requests need
          different approvers.
        </p>
      ) : (
        <>
          <p className="zrv-wf2-routehint">
            <OrvexaIcon name="info" className="size-4" /> Paths are checked top to bottom — the{' '}
            <b>first match</b> wins. Rename each path so people know what it is for, and keep the{' '}
            <b>default path (no condition) last</b> so nothing falls through.
          </p>
          <div className="zrv-wf2-pathbar" role="group" aria-label="Approval paths">
            {config.routes.map((item, i) => (
              <span
                key={item.id}
                className="zrv-wf2-pathbar__item"
                data-wf2-sortable-index={i}
                data-drag-over={drag.over === i || undefined}
                data-issue={issueTone(issuesAt(all, `routes[${i}]`))}
              >
                <button
                  type="button"
                  className="zrv-wf2-pathbar__pick"
                  aria-label={`Edit path ${i + 1}`}
                  aria-pressed={i === index}
                  onClick={() => setRouteIndex(i)}
                >
                  <b>{i + 1}</b>
                </button>
                <input
                  className="zrv-wf2-pathbar__name"
                  aria-label={`Name of path ${i + 1}`}
                  title="Rename this path"
                  maxLength={120}
                  value={item.name}
                  disabled={ctx.readOnly}
                  onChange={(event) =>
                    updateRoutes(
                      config.routes.map((route, j) =>
                        j === i ? { ...route, name: event.target.value } : route,
                      ),
                    )
                  }
                />
                <small>{item.condition ? 'condition' : 'default'}</small>
                {!ctx.readOnly && (
                  <span className="zrv-wf2-row-actions">
                    <button
                      type="button"
                      className="zrv-wf2-drag-handle"
                      aria-label={`Drag ${item.name} to reorder paths`}
                      title="Drag to reorder"
                      {...drag.handle(i)}
                    >
                      <OrvexaIcon name="grip-vertical" className="size-4" />
                    </button>
                    {config.routes.length > 1 && (
                      <button
                        type="button"
                        className="zrv-wf2-remove zrv-wf2-remove--icon"
                        aria-label={`Remove path ${item.name}`}
                        title="Remove path"
                        onClick={() => {
                          const next = config.routes.filter((_, j) => j !== i)
                          updateRoutes(next, 'ADVANCED')
                          setRouteIndex(Math.min(index, next.length - 1))
                        }}
                      >
                        <OrvexaIcon name="trash-2" className="size-4" />
                      </button>
                    )}
                  </span>
                )}
              </span>
            ))}
            {!ctx.readOnly && config.routes.length < 20 && (
              <button
                type="button"
                className="zrv-wf2-pathbar__add"
                onClick={() => {
                  updateRoutes([...config.routes, newRoute(config)], 'ADVANCED')
                  setRouteIndex(config.routes.length)
                }}
              >
                <OrvexaIcon name="plus" className="size-4" /> Add path
              </button>
            )}
          </div>
          <div className="zrv-wf2-approval-cond">
            <div className="zrv-wf2-approval-cond__head">
              <span>
                <OrvexaIcon name="filter" className="size-4" /> When does “{route.name}” apply?
              </span>
              <span className={`zrv-wf2-pill${route.condition ? '' : ' is-done'}`}>
                {route.condition ? 'Condition' : 'Default path'}
              </span>
            </div>
            {route.condition ? (
              <>
                <p className="zrv-wf2-condition__plain">
                  Use this path when {describeCondition(route.condition, config.fields)}.
                </p>
                <ConditionBuilder
                  group={route.condition}
                  path={`routes[${index}].condition`}
                  fields={config.fields}
                  readOnly={ctx.readOnly}
                  onChange={setCondition}
                />
                {!ctx.readOnly && (
                  <button
                    type="button"
                    className="zrv-admin-link zrv-wf2-align-start"
                    onClick={() => setCondition(null)}
                  >
                    No condition — use this as the default path
                  </button>
                )}
              </>
            ) : (
              <div className="zrv-wf2-route-suggest">
                <p>
                  <OrvexaIcon name="sparkles" className="size-4" /> Quick conditions{' '}
                  <small>leave empty to use this path for every other request</small>
                </p>
                <div>
                  {fieldSuggestions.map((field) => (
                    <button
                      key={field.key}
                      type="button"
                      disabled={ctx.readOnly}
                      onClick={() => addCondition(field)}
                    >
                      {field.label}{' '}
                      <small>{field.type === 'NUMBER' ? '> more than' : '= is'}</small>{' '}
                      <OrvexaIcon name="plus" className="size-4" />
                    </button>
                  ))}
                  {!ctx.readOnly && (
                    <button type="button" onClick={() => setCondition(newRoute(config).condition)}>
                      Build a condition <OrvexaIcon name="chevron-right" className="size-4" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </>
      )}
      <ApprovalGraph design={design} onChange={onChange} ctx={ctx} />
    </div>
  )
}

/** The approval order as one compact line: Submit → 1 … n → Approved. Click a level to jump to it. */
function LevelFlow({ levels, onPick }) {
  return (
    <div className="zrv-wf2-flowstrip" role="group" aria-label="Approval order">
      <span className="zrv-wf2-flowstrip__edge">Submit</span>
      {levels.map((level, index) => (
        <span key={level.id} className="zrv-wf2-flowstrip__part">
          <span className="zrv-wf2-flowstrip__arrow" aria-hidden="true">
            →
          </span>
          <button type="button" onClick={() => onPick(index)} title={`Edit ${level.name}`}>
            <b>{index + 1}</b> {level.name}
          </button>
        </span>
      ))}
      <span className="zrv-wf2-flowstrip__part">
        <span className="zrv-wf2-flowstrip__arrow" aria-hidden="true">
          →
        </span>
        <span className="zrv-wf2-flowstrip__edge is-last">Approved</span>
      </span>
    </div>
  )
}

function RoutePicker({ config, routeIndex, onSelect }) {
  if (config.routes.length < 2) return null
  return (
    <div className="zrv-wf2-tabs" role="group" aria-label="Routes">
      {config.routes.map((route, index) => (
        <button
          key={route.id}
          type="button"
          aria-pressed={routeIndex === index}
          className="zrv-wf2-tab"
          onClick={() => onSelect(index)}
        >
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
    onChange({
      ...design,
      config: { ...config, routes: config.routes.map((r) => (r === route ? { ...r, levels } : r)) },
    })
  const setLevel = (index, changes) =>
    setLevels(route.levels.map((l, i) => (i === index ? { ...l, ...changes } : l)))
  return { route, setLevels, setLevel }
}

function EmailRows({ events, config, setEmail, overrides, toggleOverride, ctx, findings }) {
  return events.map((event) => {
    const value = config.emails?.[event] ?? ''
    const isOverride = overrides.includes(event)
    const options = ctx.templates.filter(
      (template) => template.eventCode === event || template.templateCode === value,
    )
    const picked = options.find((template) => template.templateCode === value)
    const state = !value ? 'none' : picked && !picked.publishedVersionNo ? 'draft' : 'on'
    const problems = issuesAt(findings, `emails.${event}`)
    return (
      <li
        key={event}
        className="zrv-wf2-emailrow"
        data-state={state}
        data-issue={issueTone(problems)}
        data-wf2-path={`emails.${event}`}
      >
        <span className="zrv-wf2-emailrow__icon" aria-hidden="true">
          <OrvexaIcon name={state === 'none' ? 'mail-x' : 'mail-check'} />
        </span>
        <div className="zrv-wf2-emailrow__text">
          <label htmlFor={`wf2-email-${event}`}>{TEMPLATE_EVENT_LABELS[event]}</label>
          <small>{TEMPLATE_EVENT_HINTS[event]}</small>
          <IssueList items={problems} />
        </div>
        <SearchSelect
          id={`wf2-email-${event}`}
          ariaLabel={`Email template for ${TEMPLATE_EVENT_LABELS[event]}`}
          placeholder="Global email (default)"
          value={value}
          disabled={ctx.readOnly || !isOverride}
          options={[
            { value: '', label: 'Global email (default)' },
            ...options.map((template) => ({
              value: template.templateCode,
              label: `${template.templateName}${template.publishedVersionNo ? '' : ' (not published yet)'}`,
            })),
            ...(value && !options.length ? [{ value, label: value }] : []),
          ]}
          onChange={(next) => setEmail(event, next)}
        />
        <span className="zrv-wf2-emailrow__state">
          <label className="zrv-wf2-emailrow__override">
            <input
              type="checkbox"
              checked={isOverride}
              disabled={ctx.readOnly}
              onChange={() => toggleOverride(event)}
            />
            <span>Custom override</span>
          </label>
          <small>
            {isOverride
              ? state === 'on'
                ? 'Form-specific'
                : state === 'draft'
                  ? 'Draft only'
                  : 'Suppressed for form'
              : 'Uses Global format'}
          </small>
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
  const routeIssues = issuesAt(all, `routes[${r}]`, 'routes')
  return (
    <div className="zrv-wf2-step">
      <p className="sr-only" role="status" aria-live="polite">
        {drag.announcement}
      </p>
      {!ctx.hideRoutePicker && (
        <RoutePicker config={config} routeIndex={routeIndex} onSelect={setRouteIndex} />
      )}
      <LevelFlow
        levels={route.levels}
        onPick={(index) =>
          document
            .getElementById(`wf2-level-${route.levels[index]?.id}`)
            ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
        }
      />
      <IssueList items={routeIssues} />
      {route.levels.map((level, index) => {
        const levelPath = `routes[${r}].levels[${index}]`
        const extraIssues = [
          ...issuesAt(all, `${levelPath}.rejectionPolicy`),
          ...issuesAt(all, `${levelPath}.skipIfSameAsPrevious`),
          ...issuesAt(all, `${levelPath}.fyi`),
        ]
        return (
          <section
            key={level.id}
            id={`wf2-level-${level.id}`}
            className="zrv-wf2-card"
            aria-label={level.name}
            data-wf2-sortable-index={index}
            data-issue={issueTone(issuesAt(all, levelPath, 'levels'))}
            data-wf2-path={levelPath}
            data-drag-over={drag.over === index || undefined}
          >
            <div className="zrv-wf2-card__head">
              <span className="zrv-wf2-route-no">{index + 1}</span>
              <input
                className="ux-input"
                aria-label="Level name"
                maxLength={120}
                value={level.name}
                disabled={ctx.readOnly}
                onChange={(e) => setLevel(index, { name: e.target.value })}
              />
              {!ctx.readOnly && (
                <span className="zrv-wf2-row-actions">
                  <button
                    type="button"
                    className="zrv-wf2-drag-handle"
                    aria-label={`Drag ${level.name} to reorder approval levels`}
                    title="Drag to reorder; arrow buttons also work"
                    {...drag.handle(index)}
                  >
                    <OrvexaIcon name="grip-vertical" className="size-4" />
                  </button>
                  <button
                    type="button"
                    className="zrv-admin-link"
                    disabled={index === 0}
                    aria-label={`Move ${level.name} up`}
                    onClick={() => drag.moveTo(index, index - 1, level.name)}
                  >
                    <OrvexaIcon name="arrow-up" className="size-4" />
                  </button>
                  <button
                    type="button"
                    className="zrv-admin-link"
                    disabled={index === route.levels.length - 1}
                    aria-label={`Move ${level.name} down`}
                    onClick={() => drag.moveTo(index, index + 1, level.name)}
                  >
                    <OrvexaIcon name="arrow-down" className="size-4" />
                  </button>
                  <button
                    type="button"
                    className="zrv-wf2-remove"
                    onClick={() => setLevels(route.levels.filter((_, i) => i !== index))}
                  >
                    Remove<span className="sr-only"> level {level.name}</span>
                  </button>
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
                  <select
                    id={`wf2-mode-${level.id}`}
                    className="ux-select"
                    value={level.mode}
                    disabled={ctx.readOnly}
                    onChange={(e) =>
                      setLevel(index, {
                        mode: e.target.value,
                        quorum: e.target.value === 'QUORUM' ? (level.quorum ?? 2) : null,
                      })
                    }
                  >
                    {Object.entries(MODE_LABELS).map(([mode, label]) => (
                      <option key={mode} value={mode}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                {level.mode === 'QUORUM' && (
                  <div className="field zrv-admin-field">
                    <label htmlFor={`wf2-quorum-${level.id}`}>Approvals needed</label>
                    <input
                      id={`wf2-quorum-${level.id}`}
                      className="ux-input"
                      type="number"
                      min={2}
                      max={50}
                      value={level.quorum ?? 2}
                      disabled={ctx.readOnly}
                      onChange={(e) =>
                        setLevel(index, {
                          quorum: Math.max(
                            1,
                            Math.min(50, Number.parseInt(e.target.value, 10) || 2),
                          ),
                        })
                      }
                    />
                  </div>
                )}
              </div>
            )}
            <details
              className="zrv-wf2-more"
              open={extraIssues.length > 0 || undefined}
              data-issue={issueTone(extraIssues)}
            >
              <summary>More options (FYI, skip repeated approvers)</summary>
              {level.mode !== 'ANY' && (
                <div className="field zrv-admin-field">
                  <label htmlFor={`wf2-reject-${level.id}`}>
                    When should rejections stop approval?
                  </label>
                  <select
                    id={`wf2-reject-${level.id}`}
                    className="ux-select"
                    value={level.rejectionPolicy}
                    disabled={ctx.readOnly}
                    onChange={(e) => setLevel(index, { rejectionPolicy: e.target.value })}
                  >
                    {Object.entries(REJECTION_LABELS).map(([policy, label]) => (
                      <option key={policy} value={policy}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <label className="zrv-wf2-check zrv-wf2-align-start">
                <input
                  type="checkbox"
                  checked={level.skipIfSameAsPrevious}
                  disabled={ctx.readOnly}
                  onChange={(e) => setLevel(index, { skipIfSameAsPrevious: e.target.checked })}
                />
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
        <button
          type="button"
          className="btn-secondary zrv-wf2-align-start"
          onClick={() =>
            setLevels([...route.levels, newLevel(route.levels, `Level ${route.levels.length + 1}`)])
          }
        >
          <OrvexaIcon name="plus" className="size-4" /> Add next approval level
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
  const toggle = (list, item) =>
    list.includes(item) ? list.filter((x) => x !== item) : [...list, item]
  return (
    <div className="zrv-wf2-step">
      <RoutePicker config={config} routeIndex={routeIndex} onSelect={setRouteIndex} />
      <LevelFlow
        levels={route.levels}
        onPick={(index) =>
          document
            .getElementById(`wf2-level-${route.levels[index]?.id}`)
            ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
        }
      />
      <Callout icon="info">
        <p>Every action always offers a comment box; tick where a comment is required.</p>
      </Callout>
      {route.levels.map((level, index) => {
        const levelPath = `routes[${r}].levels[${index}]`
        const slaPath = `${levelPath}.sla`
        const slaIssues = issuesAt(all, slaPath, 'actions')
        const configured = Boolean(
          level.sla.dueHours ||
          level.sla.reminderEveryHours ||
          level.sla.escalateAfterHours ||
          level.sla.escalateTo,
        )
        return (
          <section
            key={level.id}
            id={`wf2-level-${level.id}`}
            className="zrv-wf2-card"
            aria-label={`${level.name} actions`}
            data-issue={issueTone(issuesAt(all, levelPath, 'actions'))}
            data-wf2-path={levelPath}
          >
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
                        <input
                          type="checkbox"
                          aria-label={`${label} allowed`}
                          checked={level.actions.includes(action)}
                          disabled={ctx.readOnly || action === 'APPROVE'}
                          onChange={() =>
                            setLevel(index, { actions: toggle(level.actions, action) })
                          }
                        />
                      </td>
                      <td>
                        {action === 'RFI' ? (
                          <small className="zrv-admin-sub">Always (question and answer)</small>
                        ) : (
                          <input
                            type="checkbox"
                            aria-label={`${label} comment required`}
                            checked={level.commentRequired.includes(action)}
                            disabled={ctx.readOnly}
                            onChange={() =>
                              setLevel(index, {
                                commentRequired: toggle(level.commentRequired, action),
                              })
                            }
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <details
              className="zrv-wf2-more"
              open={slaIssues.length > 0 || undefined}
              data-issue={issueTone(slaIssues)}
              data-wf2-path={slaPath}
            >
              <summary>Timing and escalation (optional){configured ? ' · configured' : ''}</summary>
              <div className="zrv-wf2-form-grid">
                {[
                  ['dueHours', 'Due within (hours)'],
                  ['reminderEveryHours', 'Remind every (hours)'],
                  ['escalateAfterHours', 'Escalate after (hours)'],
                ].map(([key, label]) => (
                  <div key={key} className="field zrv-admin-field">
                    <label htmlFor={`wf2-${key}-${level.id}`}>{label}</label>
                    <input
                      id={`wf2-${key}-${level.id}`}
                      className="ux-input"
                      type="number"
                      min={1}
                      max={2160}
                      placeholder="Not set"
                      value={level.sla[key] ?? ''}
                      disabled={ctx.readOnly}
                      onChange={(e) =>
                        setLevel(index, { sla: { ...level.sla, [key]: hours(e.target.value) } })
                      }
                    />
                  </div>
                ))}
              </div>
              {level.sla.escalateAfterHours && (
                <ApproverEditor
                  label="Escalate to"
                  path={`${slaPath}.escalateTo`}
                  rules={level.sla.escalateTo ? [level.sla.escalateTo] : []}
                  onChange={(rules) =>
                    setLevel(index, { sla: { ...level.sla, escalateTo: rules[0] ?? null } })
                  }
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
  const overrides = Array.isArray(config.emailOverrides) ? config.emailOverrides : []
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
  const toggleOverride = (event) => {
    const nextOverrides = overrides.includes(event)
      ? overrides.filter((item) => item !== event)
      : [...overrides, event]
    onChange({ ...design, config: { ...config, emailOverrides: nextOverrides } })
  }
  return (
    <div className="zrv-wf2-step">
      <Callout icon="globe">
        <p>
          All forms use the <b>Global Zamil Corporate Email</b> format automatically. Keep{' '}
          <b>Custom override</b> unchecked so this workflow stays identical to all other forms, or
          enable it on an event only if this form needs a different email.
        </p>
      </Callout>
      <div className="zrv-wf2-emailbar">
        <span>
          <b>{chosen}</b> of {TEMPLATE_EVENTS.length} moments configured · <b>{overrides.length}</b>{' '}
          custom override{overrides.length === 1 ? '' : 's'}
        </span>
        <div className="zrv-wf2-emailbar__actions">
          {!ctx.readOnly && overrides.length > 0 && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onChange({ ...design, config: { ...config, emailOverrides: [] } })}
            >
              Reset all to Global
            </button>
          )}
          <Link
            className="zrv-admin-link"
            to={
              ctx.connectedFormId
                ? `${PATHS.templates}?forForm=${encodeURIComponent(ctx.connectedFormId)}`
                : PATHS.templates
            }
          >
            <OrvexaIcon name="globe" className="size-4" /> Manage Global Email Templates
          </Link>
        </div>
      </div>
      <ul className="zrv-wf2-emails">
        <EmailRows
          events={mainEvents}
          config={config}
          setEmail={setEmail}
          overrides={overrides}
          toggleOverride={toggleOverride}
          ctx={ctx}
          findings={all}
        />
      </ul>
      {otherEvents.length > 0 && (
        <details
          className="zrv-wf2-more"
          open={otherIssues.length > 0 || undefined}
          data-issue={issueTone(otherIssues)}
        >
          <summary>Other email moments (optional) · {otherChosen} configured</summary>
          <ul className="zrv-wf2-emails">
            <EmailRows
              events={otherEvents}
              config={config}
              setEmail={setEmail}
              overrides={overrides}
              toggleOverride={toggleOverride}
              ctx={ctx}
              findings={all}
            />
          </ul>
        </details>
      )}
    </div>
  )
}
