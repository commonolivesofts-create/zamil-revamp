import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Badge } from '@/features/security-administration/components/AdminUi.jsx'
import SearchSelect from '../components/SearchSelect.jsx'
import { describeApprover, newApprover } from '../wf2DesignModel.js'
import { describeWf2Failure } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'
import { issueTone, issuesAt, useAllIssues } from './designIssues.js'
import { IssueList } from './Issues.jsx'
import EmptyState from '@/components/feedback/EmptyState.jsx'

const EMPLOYEE_FIELD_TYPES = ['STRING', 'NUMBER']
const EMPLOYEE_IDLE = { status: 'idle', items: [], error: null }

// A clean picker: a compact trigger in the rule row, with the search panel opened at top layer.
function EmployeePicker({ onPick, disabled }) {
  const [open, setOpen] = useState(false)
  const [rect, setRect] = useState(null)
  const [text, setText] = useState('')
  const [state, setState] = useState({ status: 'idle', items: [], error: null })
  const trigger = useRef(null)
  const panel = useRef(null)
  const input = useRef(null)

  const close = () => {
    setOpen(false)
    setText('')
    setState(EMPLOYEE_IDLE)
  }
  const openPanel = () => {
    if (trigger.current) setRect(trigger.current.getBoundingClientRect())
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return undefined
    input.current?.focus()
    const dismiss = (event) => {
      if (!trigger.current?.contains(event.target) && !panel.current?.contains(event.target)) close()
    }
    const onKey = (event) => {
      if (event.key === 'Escape') close()
    }
    // Scrolling inside the panel must not close it; follow the trigger on page scroll instead.
    // Measured at most once per frame (scroll fires far more often), from passive listeners.
    let frame = 0
    const measure = () => {
      frame = 0
      if (!trigger.current) return
      const next = trigger.current.getBoundingClientRect()
      setRect((current) =>
        current && Math.abs(current.top - next.top) < 1 && Math.abs(current.left - next.left) < 1 ? current : next,
      )
    }
    const reposition = (event) => {
      if (event?.target && panel.current?.contains(event.target)) return
      if (!frame) frame = requestAnimationFrame(measure)
    }
    const listen = { capture: true, passive: true }
    document.addEventListener('pointerdown', dismiss)
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', reposition, listen)
    window.addEventListener('resize', reposition, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', reposition, listen)
      window.removeEventListener('resize', reposition, { passive: true })
    }
  }, [open])

  // Search as you type; the latest query wins and a late response never replaces it.
  useEffect(() => {
    if (!open) return undefined
    const term = text.trim()
    if (term.length < 2) return undefined
    let live = true
    // A newer query cancels the request of the one it replaces.
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setState({ status: 'loading', items: [], error: null })
      try {
        const items = await wf2Service.searchEmployees(term, { signal: controller.signal })
        if (live) setState({ status: 'ready', items, error: null })
      } catch {
        if (live) setState({ status: 'error', items: [], error: null })
      }
    }, 300)
    return () => {
      live = false
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [open, text])

  const pick = (person) => {
    onPick(person)
    close()
  }

  return (
    <>
      <button ref={trigger} type="button" className="zrv-wf2-epick__trigger" disabled={disabled} onClick={() => (open ? close() : openPanel())}>
        <OrvexaIcon name="user-plus" className="size-4" /> Choose a person
      </button>
      {open && rect && typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={panel}
            className="zrv-wf2-epick__panel"
            style={{ position: 'fixed', top: rect.bottom + 6, left: Math.min(rect.left, window.innerWidth - 350), width: Math.max(rect.width, 340) }}
          >
            <div className="zrv-wf2-epick__head">
              <OrvexaIcon name="search" className="size-4" />
              <input ref={input} value={text} aria-label="Employee name or number" placeholder="Search by name or employee number…" maxLength={100} onChange={(event) => { setText(event.target.value); if (event.target.value.trim().length < 2) setState(EMPLOYEE_IDLE) }} />
              <button type="button" className="zrv-wf2-epick__close" aria-label="Close employee search" title="Close" onClick={close}>
                <OrvexaIcon name="x" className="size-4" />
              </button>
            </div>
            <div className="zrv-wf2-epick__body">
              {text.trim().length < 2 && <p className="zrv-admin-hint">Type at least two characters to find a person.</p>}
              {state.status === 'loading' && <p className="zrv-wf2-epick__status"><span className="zrv-wf2-picker__spin" /> Searching…</p>}
              {state.status === 'error' && <p className="zrv-auth-field-error" role="alert">The search failed. Try again.</p>}
              {state.status === 'ready' && !state.items.length && <EmptyState kind="filtered" variant="inline" title={`No current employee matches “${text.trim()}”`} />}
              {state.status === 'ready' && state.items.length > 0 && (
                <ul className="zrv-wf2-epick__results" aria-label="Employees">
                  {state.items.map((person) => (
                    <li key={person.employeeNumber}>
                      <button type="button" onClick={() => pick(person)}>
                        <span className="zrv-wf2-picker__avatar" aria-hidden="true">{person.fullName?.slice(0, 1) ?? '?'}</span>
                        <span className="zrv-wf2-picker__text">
                          <b>{person.fullName} <span className="zrv-wf2-code">{person.employeeNumber}</span></b>
                          <small>{[person.jobTitle, person.department].filter(Boolean).join(' · ')}</small>
                        </span>
                        {!person.hasAccount && <Badge tone="warn">No app account</Badge>}
                        <OrvexaIcon name="plus" className="zrv-wf2-picker__pick" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

const employeeFieldOptions = (fields) => fields.filter((f) => EMPLOYEE_FIELD_TYPES.includes(f.type))

function RuleInputs({ rule, onChange, fields, roles, readOnly, idPrefix, path, canSkipLevel }) {
  const [lookupCheck, setLookupCheck] = useState({ pending: false, result: null, error: null })
  const lookupCheckRequest = useRef(0)
  const at = (field) => (path ? `${path}.${field}` : undefined)
  useEffect(() => {
    return () => {
      lookupCheckRequest.current += 1
    }
  }, [rule.type, rule.lookupType, rule.lookupCode])
  const updateLookupRule = (next) => {
    lookupCheckRequest.current += 1
    setLookupCheck({ pending: false, result: null, error: null })
    onChange(next)
  }
  const checkLookup = async () => {
    const request = ++lookupCheckRequest.current
    setLookupCheck({ pending: true, result: null, error: null })
    try {
      const result = await wf2Service.checkApproverList(rule.lookupType, rule.lookupCode ?? '')
      if (request === lookupCheckRequest.current)
        setLookupCheck({ pending: false, result, error: null })
    } catch (error) {
      if (request === lookupCheckRequest.current)
        setLookupCheck({ pending: false, result: null, error: describeWf2Failure(error) })
    }
  }
  switch (rule.type) {
    case 'EMPLOYEE':
      return rule.employeeNumber ? (
        <span className="zrv-wf2-person">
          <span className="zrv-wf2-person__avatar" aria-hidden="true">{(rule.displayName || rule.employeeNumber).slice(0, 1)}</span>
          <span className="zrv-wf2-person__text">
            <span className="zrv-wf2-person__label"><OrvexaIcon name="circle-check" className="size-3" /> Named employee</span>
            <b title={rule.displayName || rule.employeeNumber}>{rule.displayName || rule.employeeNumber}</b>
            <small>#{rule.employeeNumber}</small>
          </span>
          {!readOnly && (
            <button type="button" className="zrv-wf2-person__change" aria-label="Change employee" title="Change employee" onClick={() => onChange({ ...rule, employeeNumber: '', displayName: '' })}>
              <OrvexaIcon name="repeat" className="size-4" />
            </button>
          )}
        </span>
      ) : (
        <EmployeePicker disabled={readOnly} onPick={(p) => onChange({ ...rule, employeeNumber: p.employeeNumber, displayName: p.fullName ?? '' })} />
      )
    case 'ROLE':
      return (
        <SearchSelect
          path={at('roleCode')}
          id={`${idPrefix}-role`}
          ariaLabel="Role"
          placeholder="Choose a role"
          value={rule.roleCode}
          disabled={readOnly}
          options={[
            { value: '', label: 'Choose a role' },
            ...(rule.roleCode && !roles.some((r) => r.roleCode === rule.roleCode) ? [{ value: rule.roleCode, label: rule.roleCode }] : []),
            ...roles.map((r) => ({ value: r.roleCode, label: `${r.roleName} (${r.memberCount} ${r.memberCount === 1 ? 'member' : 'members'})` })),
          ]}
          onChange={(roleCode) => onChange({ ...rule, roleCode })}
        />
      )
    case 'SUPERVISOR':
      return (
        <>
          <span className="zrv-wf2-rule__inline">
            <select className="ux-select" aria-label="Supervisor level" data-wf2-path={at('depth')} value={rule.depth} disabled={readOnly} onChange={(e) => onChange({ ...rule, depth: Number(e.target.value) })}>
              {[1, 2, 3, 4, 5].map((depth) => (
                <option key={depth} value={depth}>{describeApprover({ type: 'SUPERVISOR', depth, field: '' }).replace(/ of $/, '')}</option>
              ))}
            </select>
            <span>of</span>
            <SearchSelect
              path={at('field')}
              ariaLabel="Employee field"
              value={rule.field}
              disabled={readOnly}
              options={employeeFieldOptions(fields).map((f) => ({ value: f.key, label: f.label }))}
              onChange={(field) => onChange({ ...rule, field })}
            />
          </span>
          {canSkipLevel && (
            <label className="zrv-wf2-check">
              <input type="checkbox" checked={Boolean(rule.optional)} disabled={readOnly} onChange={(e) => onChange({ ...rule, optional: e.target.checked })} />
              Skip this level when there is no such manager
            </label>
          )}
        </>
      )
    case 'EMPLOYEE_FROM_FIELD':
      return (
        <SearchSelect
          path={at('field')}
          ariaLabel="Employee field"
          value={rule.field}
          disabled={readOnly}
          options={employeeFieldOptions(fields).map((f) => ({ value: f.key, label: f.label }))}
          onChange={(field) => onChange({ ...rule, field })}
        />
      )
    case 'LOOKUP_LIST':
      return (
        <div className="zrv-wf2-rule__inline zrv-wf2-rule__lookup">
          <input
            className="ux-input"
            aria-label="Lookup type"
            data-wf2-path={at('lookupType')}
            placeholder="Lookup type (required)"
            maxLength={255}
            value={rule.lookupType}
            disabled={readOnly}
            onChange={(e) => updateLookupRule({ ...rule, lookupType: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '') })}
          />
          <input
            className="ux-input"
            aria-label="Lookup code (optional)"
            data-wf2-path={at('lookupCode')}
            placeholder="Lookup code (optional)"
            maxLength={60}
            value={rule.lookupCode ?? ''}
            disabled={readOnly}
            onChange={(e) => updateLookupRule({ ...rule, lookupCode: e.target.value.trim() })}
          />
          <button
            type="button"
            className="btn-secondary zrv-wf2-lookup-check"
            disabled={!rule.lookupType.trim() || lookupCheck.pending}
            onClick={checkLookup}
          >
            <OrvexaIcon name="search" className="size-4" />{' '}
            {lookupCheck.pending ? 'Checking live lookup…' : 'Check live approver'}
          </button>
          <div className="zrv-wf2-lookup-check__result" aria-live="polite" aria-busy={lookupCheck.pending || undefined}>
            {lookupCheck.error && <p className="zrv-auth-field-error" role="alert">{lookupCheck.error.message}</p>}
            {lookupCheck.result && (
              <p className="zrv-wf2-lookup-check__summary">
                Checked live lookup <code>{lookupCheck.result.lookupType}</code>
                {lookupCheck.result.lookupCode
                  ? <> with code <code>{lookupCheck.result.lookupCode}</code>.</>
                  : ' across all active codes.'}
              </p>
            )}
            {lookupCheck.result?.people.length > 0 && (
              <ul aria-label="Resolved approvers">
                {lookupCheck.result.people.map((person) => (
                  <li key={person.employeeNumber}>
                    <span>
                      <b>{person.fullName ?? person.employeeNumber}</b> ({person.employeeNumber})
                      {(person.jobTitle || person.department) && <small>{[person.jobTitle, person.department].filter(Boolean).join(' · ')}</small>}
                    </span>
                    <Badge tone={person.canAct ? 'good' : 'warn'}>
                      {person.canAct ? 'Active V2 account' : 'No active V2 account'}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
            {lookupCheck.result?.issues.length > 0 && <IssueList items={lookupCheck.result.issues} />}
          </div>
          <small className="zrv-admin-hint">Use an exact type and lookup code to match one legacy row. For example, <code>XX_NHT_WF_REC</code> with code <code>2</code>; a blank code includes every active row.</small>
        </div>
      )
    default:
      return null
  }
}

// A list of approver rules (approvers, FYI recipients) with type-specific inputs.
// `canSkipLevel`: these are a level's approvers, so a missing manager may skip the level.
export default function ApproverEditor({ label, path, rules, onChange, fields, roles, resolvers, readOnly, max = 20, emptyText, addLabel, canSkipLevel = false }) {
  const [type, setType] = useState('SUPERVISOR')
  const findings = useAllIssues()
  const listIssues = path ? issuesAt(findings, path) : []
  const update = (index, rule) => onChange(rules.map((r, i) => (i === index ? rule : r)))
  // The add control is part of the editor row, not a separate toolbar underneath it.
  const addControl = !readOnly && rules.length < max && (
    <span className="zrv-wf2-rule__add">
      <SearchSelect
        className="zrv-wf2-rule__typepick"
        ariaLabel={`Type of ${label.toLowerCase()} to add`}
        placeholder="Approver type"
        value={type}
        searchable={false}
        options={resolvers.map((r) => ({ value: r.type, label: r.label }))}
        onChange={setType}
      />
      <button type="button" className="zrv-wf2-rule__addbtn" onClick={() => onChange([...rules, newApprover(type, fields)])}>
        <span className="zrv-wf2-rule__addicon"><OrvexaIcon name="plus" className="size-4" /></span>
        {addLabel ?? `Add ${label.toLowerCase()}`}
      </button>
      <small className="zrv-admin-hint">{resolvers.find((r) => r.type === type)?.description}</small>
    </span>
  )
  return (
    <fieldset className="zrv-wf2-rules" data-wf2-path={path} data-issue={issueTone(listIssues)}>
      <legend>{label}</legend>
      <ul>
        {rules.map((rule, index) => {
          const resolver = resolvers.find((r) => r.type === rule.type)
          const rulePath = path ? (max === 1 ? path : `${path}[${index}]`) : undefined
          const problems = path ? issuesAt(findings, rulePath) : []
          return (
            <li key={index} className="zrv-wf2-rule" data-wf2-path={rulePath} data-issue={issueTone(problems)}>
              <span className="zrv-wf2-rule__type">
                <Badge tone={resolver?.kind === 'DYNAMIC' ? 'good' : 'neutral'}>{resolver?.kind === 'DYNAMIC' ? 'Dynamic' : 'Fixed'}</Badge>{' '}
                {resolver?.label ?? rule.type}
              </span>
              <RuleInputs rule={rule} onChange={(next) => update(index, next)} fields={fields} roles={roles} readOnly={readOnly} idPrefix={`${label}-${index}`} path={rulePath} canSkipLevel={canSkipLevel} />
              <small className="zrv-wf2-rule__plain">{describeApprover(rule, fields, roles)}</small>
              <IssueList items={problems} />
              {!readOnly && (
                <button type="button" className="zrv-wf2-remove zrv-wf2-remove--icon" aria-label={`Remove ${describeApprover(rule, fields, roles)}`} title="Remove this approver" onClick={() => onChange(rules.filter((_, i) => i !== index))}>
                  <OrvexaIcon name="trash-2" className="size-4" />
                </button>
              )}
              {index === rules.length - 1 && addControl}
            </li>
          )
        })}
      </ul>
      {!rules.length && (
        <div className="zrv-wf2-rule__addrow">
          <p className="zrv-admin-hint">{emptyText}</p>
          {addControl}
        </div>
      )}
    </fieldset>
  )
}
