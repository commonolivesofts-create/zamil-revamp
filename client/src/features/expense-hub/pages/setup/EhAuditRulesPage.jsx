import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import EhPage from '../../components/EhPage.jsx'
import { useExpenseHub } from '../../ExpenseHubContext.js'
import { PERMISSIONS } from '../../ehRules.js'
import { setupService } from '../../services/setupService.js'
import { AUDIT_RULES, readParam, sortAuditRules } from './auditRuleModel.js'
import { Switch, ViewOnly } from './SetupBits.jsx'
import { amountOut } from './setupModel.js'
import { useSetupSave } from './useSetupSave.js'

export default function EhAuditRulesPage() {
  return (
    <EhPage
      title="Audit rules"
      subtitle="Which approved reports the Accountant checks in full. One matching rule is enough."
      skeleton="list"
    >
      <AuditRules />
    </EhPage>
  )
}

function AuditRules() {
  const canManage = useExpenseHub().can(PERMISSIONS.SETUP_MANAGE)
  const rules = useResource('expense-hub:audit-rules', setupService.auditRules, {
    preserveDataOnError: true,
  })
  return (
    <ResourceState resource={rules} label="the audit rules" loadingVariant="list">
      {(items) => (
        <div className="th-ds-work">
          <ViewOnly canManage={canManage} />
          {!items.some((rule) => rule.active) && (
            <p className="eh-quiet" role="status">
              All rules are off: no report is sent to audit after approval.
            </p>
          )}
          <ul className="zrv-hr-card eh-su-rules">
            {sortAuditRules(items).map((rule) => (
              <Rule
                key={`${rule.ruleCode}#${rule.version}`}
                rule={rule}
                canManage={canManage}
                onChanged={rules.reload}
              />
            ))}
          </ul>
        </div>
      )}
    </ResourceState>
  )
}

function Rule({ rule, canManage, onChanged }) {
  const about = AUDIT_RULES[rule.ruleCode] ?? { icon: 'list-checks', name: rule.ruleCode, text: '' }
  const stored = amountOut(rule.paramNumber)
  const [param, setParam] = useState(stored)
  const [active, setActive] = useState(rule.active)
  const [mistake, setMistake] = useState('')
  const { pending, problem, save, clear } = useSetupSave(onChanged)
  const id = `eh-audit-${rule.ruleCode}`
  const dirty = active !== rule.active || param.trim() !== stored
  const error = mistake || problem?.fields.paramNumber || problem?.message

  const touch = (apply) => (value) => {
    apply(value)
    setMistake('')
    clear()
  }
  const undo = () => {
    setParam(stored)
    setActive(rule.active)
    setMistake('')
    clear()
  }
  const submit = (event) => {
    event.preventDefault()
    const read = readParam(rule.ruleCode, param)
    setMistake(read.problem ?? '')
    if (!read.problem)
      save(
        () =>
          setupService.updateAuditRule(rule.ruleCode, {
            paramNumber: read.value,
            active,
            version: rule.version,
          }),
        'Audit rule saved.',
        ['paramNumber'],
      )
  }

  return (
    <li>
      <form onSubmit={submit} noValidate>
        <span className="zrv-hr-bubble" aria-hidden="true">
          <OrvexaIcon name={about.icon} size={18} />
        </span>
        <div className="eh-su-rules__what">
          <b id={`${id}-name`}>{about.name}</b>
          <p>{about.text}</p>
          {error && (
            <small id={`${id}-error`} className="th-ds-error" role="alert">
              {error}
            </small>
          )}
        </div>
        {about.unit && (
          <span className="eh-su-value">
            <input
              className="ux-input zrv-hr-input eh-su-num"
              inputMode="decimal"
              aria-label={`${about.name}, in ${about.unit === '%' ? 'percent' : about.unit}`}
              value={param}
              readOnly={!canManage}
              disabled={pending}
              aria-invalid={Boolean(error) || undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              onChange={(event) => touch(setParam)(event.target.value)}
            />
            <span>{about.unit}</span>
          </span>
        )}
        <Switch
          showState
          checked={active}
          disabled={!canManage || pending}
          aria-labelledby={`${id}-name`}
          onChange={touch(setActive)}
        />
        {canManage && (
          <span className={`eh-su-save${dirty ? '' : ' eh-su-is-idle'}`}>
            <button
              type="button"
              className="zrv-ir-btn"
              disabled={!dirty || pending}
              onClick={undo}
            >
              Undo
            </button>
            <button
              type="submit"
              className="zrv-ir-btn zrv-ir-btn--primary"
              disabled={!dirty || pending}
              aria-label={`Save ${about.name}`}
            >
              {pending ? 'Saving…' : 'Save'}
            </button>
          </span>
        )}
      </form>
    </li>
  )
}
