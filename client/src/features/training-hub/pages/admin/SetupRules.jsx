// Setup → Eligibility rules: Block stops a request, Warn lets it through with a warning for the
// approver, Off ignores the rule. Each row saves on its own (PUT /setup/rules/:code).
import { useCallback, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Feedback, ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import { trainingHubService } from '../../trainingHubService.js'
import { StatusPill, ThCard } from '../delivery/deliveryKit.jsx'
import { ThTable } from './thAdminKit.jsx'
import { useClientPage } from './useClientPage.js'

const MODES = Object.freeze([
  { value: 'BLOCK', label: 'Block', tone: 'bad', note: 'stops the request' },
  { value: 'WARN', label: 'Warn', tone: 'warn', note: 'shows the approver a warning' },
  { value: 'OFF', label: 'Off', tone: 'muted', note: 'the rule is ignored' },
])

const formOf = (rule) => ({
  mode: rule.enabled ? rule.severity : 'OFF',
  paramText:
    rule.paramValue === null || rule.paramValue === undefined ? '' : String(rule.paramValue),
  message: rule.message ?? '',
})

/** @param {{ canManage: boolean }} props */
export default function SetupRules({ canManage }) {
  const load = useCallback((signal) => trainingHubService.rules(signal), [])
  const rules = useResource('training-hub:setup:rules', load, { preserveDataOnError: true })
  return (
    <ThCard
      title="Eligibility rules"
      count={rules.data ? `${rules.data.length} rules` : undefined}
      hint="Checked whenever someone requests a training session."
      icon="shield-check"
    >
      <ul className="th-ds-legend" aria-label="Rule modes">
        {MODES.map((mode) => (
          <li key={mode.value}>
            <StatusPill tone={mode.tone}>{mode.label}</StatusPill> {mode.note}
          </li>
        ))}
      </ul>
      <ResourceState
        resource={rules}
        label="eligibility rules"
        loadingVariant="table"
        empty="No eligibility rules are defined."
      >
        {(data) => (
          <RulesTable
            rules={[...data].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))}
            canManage={canManage}
            onSaved={rules.reload}
          />
        )}
      </ResourceState>
    </ThCard>
  )
}

function RulesTable({ rules, canManage, onSaved }) {
  const paged = useClientPage(rules, 20)
  return (
    <ThTable
      caption="Eligibility rules"
      head={['Rule', 'Mode', 'Parameter', 'Message shown (optional)', '']}
      paged={paged}
      pagerLabel="Eligibility rule pages"
      empty="No eligibility rules are defined."
    >
      {paged.rows.map((rule) => (
        // Keyed by the saved values, so the row's form resets when the server copy changes.
        <RuleRow
          key={`${rule.code}:${JSON.stringify(formOf(rule))}`}
          rule={rule}
          canManage={canManage}
          onSaved={onSaved}
        />
      ))}
    </ThTable>
  )
}

function RuleRow({ rule, canManage, onSaved }) {
  const [form, setForm] = useState(() => formOf(rule))
  const action = useAdminAction()
  const saved = formOf(rule)
  const dirty =
    form.mode !== saved.mode || form.paramText !== saved.paramText || form.message !== saved.message
  const paramText = form.paramText.trim()
  const paramInvalid = Boolean(
    rule.paramLabel &&
    paramText !== '' &&
    (!/^\d+(\.\d+)?$/.test(paramText) || Number(paramText) > 10_000_000),
  )
  const locked = !canManage || action.pending
  const paramId = `th-rule-${rule.code}-param`

  const save = async () => {
    const outcome = await action.run(
      () =>
        trainingHubService.saveRule(rule.code, {
          enabled: form.mode !== 'OFF',
          severity: form.mode === 'OFF' ? rule.severity : form.mode,
          paramValue: paramText === '' ? null : Number(paramText),
          message: form.message.trim(),
        }),
      { success: `${rule.label}: rule saved.` },
    )
    if (outcome.status === 'success' || outcome.status === 'unknown') onSaved()
  }

  return (
    <tr className={form.mode === 'OFF' ? 'th-ds-row--off' : undefined}>
      <td>
        <span className="th-ds-cell">
          <b>{rule.label}</b>
          <small className="zrv-hr-mono">{rule.code}</small>
        </span>
      </td>
      <td>
        <div className="th-ds-seg" role="radiogroup" aria-label={`${rule.label} mode`}>
          {MODES.map((mode) => (
            <button
              key={mode.value}
              type="button"
              role="radio"
              aria-checked={form.mode === mode.value}
              disabled={locked}
              className={`th-ds-seg__opt th-ds-seg__opt--${mode.tone}`}
              onClick={() => setForm({ ...form, mode: mode.value })}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </td>
      <td>
        {rule.paramLabel ? (
          <span className="th-ds-num th-ds-num--wide">
            <label className="zrv-hr-sr" htmlFor={paramId}>
              {rule.label}: {rule.paramLabel}
            </label>
            <input
              id={paramId}
              inputMode="decimal"
              className="ux-input zrv-hr-input"
              value={form.paramText}
              disabled={locked}
              aria-invalid={paramInvalid || undefined}
              aria-describedby={paramInvalid ? `${paramId}-error` : undefined}
              onChange={(event) => setForm({ ...form, paramText: event.target.value })}
            />
            <small>{rule.paramLabel}</small>
            {paramInvalid && (
              <small id={`${paramId}-error`} className="th-ds-error">
                Enter a number of 0 or more.
              </small>
            )}
          </span>
        ) : (
          <span className="th-ds-muted">—</span>
        )}
      </td>
      <td>
        <input
          className="ux-input zrv-hr-input th-ds-message"
          placeholder="Default message"
          maxLength={300}
          value={form.message}
          disabled={locked}
          aria-label={`${rule.label} message`}
          onChange={(event) => setForm({ ...form, message: event.target.value })}
        />
      </td>
      <td className="th-ds-cell--actions">
        {canManage && dirty && (
          <span className="th-ds-actions">
            <button
              type="button"
              className="th-ds-icon-btn"
              aria-label={`Undo changes to ${rule.label}`}
              title="Undo changes"
              disabled={action.pending}
              onClick={() => setForm(saved)}
            >
              <OrvexaIcon name="undo-2" size={15} />
            </button>
            <button
              type="button"
              className="btn-primary zrv-hr-btn"
              disabled={paramInvalid || action.pending}
              onClick={save}
            >
              {action.pending ? 'Saving…' : 'Save'}
            </button>
          </span>
        )}
        <Feedback feedback={action.feedback} onDismiss={() => action.setFeedback(null)} />
      </td>
    </tr>
  )
}
