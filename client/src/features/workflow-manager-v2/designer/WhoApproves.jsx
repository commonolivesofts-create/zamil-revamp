import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { Badge } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { MODE_LABELS } from '../wf2DesignModel.js'
import { WF2 } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'

// "Who would approve?": resolves the saved version for a real record of a bound form, or for
// typed workflow values, and shows the chosen route and the people of every level. Read only.
export default function WhoApproves({ workflowId, versionId, config, bindings, dirty }) {
  const { can } = usePermissions()
  const forms = [...new Map(bindings.map((b) => [b.formId, b])).values()]
  const [mode, setMode] = useState(forms.length ? 'record' : 'values')
  const [formId, setFormId] = useState(forms[0]?.formId ?? '')
  const [keyText, setKeyText] = useState({})
  const [values, setValues] = useState({})
  const [state, setState] = useState({ pending: false, result: null, error: null })
  const allowed = can(WF2.MAPPINGS_VIEW)

  const mappings = useResource(allowed && mode === 'record' && formId ? `wf2-who-mappings:${formId}` : null, (signal) => wf2Service.listMappings(formId, { signal }))
  const published = mappings.data?.find((m) => m.lifecycleState === 'PUBLISHED')
  const samples = useResource(published ? `wf2-who-samples:${published.mappingId}` : null, (signal) => wf2Service.sampleKeys(formId, published.mappingId, { signal }))
  const mappingDetail = useResource(published ? `wf2-who-mapping:${published.mappingId}` : null, (signal) => wf2Service.getMapping(formId, published.mappingId, { signal }))

  if (!allowed) return <p className="zrv-admin-hint">Previewing approvers reads business data and needs the data-mapping permission.</p>
  if (dirty) return <p className="zrv-admin-hint">Save the draft first; the preview uses the saved version.</p>

  const run = async (body) => {
    setState({ pending: true, result: null, error: null })
    try {
      setState({ pending: false, result: await wf2Service.resolveWorkflowVersion(workflowId, versionId, body), error: null })
    } catch (error) {
      setState({ pending: false, result: null, error })
    }
  }
  const keyColumns = mappingDetail.data?.config.main.key ?? []

  return (
    <div className="zrv-wf2-step">
      <div className="zrv-wf2-checks" role="radiogroup" aria-label="Preview with">
        <label className="zrv-wf2-check">
          <input type="radio" name="wf2-who-mode" checked={mode === 'record'} disabled={!forms.length} onChange={() => setMode('record')} />
          A real record
        </label>
        <label className="zrv-wf2-check">
          <input type="radio" name="wf2-who-mode" checked={mode === 'values'} onChange={() => setMode('values')} />
          Values I type
        </label>
      </div>

      {mode === 'record' ? (
        <div className="zrv-wf2-form-grid">
          <div className="field zrv-admin-field">
            <label htmlFor="wf2-who-form">Form</label>
            <select id="wf2-who-form" className="ux-select" value={formId} onChange={(e) => { setFormId(e.target.value); setKeyText({}) }}>
              {forms.map((b) => (
                <option key={b.formId} value={b.formId}>{b.formName ?? b.formCode ?? b.formId}</option>
              ))}
            </select>
          </div>
          {mappings.status === 'ready' && !published && (
            <p className="zrv-auth-field-error">This form has no published data mapping.</p>
          )}
          {samples.status === 'ready' && samples.data.length > 0 && (
            <div className="field zrv-admin-field">
              <label htmlFor="wf2-who-sample">Recent records</label>
              <select
                id="wf2-who-sample"
                className="ux-select"
                defaultValue=""
                onChange={(e) => {
                  const sample = samples.data[Number(e.target.value)]
                  if (!sample) return
                  const key = Object.fromEntries(Object.entries(sample.key).map(([k, v]) => [k, String(v ?? '')]))
                  setKeyText(key)
                  run({ formId, key })
                }}
              >
                <option value="">Choose a record</option>
                {samples.data.map((sample, index) => (
                  <option key={index} value={index}>{sample.reference ?? Object.values(sample.key).join(' / ')}</option>
                ))}
              </select>
            </div>
          )}
          {keyColumns.map((column) => (
            <div key={column} className="field zrv-admin-field">
              <label htmlFor={`wf2-who-key-${column}`}>{column}</label>
              <input id={`wf2-who-key-${column}`} className="ux-input" maxLength={200} value={keyText[column] ?? ''} onChange={(e) => setKeyText({ ...keyText, [column]: e.target.value })} />
            </div>
          ))}
          <div className="zrv-wf2-form-actions zrv-wf2-form-actions--start">
            <button type="button" className="btn-primary" disabled={state.pending || !keyColumns.length || keyColumns.some((k) => !String(keyText[k] ?? '').trim())} onClick={() => run({ formId, key: keyText })}>
              {state.pending ? 'Resolving…' : 'Who would approve?'}
            </button>
          </div>
        </div>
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
          <div className="zrv-wf2-form-actions zrv-wf2-form-actions--start">
            <button
              type="button"
              className="btn-primary"
              disabled={state.pending}
              onClick={() =>
                run({
                  values: Object.fromEntries(
                    config.fields.map((f) => {
                      const raw = values[f.key]
                      if (raw === undefined || raw === '') return [f.key, null]
                      return [f.key, f.type === 'NUMBER' ? Number(raw) : raw]
                    }),
                  ),
                })
              }
            >
              {state.pending ? 'Resolving…' : 'Who would approve?'}
            </button>
          </div>
        </div>
      )}

      {state.error && <p className="zrv-auth-field-error" role="alert">{state.error.message}</p>}
      {state.result && <ResolveResult result={state.result} />}
    </div>
  )
}

