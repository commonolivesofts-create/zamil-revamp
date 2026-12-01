import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import SearchSelect from '../components/SearchSelect.jsx'
import { MULTI_VALUE, NO_VALUE, OPERATORS_BY_TYPE, OPERATOR_LABELS, OPERATOR_SYMBOLS, describeCondition, parseValues } from '../wf2DesignModel.js'
import { issueTone, issuesAt, useAllIssues } from './designIssues.js'
import { IssueList } from './Issues.jsx'

const MAX_DEPTH = 3
const QUICK_LABELS = Object.freeze({
  EQUALS: 'is',
  NOT_EQUALS: 'is not',
  GREATER_THAN: 'more than',
  GREATER_OR_EQUAL: 'at least',
  LESS_THAN: 'less than',
  LESS_OR_EQUAL: 'at most',
})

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
        <span className="zrv-wf2-condition__modes" role="group" aria-label="Combine rules with">
          <button type="button" aria-pressed={group.op === 'AND'} disabled={readOnly} onClick={() => onChange({ ...group, op: 'AND' })}>All</button>
          <button type="button" aria-pressed={group.op === 'OR'} disabled={readOnly} onClick={() => onChange({ ...group, op: 'OR' })}>Any</button>
        </span>
        <span className="zrv-wf2-condition__modetext">{group.op === 'OR' ? 'Any of these is true' : 'All of these are true'}</span>
        <p className="zrv-wf2-condition__plain">Use this path when {describeCondition(group, fields)}.</p>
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
                  <button type="button" className="zrv-wf2-remove zrv-wf2-remove--icon" aria-label="Remove this group of rules" title="Remove group" onClick={() => remove(index)}>
                    <OrvexaIcon name="trash-2" className="size-4" />
                  </button>
                )}
              </li>
            )
          }
          const field = fieldOf(rule.field)
          const operators = OPERATORS_BY_TYPE[field?.type ?? 'STRING']
          const inputType = field?.type === 'NUMBER' ? 'number' : field?.type === 'DATE' ? 'date' : 'text'
          const chooseOperator = (operator) => {
            if (NO_VALUE.includes(operator)) update(index, { field: rule.field, operator })
            else if (MULTI_VALUE.includes(operator)) update(index, { field: rule.field, operator, values: rule.values ?? (rule.value ? [rule.value] : []) })
            else update(index, { field: rule.field, operator, value: rule.value ?? rule.values?.[0] ?? '' })
          }
          const quickOperators = ['EQUALS', 'NOT_EQUALS', 'GREATER_THAN', 'GREATER_OR_EQUAL', 'LESS_THAN', 'LESS_OR_EQUAL'].filter((op) => operators.includes(op))
          return (
            <li key={index} className="zrv-wf2-condition__rule" data-wf2-path={rulePath} data-op={index === 0 ? 'When' : group.op === 'OR' ? 'Or' : 'And'} data-issue={issueTone(problems)}>
              <span className="zrv-wf2-condition__op">{index === 0 ? 'When' : group.op === 'OR' ? 'Or' : 'And'}</span>
              <SearchSelect
                path={`${rulePath}.field`}
                ariaLabel="Field"
                value={rule.field}
                disabled={readOnly}
                options={[...(field ? [] : [{ value: rule.field, label: `${rule.field} (unknown)` }]), ...fields.map((f) => ({ value: f.key, label: f.label }))]}
                onChange={(key) => {
                  const next = fieldOf(key)
                  if (!next) return
                  const op = OPERATORS_BY_TYPE[next.type].includes(rule.operator) ? rule.operator : 'EQUALS'
                  update(index, { field: next.key, operator: op, value: '' })
                }}
              />
              <SearchSelect
                path={`${rulePath}.operator`}
                ariaLabel="Comparison"
                value={rule.operator}
                disabled={readOnly}
                searchable={false}
                options={operators.map((op) => ({ value: op, label: `${OPERATOR_LABELS[op]} · ${OPERATOR_SYMBOLS[op]}` }))}
                onChange={chooseOperator}
              />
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
              {!readOnly && (
                <div className="zrv-wf2-opbar" role="group" aria-label="Quick comparison">
                  {quickOperators.map((op) => (
                    <button key={op} type="button" className={rule.operator === op ? 'is-on' : ''} title={OPERATOR_LABELS[op]} onClick={() => chooseOperator(op)}>
                      <b>{OPERATOR_SYMBOLS[op]}</b> <span>{QUICK_LABELS[op]}</span>
                    </button>
                  ))}
                </div>
              )}
              {!readOnly && group.rules.length > 1 && (
                <button type="button" className="zrv-wf2-remove zrv-wf2-remove--icon" aria-label="Remove this rule" title="Remove rule" onClick={() => remove(index)}>
                  <OrvexaIcon name="trash-2" className="size-4" />
                </button>
              )}
              <IssueList items={problems} />
            </li>
          )
        })}
      </ul>
      {!readOnly && firstField && (
        <div className="zrv-wf2-condition__addrow">
          <button type="button" className="zrv-wf2-condition__add" onClick={() => onChange({ ...group, rules: [...group.rules, { field: firstField.key, operator: 'EQUALS', value: '' }] })}>
            <span className="zrv-wf2-condition__addicon"><OrvexaIcon name="plus" className="size-4" /></span> Add rule
          </button>
          {depth < MAX_DEPTH && (
            <button type="button" className="zrv-wf2-condition__add is-quiet" onClick={() => onChange({ ...group, rules: [...group.rules, { op: group.op === 'AND' ? 'OR' : 'AND', rules: [{ field: firstField.key, operator: 'EQUALS', value: '' }] }] })}>
              <span className="zrv-wf2-condition__addicon"><OrvexaIcon name="git-fork" className="size-4" /></span> Add group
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
