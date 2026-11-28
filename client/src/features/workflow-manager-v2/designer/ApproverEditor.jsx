import { useEffect, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Badge } from '@/features/security-administration/components/AdminUi.jsx'
import SearchSelect from '../components/SearchSelect.jsx'
import { describeApprover, newApprover } from '../wf2DesignModel.js'
import { wf2Service } from '../wf2Service.js'
import { issueTone, issuesAt, useAllIssues } from './designIssues.js'
import { IssueList } from './Issues.jsx'

const EMPLOYEE_FIELD_TYPES = ['STRING', 'NUMBER']

// Find a current employee by name or number; shows whether they can act in the application.
function EmployeeSearch({ onPick, disabled }) {
  const [text, setText] = useState('')
  const [state, setState] = useState({ status: 'idle', items: [], error: null })
  // Search as you type; the latest query wins and a late response never replaces it.
  useEffect(() => {
    const term = text.trim()
    if (term.length < 2) return undefined
    let live = true
    const timer = window.setTimeout(async () => {
      setState({ status: 'loading', items: [], error: null })
      try {
        const items = await wf2Service.searchEmployees(term)
        if (live) setState({ status: 'ready', items, error: null })
      } catch (error) {
        if (live) setState({ status: 'error', items: [], error })
      }
    }, 300)
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [text])
  return (
    <div className="zrv-wf2-picker">
      <div className="zrv-wf2-picker__search">
        <OrvexaIcon name="search" className="size-4" />
        <input
          className="ux-input"
          aria-label="Employee name or number"
          placeholder="Search a person by name or number…"
          maxLength={100}
          value={text}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
        />
        {state.status === 'loading' && <span className="zrv-wf2-picker__spin" aria-label="Searching" />}
      </div>
      {text.trim().length < 2 && <p className="zrv-admin-hint">Type at least two characters to find a person.</p>}
      {state.status === 'error' && <p className="zrv-auth-field-error" role="alert">The search failed. Try again.</p>}
      {state.status === 'ready' &&
        (state.items.length ? (
          <ul className="zrv-wf2-picker__results" aria-label="Employees">
            {state.items.map((person) => (
              <li key={person.employeeNumber}>
                <button type="button" onClick={() => onPick(person)}>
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
        ) : (
          <p className="zrv-admin-hint" role="status">No current employee matches “{text.trim()}”.</p>
        ))}
    </div>
  )
}

const employeeFieldOptions = (fields) => fields.filter((f) => EMPLOYEE_FIELD_TYPES.includes(f.type))

function RuleInputs({ rule, onChange, fields, roles, readOnly, idPrefix, path }) {
  const at = (field) => (path ? `${path}.${field}` : undefined)
  switch (rule.type) {
    case 'EMPLOYEE':
      return rule.employeeNumber ? (
        <span className="zrv-wf2-person">
          <span className="zrv-wf2-person__avatar" aria-hidden="true">{(rule.displayName || rule.employeeNumber).slice(0, 1)}</span>
          <span className="zrv-wf2-person__text">
            <b title={rule.displayName || rule.employeeNumber}>{rule.displayName || 'Named employee'}</b>
            <small>Employee {rule.employeeNumber}</small>
          </span>
          {!readOnly && (
            <button type="button" className="zrv-wf2-person__change" aria-label="Change employee" title="Change employee" onClick={() => onChange({ ...rule, employeeNumber: '', displayName: '' })}>
              <OrvexaIcon name="repeat" className="size-4" /> Change
            </button>
          )}
        </span>
      ) : (
        <EmployeeSearch disabled={readOnly} onPick={(p) => onChange({ ...rule, employeeNumber: p.employeeNumber, displayName: p.fullName ?? '' })} />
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
        <input
          className="ux-input"
          aria-label="Lookup type"
          data-wf2-path={at('lookupType')}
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
export default function ApproverEditor({ label, path, rules, onChange, fields, roles, resolvers, readOnly, max = 20, emptyText, addLabel }) {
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
              <RuleInputs rule={rule} onChange={(next) => update(index, next)} fields={fields} roles={roles} readOnly={readOnly} idPrefix={`${label}-${index}`} path={rulePath} />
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
