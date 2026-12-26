import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { Badge } from '@/features/security-administration/components/AdminUi.jsx'
import { LookupProblem } from '../components/Wf2Ui.jsx'
import SampleKeyCombobox from '../components/SampleKeyCombobox.jsx'
import { ACTION_LABELS, MODE_LABELS, TEMPLATE_EVENT_LABELS } from '../wf2DesignModel.js'
import { fromLocalInput } from '../wf2DelegationModel.js'
import { WF2, describeWf2Failure } from '../wf2Model.js'
import { describeSkip } from '../wf2RuntimeModel.js'
import { wf2Service } from '../wf2Service.js'
import EmptyState from '@/components/feedback/EmptyState.jsx'

// "Who would approve?" and "Simulate" (M6) for the saved version, on a real record of a bound
// form or on typed workflow values. Both are read only: nothing is saved, no status changes and no
// email is sent. Simulation adds delegations, actions, timings and the rendered emails.
export default function WhoApproves({ workflowId, versionId, config, bindings, dirty, probe }) {
  const { can } = usePermissions()
  const forms = [...new Map(bindings.map((b) => [b.formId, b])).values()]
  const [mode, setMode] = useState(forms.length ? 'record' : 'values')
  const [formId, setFormId] = useState(forms[0]?.formId ?? '')
  const [keyText, setKeyText] = useState({})
  const [values, setValues] = useState({})
  const [at, setAt] = useState('')
  const [state, setState] = useState({ pending: null, result: null, kind: null, error: null })
  const allowed = can(WF2.MAPPINGS_VIEW)

  // Already loading since the designer opened, so the preview does not appear blank for seconds.
  const item = probe?.data?.[formId] ?? null
  const published = item?.mapping ?? null
  const samples = {
    status: probe?.status ?? 'loading',
    data: item?.samples ?? [],
    reload: probe?.reload,
  }
  const mappingDetail = { data: item?.detail ?? null }

  const lookupProblem = (
    <LookupProblem items={[{ resource: probe ?? { status: 'idle' }, label: 'recent records' }]} />
  )
  if (!allowed)
    return (
      <p className="zrv-admin-hint">
        Previewing approvers reads business data and needs the data-mapping permission.
      </p>
    )
  if (dirty)
    return (
      <p className="zrv-admin-hint">Save the draft first; the preview uses the saved version.</p>
    )

  const run = async (body, kind) => {
    setState({ pending: kind, result: null, kind: null, error: null })
    try {
      const result =
        kind === 'simulate'
          ? await wf2Service.simulateWorkflowVersion(workflowId, versionId, {
              ...body,
              ...(fromLocalInput(at) ? { at: fromLocalInput(at) } : {}),
            })
          : await wf2Service.resolveWorkflowVersion(workflowId, versionId, body)
      setState({ pending: null, result, kind, error: null })
    } catch (error) {
      setState({ pending: null, result: null, kind: null, error: describeWf2Failure(error) })
    }
  }
  const keyColumns = mappingDetail.data?.config.main.key ?? []
  const typedBody = () => ({
    values: Object.fromEntries(
      config.fields.map((f) => {
        const raw = values[f.key]
        if (raw === undefined || raw === '') return [f.key, null]
        return [f.key, f.type === 'NUMBER' ? Number(raw) : raw]
      }),
    ),
  })
  const buttons = (disabled, body) => (
    <div className="zrv-wf2-form-actions zrv-wf2-form-actions--start">
      <button
        type="button"
        className="btn-secondary"
        disabled={Boolean(state.pending) || disabled}
        onClick={() => run(body(), 'resolve')}
      >
        {state.pending === 'resolve' ? 'Resolving…' : 'Who would approve?'}
      </button>
      <button
        type="button"
        className="btn-primary"
        disabled={Boolean(state.pending) || disabled}
        onClick={() => run(body(), 'simulate')}
      >
        <OrvexaIcon name="play" className="size-4" />{' '}
        {state.pending === 'simulate' ? 'Simulating…' : 'Simulate'}
      </button>
    </div>
  )
  const keyTextValue = keyColumns.map((column) => keyText[column] ?? '').join(' / ')
  const setKeyTextValue = (text) => {
    const parts = text.split(/\s*\/\s*|\s*,\s*/)
    setKeyText(Object.fromEntries(keyColumns.map((column, index) => [column, parts[index] ?? ''])))
  }
  const pickSample = (sample) => {
    const next = Object.fromEntries(
      Object.entries(sample.key).map(([column, value]) => [column, String(value ?? '')]),
    )
    setKeyText(next)
    run({ formId, key: next }, 'resolve')
  }

  return (
    <div className="zrv-wf2-step">
      <div className="zrv-wf2-checks" role="radiogroup" aria-label="Preview with">
        <label className="zrv-wf2-check">
          <input
            type="radio"
            name="wf2-who-mode"
            checked={mode === 'record'}
            disabled={!forms.length}
            onChange={() => setMode('record')}
          />
          A real record
        </label>
        <label className="zrv-wf2-check">
          <input
            type="radio"
            name="wf2-who-mode"
            checked={mode === 'values'}
            onChange={() => setMode('values')}
          />
          Values I type
        </label>
      </div>

      {mode === 'record' && lookupProblem}
      {mode === 'record' ? (
        <>
          <div className="zrv-wf2-form-grid">
            <div className="field zrv-admin-field">
              <label htmlFor="wf2-who-form">Form</label>
              <select
                id="wf2-who-form"
                className="ux-select"
                value={formId}
                onChange={(e) => {
                  setFormId(e.target.value)
                  setKeyText({})
                }}
              >
                {forms.map((b) => (
                  <option key={b.formId} value={b.formId}>
                    {b.formName ?? b.formCode ?? b.formId}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {probe?.status === 'ready' && !published && (
            <p className="zrv-auth-field-error">This form has no published data mapping.</p>
          )}
          <form
            className="zrv-wf2-previewbar"
            onSubmit={(e) => {
              e.preventDefault()
              run({ formId, key: keyText }, 'resolve')
            }}
          >
            <div className="zrv-wf2-previewbar__head">
              <span className="zrv-wf2-previewbar__icon" aria-hidden="true">
                <OrvexaIcon name="search" />
              </span>
              <div>
                <b>Record to preview</b>
                <small>Type a key, or start typing a name and pick a recent record.</small>
              </div>
            </div>
            <div className="zrv-wf2-previewbar__row">
              <SampleKeyCombobox
                samples={samples.data}
                loading={samples.status === 'loading'}
                value={keyTextValue}
                onChange={setKeyTextValue}
                onPick={pickSample}
                disabled={Boolean(state.pending)}
                keyColumns={keyColumns}
              />
              <button
                type="submit"
                className="btn-secondary"
                disabled={
                  Boolean(state.pending) ||
                  !keyColumns.length ||
                  keyColumns.some((k) => !String(keyText[k] ?? '').trim())
                }
              >
                <OrvexaIcon name="eye" className="size-4" />{' '}
                {state.pending === 'resolve' ? 'Resolving…' : 'Who would approve?'}
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={
                  Boolean(state.pending) ||
                  !keyColumns.length ||
                  keyColumns.some((k) => !String(keyText[k] ?? '').trim())
                }
                onClick={() => run({ formId, key: keyText }, 'simulate')}
              >
                <OrvexaIcon name="play" className="size-4" />{' '}
                {state.pending === 'simulate' ? 'Simulating…' : 'Simulate'}
              </button>
            </div>
            {keyColumns.length > 1 && (
              <details className="zrv-wf2-more">
                <summary>Edit all key columns</summary>
                <div className="zrv-wf2-form-grid">
                  {keyColumns.map((column) => (
                    <div key={column} className="field zrv-admin-field">
                      <label htmlFor={`wf2-who-key-${column}`}>{column}</label>
                      <input
                        id={`wf2-who-key-${column}`}
                        className="ux-input"
                        maxLength={200}
                        value={keyText[column] ?? ''}
                        onChange={(e) => setKeyText({ ...keyText, [column]: e.target.value })}
                      />
                    </div>
                  ))}
                </div>
              </details>
            )}
          </form>
        </>
      ) : (
        <div className="zrv-wf2-form-grid">
          {config.fields.map((field) => (
            <div key={field.key} className="field zrv-admin-field">
              <label htmlFor={`wf2-who-${field.key}`}>{field.label}</label>
              <input
                id={`wf2-who-${field.key}`}
                className="ux-input"
                type={field.type === 'NUMBER' ? 'number' : field.type === 'DATE' ? 'date' : 'text'}
                value={values[field.key] ?? ''}
                onChange={(e) => setValues({ ...values, [field.key]: e.target.value })}
              />
            </div>
          ))}
        </div>
      )}
      <div className="zrv-wf2-form-grid">
        <div className="field zrv-admin-field">
          <label htmlFor="wf2-who-at">Submitted at (simulation, optional)</label>
          <input
            id="wf2-who-at"
            type="datetime-local"
            className="ux-input"
            value={at}
            onChange={(e) => setAt(e.target.value)}
          />
          <small className="zrv-admin-hint">
            Empty means now. Pick a later moment to see delegations that start then.
          </small>
        </div>
      </div>
      {mode === 'values' && buttons(false, typedBody)}

      {state.error && (
        <p className="zrv-auth-field-error" role="alert">
          {state.error.message}
        </p>
      )}
      {/* Always mounted, so screen readers announce each new result. */}
      <div aria-live="polite" aria-busy={Boolean(state.pending) || undefined}>
        {state.result && (
          <ResolveResult result={state.result} simulated={state.kind === 'simulate'} />
        )}
      </div>
    </div>
  )
}

function IssueList({ issues }) {
  if (!issues.length) return null
  return (
    <ul
      className={`zrv-wf2-findings__list zrv-wf2-findings__list--${issues.some((i) => i.severity === 'ERROR') ? 'error' : 'warning'}`}
    >
      {issues.map((issue, index) => (
        <li key={index}>
          <OrvexaIcon name={issue.severity === 'ERROR' ? 'circle-alert' : 'triangle-alert'} />
          <span>{issue.message}</span>
        </li>
      ))}
    </ul>
  )
}

const hours = (n) => (n % 24 === 0 ? `${n / 24} day${n === 24 ? '' : 's'}` : `${n} h`)

function Timing({ sla }) {
  const parts = []
  if (sla.dueHours)
    parts.push(`due ${hours(sla.dueHours)} after arrival${sla.dueAt ? ` (${sla.dueAt})` : ''}`)
  if (sla.reminderEveryHours)
    parts.push(
      `reminder every ${hours(sla.reminderEveryHours)}${sla.firstReminderAt ? ` (first ${sla.firstReminderAt})` : ''}`,
    )
  if (sla.escalateAfterHours) {
    const to = sla.escalateTo.map((p) => p.fullName ?? p.employeeNumber).join(', ')
    parts.push(
      `escalates after ${hours(sla.escalateAfterHours)}${to ? ` to ${to}` : ''}${sla.escalationAt ? ` (${sla.escalationAt})` : ''}`,
    )
  }
  return (
    <small>
      <OrvexaIcon name="clock" className="size-4" />{' '}
      {parts.length ? parts.join('; ') : 'No time limit'}
    </small>
  )
}

function ResolveResult({ result, simulated }) {
  if (result.record && !result.record.found)
    return (
      <EmptyState kind="filtered" variant="compact" title="No record has this key" />
    )
  const blocking = [...result.issues, ...result.levels.flatMap((l) => l.issues)].filter(
    (i) => i.severity === 'ERROR',
  ).length
  return (
    <div className="zrv-wf2-who">
      {simulated && (
        <p className="zrv-admin-hint">
          <OrvexaIcon name="shield-check" className="size-4" /> Simulation as if submitted at{' '}
          {new Date(result.at).toLocaleString()}. Nothing was saved, no status changed and no email
          was sent.
        </p>
      )}
      <p>
        {result.route ? (
          <>
            Route: <b>{result.route.name}</b>
          </>
        ) : (
          <b>No route matches.</b>
        )}{' '}
        {blocking ? (
          <Badge tone="bad">
            {blocking} problem{blocking === 1 ? '' : 's'} would stop this request
          </Badge>
        ) : (
          <Badge tone="good">Ready to route</Badge>
        )}
      </p>
      <IssueList issues={result.issues} />
      <ol className="zrv-wf2-hierarchy__levels">
        {result.levels.map((level) => (
          <li key={level.levelId} className={level.skipped ? 'is-skipped' : undefined}>
            <b>
              {level.levelName}{' '}
              {level.skipped && (
                <Badge tone="neutral">Skipped: {describeSkip(level.skipReason)}</Badge>
              )}
            </b>
            <ul className="zrv-wf2-chips">
              {level.approvers.map((p) => (
                <li key={p.employeeNumber} className={p.canAct ? undefined : 'is-warn'}>
                  {p.fullName ?? p.employeeNumber} ({p.employeeNumber})
                  {!p.canAct && ' — no app account'}
                  {p.delegation && (
                    <>
                      {' '}
                      → <b>{p.delegation.holderName ?? 'substitute'}</b> (substitute
                      {p.delegation.chain.length > 1
                        ? `, via ${p.delegation.chain
                            .slice(0, -1)
                            .map((s) => s.toName)
                            .join(' → ')}`
                        : ''}
                      )
                    </>
                  )}
                </li>
              ))}
            </ul>
            {level.approvers.some((p) => p.delegation) && (
              <small>
                The substitute may:{' '}
                {level.approvers
                  .find((p) => p.delegation)
                  .delegation.allowedActions.map((a) => ACTION_LABELS[a] ?? a)
                  .join(', ')}
              </small>
            )}
            {level.approvers.length > 1 && (
              <small>
                {MODE_LABELS[level.mode]}
                {level.mode === 'QUORUM' ? ` (${level.quorum})` : ''}
              </small>
            )}
            {level.fyi.length > 0 && (
              <small>
                <Badge tone="neutral">FYI</Badge>{' '}
                {level.fyi.map((p) => p.fullName ?? p.employeeNumber).join(', ')}
              </small>
            )}
            {simulated && !level.skipped && (
              <>
                <small>
                  Actions:{' '}
                  {level.actions
                    .map(
                      (a) =>
                        `${ACTION_LABELS[a] ?? a}${level.commentRequired.includes(a) ? ' (comment required)' : ''}`,
                    )
                    .join(', ')}
                </small>
                <Timing sla={level.sla} />
              </>
            )}
            <IssueList issues={level.issues} />
          </li>
        ))}
      </ol>
      {simulated && <Emails emails={result.emails} />}
    </div>
  )
}

function Emails({ emails }) {
  if (!emails.length)
    return <p className="zrv-admin-hint">No emails are chosen for this workflow (step 4).</p>
  return (
    <section className="zrv-wf2-sim-emails" aria-label="Emails">
      <b>Emails</b>
      {emails.map((email) => (
        <details key={email.event} className="zrv-wf2-card">
          <summary>
            {TEMPLATE_EVENT_LABELS[email.event]} —{' '}
            <span className="zrv-wf2-code">{email.templateCode}</span>
            {email.problem ? <Badge tone="bad">{email.problem}</Badge> : <> · {email.subject}</>}
          </summary>
          {!email.problem && (
            <div className="zrv-wf2-email">
              {['to', 'cc', 'bcc'].map((list) =>
                email.recipients[list].length ? (
                  <p key={list}>
                    <b>{list.toUpperCase()}:</b>{' '}
                    {email.recipients[list]
                      .map(
                        (r) =>
                          `${r.label}${r.decidedLater ? ' (decided when it happens)' : r.people.length ? ` — ${r.people.join(', ')}` : ' — nobody'}`,
                      )
                      .join('; ')}
                  </p>
                ) : null,
              )}
              {/* Rendered server-side with every value escaped; shown in a sandbox without scripts. */}
              <iframe
                title={`Email: ${TEMPLATE_EVENT_LABELS[email.event]}`}
                sandbox=""
                srcDoc={email.html}
                className="zrv-wf2-email__frame"
              />
            </div>
          )}
        </details>
      ))}
    </section>
  )
}
