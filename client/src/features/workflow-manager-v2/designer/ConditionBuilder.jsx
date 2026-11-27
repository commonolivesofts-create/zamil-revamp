import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { MULTI_VALUE, NO_VALUE, OPERATORS_BY_TYPE, OPERATOR_LABELS, parseValues } from '../wf2DesignModel.js'
import { issueTone, issuesAt, useAllIssues } from './designIssues.js'
import { IssueList } from './Issues.jsx'

const MAX_DEPTH = 3

// Typed rules (field, operator, value) in AND/OR groups, nested at most three levels. No
// scripting: fields come from the workflow's own fields and operators fit each field's type.
export default function ConditionBuilder({ group, onChange, fields, readOnly, path, depth = 1 }) {
  const findings = useAllIssues()
  const fieldOf = (key) => fields.find((f) => f.key === key)
  const update = (index, rule) => onChange({ ...group, rules: group.rules.map((r, i) => (i === index ? rule : r)) })
  const remove = (index) => onChange({ ...group, rules: group.rules.filter((_, i) => i !== index) })
  const firstField = fields[0]

  return (
    <div className={`zrv-wf2-condition zrv-wf2-condition--d${depth}`}>
      <div className="zrv-wf2-condition__head">
        <label>
          <span className="sr-only">Combine rules with</span>
          <select className="ux-select" value={group.op} disabled={readOnly} onChange={(e) => onChange({ ...group, op: e.target.value })}>
            <option value="AND">All of these are true</option>
            <option value="OR">Any of these is true</option>
          </select>
        </label>
      </div>
      <ul>
        {group.rules.map((rule, index) => {
          const rulePath = `${path}.rules[${index}]`
          const problems = issuesAt(findings, rulePath)
          if (rule.rules) {
            return (
              <li key={index} className="zrv-wf2-condition__nested" data-wf2-path={rulePath} data-issue={issueTone(problems)}>
                <ConditionBuilder group={rule} path={rulePath} onChange={(next) => update(index, next)} fields={fields} readOnly={readOnly} depth={depth + 1} />
                {!readOnly && (
                  <button type="button" className="zrv-wf2-remove" onClick={() => remove(index)}>Remove group</button>
                )}
              </li>
            )
          }
          const field = fieldOf(rule.field)
          const operators = OPERATORS_BY_TYPE[field?.type ?? 'STRING']
          const inputType = field?.type === 'NUMBER' ? 'number' : field?.type === 'DATE' ? 'date' : 'text'
          return (
            <li key={index} className="zrv-wf2-condition__rule" data-wf2-path={rulePath} data-issue={issueTone(problems)}>
              <select
                data-wf2-path={`${rulePath}.field`}
                className="ux-select"
                aria-label="Field"
                value={rule.field}
                disabled={readOnly}
                onChange={(e) => {
                  const next = fieldOf(e.target.value)
                  const op = OPERATORS_BY_TYPE[next.type].includes(rule.operator) ? rule.operator : 'EQUALS'
                  update(index, { field: next.key, operator: op, value: '' })
                }}
              >
                {!field && <option value={rule.field}>{rule.field} (unknown)</option>}
                {fields.map((f) => (
                  <option key={f.key} value={f.key}>{f.label}</option>
                ))}
              </select>
              <select
                data-wf2-path={`${rulePath}.operator`}
                className="ux-select"
                aria-label="Comparison"
                value={rule.operator}
                disabled={readOnly}
                onChange={(e) => {
                  const operator = e.target.value
                  if (NO_VALUE.includes(operator)) update(index, { field: rule.field, operator })
                  else if (MULTI_VALUE.includes(operator)) update(index, { field: rule.field, operator, values: rule.values ?? (rule.value ? [rule.value] : []) })
                  else update(index, { field: rule.field, operator, value: rule.value ?? rule.values?.[0] ?? '' })
                }}
              >
                {operators.map((op) => (
                  <option key={op} value={op}>{OPERATOR_LABELS[op]}</option>
                ))}
              </select>
              {MULTI_VALUE.includes(rule.operator) && (
                <ValuesInput
                  path={`${rulePath}.values`}
                  values={rule.values}
                  numeric={field?.type === 'NUMBER'}
                  disabled={readOnly}
                  onChange={(values) => update(index, { ...rule, values })}
                />
              )}
              {!MULTI_VALUE.includes(rule.operator) && !NO_VALUE.includes(rule.operator) && (
                <input
                  data-wf2-path={`${rulePath}.value`}
                  className="ux-input"
                  aria-label="Value"
                  type={inputType}
                  value={rule.value ?? ''}
                  disabled={readOnly}
                  onChange={(e) => update(index, { ...rule, value: field?.type === 'NUMBER' && e.target.value !== '' ? Number(e.target.value) : e.target.value })}
                />
              )}
              {!readOnly && group.rules.length > 1 && (
                <button type="button" className="zrv-wf2-remove" aria-label="Remove rule" onClick={() => remove(index)}>
                  <OrvexaIcon name="x" className="size-4" />
                </button>
              )}
              <IssueList items={problems} />
            </li>
          )
        })}
      </ul>
      {!readOnly && firstField && (
        <div className="zrv-wf2-row-actions">
          <button type="button" className="zrv-admin-link" onClick={() => onChange({ ...group, rules: [...group.rules, { field: firstField.key, operator: 'EQUALS', value: '' }] })}>
            Add rule
          </button>
          {depth < MAX_DEPTH && (
            <button type="button" className="zrv-admin-link" onClick={() => onChange({ ...group, rules: [...group.rules, { op: group.op === 'AND' ? 'OR' : 'AND', rules: [{ field: firstField.key, operator: 'EQUALS', value: '' }] }] })}>
              Add group
            </button>
          )}
        </div>
      )}
    </div>
  )
}

// The typed text is kept as typed (commas, spaces inside values such as "IPP BU"); the parsed list
// is sent up on every change. When the stored values change from elsewhere (a rule above was
// removed, the operator changed), the text is re-synced.
function ValuesInput({ values, numeric, disabled, onChange, path }) {
  const [text, setText] = useState(() => (values ?? []).join(', '))
  const [seen, setSeen] = useState(values)
  if (values !== seen) {
    setSeen(values)
    if (JSON.stringify(parseValues(text, numeric)) !== JSON.stringify(values ?? [])) setText((values ?? []).join(', '))
  }
  return (
    <input
      data-wf2-path={path}
      className="ux-input"
      aria-label="Values, separated by commas"
      placeholder="Value 1, Value 2"
      value={text}
      disabled={disabled}
      onChange={(e) => {
        setText(e.target.value)
        onChange(parseValues(e.target.value, numeric))
      }}
    />
  )
}