function IssueList({ issues }) {
  if (!issues.length) return null
  return (
    <ul className={`zrv-wf2-findings__list zrv-wf2-findings__list--${issues.some((i) => i.severity === 'ERROR') ? 'error' : 'warning'}`}>
      {issues.map((issue, index) => (
        <li key={index}>
          <OrvexaIcon name={issue.severity === 'ERROR' ? 'circle-alert' : 'triangle-alert'} />
          <span>{issue.message}</span>
        </li>
      ))}
    </ul>
  )
}

function ResolveResult({ result }) {
  if (result.record && !result.record.found) return <p className="zrv-admin-state" role="status">No record has this key.</p>
  const blocking = [...result.issues, ...result.levels.flatMap((l) => l.issues)].filter((i) => i.severity === 'ERROR').length
  return (
    <div className="zrv-wf2-who" aria-live="polite">
      <p>
        {result.route ? (
          <>Route: <b>{result.route.name}</b></>
        ) : (
          <b>No route matches.</b>
        )}{' '}
        {blocking ? <Badge tone="bad">{blocking} problem{blocking === 1 ? '' : 's'} would stop this request</Badge> : <Badge tone="good">Ready to route</Badge>}
      </p>
      <IssueList issues={result.issues} />
      <ol className="zrv-wf2-hierarchy__levels">
        {result.levels.map((level) => (
          <li key={level.levelId} className={level.skipped ? 'is-skipped' : undefined}>
            <b>
              {level.levelName} {level.skipped && <Badge tone="neutral">Skipped — same approver as the previous level</Badge>}
            </b>
            <ul className="zrv-wf2-chips">
              {level.approvers.map((p) => (
                <li key={p.employeeNumber} className={p.canAct ? undefined : 'is-warn'}>
                  {p.fullName ?? p.employeeNumber} ({p.employeeNumber}){!p.canAct && ' — no app account'}
                </li>
              ))}
            </ul>
            {level.approvers.length > 1 && <small>{MODE_LABELS[level.mode]}{level.mode === 'QUORUM' ? ` (${level.quorum})` : ''}</small>}
            {level.fyi.length > 0 && (
              <small>
                <Badge tone="neutral">FYI</Badge> {level.fyi.map((p) => p.fullName ?? p.employeeNumber).join(', ')}
              </small>
            )}
            <IssueList issues={level.issues} />
          </li>
        ))}
      </ol>
    </div>
  )
}
