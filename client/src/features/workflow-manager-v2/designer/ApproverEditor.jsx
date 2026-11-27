import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Badge } from '@/features/security-administration/components/AdminUi.jsx'
import { describeApprover, newApprover } from '../wf2DesignModel.js'
import { wf2Service } from '../wf2Service.js'
import { issueTone, issuesAt, useAllIssues } from './designIssues.js'
import { IssueList } from './Issues.jsx'

const EMPLOYEE_FIELD_TYPES = ['STRING', 'NUMBER']

// Find a current employee by name or number; shows whether they can act in the application.
function EmployeeSearch({ onPick, disabled }) {
  const [text, setText] = useState('')
  const [state, setState] = useState({ status: 'idle', items: [], error: null })
  const search = async () => {
    const term = text.trim()
    if (term.length < 2) return
    setState({ status: 'loading', items: [], error: null })
    try {
      setState({ status: 'ready', items: await wf2Service.searchEmployees(term), error: null })
    } catch (error) {
      setState({ status: 'error', items: [], error })
    }
  }
  return (
    <div className="zrv-wf2-picker">
      <div className="zrv-wf2-picker__search">
        <input
          className="ux-input"
          aria-label="Employee name or number"
          placeholder="Name or employee number"
          maxLength={100}
          value={text}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              search()
            }
          }}
        />
        <button type="button" className="btn-secondary" disabled={disabled || text.trim().length < 2} onClick={search}>
          <OrvexaIcon name="search" className="size-4" /> Find
        </button>
      </div>
      {state.status === 'loading' && <p className="zrv-admin-hint">Searching…</p>}
      {state.status === 'error' && <p className="zrv-auth-field-error" role="alert">The search failed.</p>}
      {state.status === 'ready' &&
        (state.items.length ? (
          <ul className="zrv-wf2-picker__results" aria-label="Employees">
            {state.items.map((person) => (
              <li key={person.employeeNumber}>
                <button type="button" onClick={() => onPick(person)}>
                  <span>
                    {person.fullName} <span className="zrv-wf2-code">{person.employeeNumber}</span>{' '}
                    {!person.hasAccount && <Badge tone="warn">No app account</Badge>}
                  </span>
                  <small>{[person.jobTitle, person.department].filter(Boolean).join(' · ')}</small>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="zrv-admin-hint" role="status">No current employee matches.</p>
        ))}
    </div>
  )
}

const employeeFieldOptions = (fields) => fields.filter((f) => EMPLOYEE_FIELD_TYPES.includes(f.type))

function RuleInputs({ rule, onChange, fields, roles, readOnly, idPrefix }) {
  switch (rule.type) {
    case 'EMPLOYEE':
      return rule.employeeNumber ? (
        <span className="zrv-wf2-rule__value">
          {rule.displayName || rule.employeeNumber} <span className="zrv-wf2-code">{rule.employeeNumber}</span>
          {!readOnly && (
            <button type="button" className="zrv-admin-link" onClick={() => onChange({ ...rule, employeeNumber: '', displayName: '' })}>
              Change
            </button>
          )}
        </span>
      ) : (
        <EmployeeSearch disabled={readOnly} onPick={(p) => onChange({ ...rule, employeeNumber: p.employeeNumber, displayName: p.fullName ?? '' })} />
      )
    case 'ROLE':
      return (
        <select className="ux-select" aria-label="Role" id={`${idPrefix}-role`} value={rule.roleCode} disabled={readOnly} onChange={(e) => onChange({ ...rule, roleCode: e.target.value })}>
          <option value="">Choose a role</option>
          {roles.map((r) => (
            <option key={r.roleCode} value={r.roleCode}>
              {r.roleName} ({r.memberCount} {r.memberCount === 1 ? 'member' : 'members'})
            </option>
          ))}
        </select>
      )
    case 'SUPERVISOR':
      return (
        <span className="zrv-wf2-rule__inline">
          <select className="ux-select" aria-label="Supervisor level" value={rule.depth} disabled={readOnly} onChange={(e) => onChange({ ...rule, depth: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5].map((depth) => (
              <option key={depth} value={depth}>{describeApprover({ type: 'SUPERVISOR', depth, field: '' }).replace(/ of $/, '')}</option>
            ))}
          </select>
          <span>of</span>
          <select className="ux-select" aria-label="Employee field" value={rule.field} disabled={readOnly} onChange={(e) => onChange({ ...rule, field: e.target.value })}>
            {employeeFieldOptions(fields).map((f) => (
              <option key={f.key} value={f.key}>{f.label}</option>
            ))}
          </select>
        </span>
      )
    case 'EMPLOYEE_FROM_FIELD':
      return (
        <select className="ux-select" aria-label="Employee field" value={rule.field} disabled={readOnly} onChange={(e) => onChange({ ...rule, field: e.target.value })}>
          {employeeFieldOptions(fields).map((f) => (
            <option key={f.key} value={f.key}>{f.label}</option>
          ))}
        </select>
      )
    case 'LOOKUP_LIST':
      return (
        <input
          className="ux-input"
          aria-label="Lookup type"
          placeholder="e.g. XXZP_HR"
          maxLength={255}
          value={rule.lookupType}
          disabled={readOnly}
          onChange={(e) => onChange({ ...rule, lookupType: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '') })}
        />
      )
    default:
      return null
  }
}

// A list of approver rules (approvers, FYI recipients) with type-specific inputs.
export default function ApproverEditor({ label, path, rules, onChange, fields, roles, resolvers, readOnly, max = 20, emptyText }) {
  const [type, setType] = useState('SUPERVISOR')
  const findings = useAllIssues()
  const listIssues = path ? issuesAt(findings, path) : []
  const update = (index, rule) => onChange(rules.map((r, i) => (i === index ? rule : r)))
  return (
    <fieldset className="zrv-wf2-rules" data-wf2-path={path} data-issue={issueTone(listIssues)}>
      <legend>{label}</legend>
      {!rules.length && <p className="zrv-admin-hint">{emptyText}</p>}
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
              <RuleInputs rule={rule} onChange={(next) => update(index, next)} fields={fields} roles={roles} readOnly={readOnly} idPrefix={`${label}-${index}`} />
              <IssueList items={problems} />
              {!readOnly && (
                <button type="button" className="zrv-wf2-remove" onClick={() => onChange(rules.filter((_, i) => i !== index))}>
                  Remove<span className="sr-only"> {describeApprover(rule, fields, roles)}</span>
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {!readOnly && rules.length < max && (
        <div className="zrv-wf2-rule__add">
          <select className="ux-select" aria-label={`Type of ${label.toLowerCase()} to add`} value={type} onChange={(e) => setType(e.target.value)}>
            {resolvers.map((r) => (
              <option key={r.type} value={r.type}>{r.label}</option>
            ))}
          </select>
          <button type="button" className="btn-secondary" onClick={() => onChange([...rules, newApprover(type, fields)])}>
            <OrvexaIcon name="plus" className="size-4" /> Add
          </button>
          <small className="zrv-admin-hint">{resolvers.find((r) => r.type === type)?.description}</small>
        </div>
      )}
    </fieldset>
  )
}
