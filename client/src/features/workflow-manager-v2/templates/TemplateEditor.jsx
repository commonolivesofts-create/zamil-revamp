import { useRef, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import ApproverEditor from '../designer/ApproverEditor.jsx'
import SearchSelect from '../components/SearchSelect.jsx'
import FindingsPanel from '../components/FindingsPanel.jsx'
import { WF2, describeWf2Failure } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'
import { Wf2Feedback } from '../components/Wf2Ui.jsx'

const FIXED_TYPES = ['EMPLOYEE', 'ROLE', 'LOOKUP_LIST']
const LISTS = [
  ['to', 'To'],
  ['cc', 'CC'],
  ['bcc', 'BCC'],
]

// Realistic sample values for the live preview. Sample field values (name=value) override these.
const SAMPLES = Object.freeze({
  'form.name': 'Personal requisition',
  'form.code': 'PERSONNEL_REQUISITION',
  'request.reference': 'PR-2026-001',
  'request.status': 'In review',
  'request.submittedAt': '27 Nov 2026',
  'requester.name': 'Ava Admin',
  'requester.number': '2172',
  'level.name': 'Direct supervisor',
  'task.assignee': 'Mohammad Mahmood',
  'task.dueAt': '2 working days',
  'action.name': 'Approved',
  'action.actor': 'Saad Al Essa',
  'action.comment': 'Approved — budget confirmed.',
  'rfi.question': 'Please confirm the budget code.',
  'rfi.answer': 'Budget code IPP-100.',
  'link.task': 'Open the task',
  'link.form': 'Open the form',
  lines: 'Job title: HR Officer\nDepartment: Human Resources',
  history: '2026-11-25 09:30 | Sample Requester | SUBMITTED | Request submitted\n2026-11-25 10:05 | Sample Approver | APPROVED | Looks good',
})
const TOKEN = /\{\{\s*([a-zA-Z][a-zA-Z0-9]*(?:\.[a-zA-Z][a-zA-Z0-9]*)?)\s*\}\}/g

// Author-owned tables: columns are comma separated, one row per line with "|" between values.
function TableEditor({ tables, onChange, readOnly }) {
  const update = (index, changes) => onChange(tables.map((table, i) => (i === index ? { ...table, ...changes } : table)))
  return (
    <div className="zrv-wf2-tables">
      {tables.map((table, index) => (
        <div key={index} className="zrv-wf2-tables__item">
          <div className="zrv-wf2-tables__head">
            <input className="ux-input" aria-label="Table title" placeholder="Table title" maxLength={200} value={table.label} disabled={readOnly} onChange={(event) => update(index, { label: event.target.value })} />
            {!readOnly && (
              <button type="button" className="zrv-wf2-remove zrv-wf2-remove--icon" aria-label="Remove this table" title="Remove table" onClick={() => onChange(tables.filter((_, i) => i !== index))}>
                <OrvexaIcon name="trash-2" className="size-4" />
              </button>
            )}
          </div>
          <input className="ux-input" aria-label="Table columns" placeholder="Columns: Item, Value, Note" value={table.columns.join(', ')} disabled={readOnly} onChange={(event) => update(index, { columns: event.target.value.split(',').map((value) => value.trim()).filter(Boolean) })} />
          <textarea className="ux-input" aria-label="Table rows" rows={5} placeholder={'One row per line, values separated by |'} value={table.rows.map((row) => row.join(' | ')).join('\n')} disabled={readOnly} onChange={(event) => update(index, { rows: event.target.value.split('\n').filter((line) => line.trim()).map((line) => line.split('|').map((value) => value.trim())) })} />
        </div>
      ))}
      {!readOnly && tables.length < 5 && (
        <button type="button" className="zrv-wf2-rule__addbtn" onClick={() => onChange([...tables, { label: 'Details', columns: ['Item', 'Value', 'Note'], rows: [] }])}>
          <span className="zrv-wf2-rule__addicon"><OrvexaIcon name="plus" className="size-4" /></span> Add table
        </button>
      )}
    </div>
  )
}

// Compact two-column editor: write on the left, live preview and checks on the right.
export default function TemplateEditor({ ids, eventCode, config, onChange, readOnly, vocabulary, resolvers, roles, dirty, findings }) {
  const { can } = usePermissions()
  const [language, setLanguage] = useState('en')
  const [placeholder, setPlaceholder] = useState('')
  // Named sample values, prefilled from the defaults below. Editing a row updates the preview live.
  const [samples, setSamples] = useState({})
  const [preview, setPreview] = useState({ pending: false, email: null, error: null })
  const [sendState, setSendState] = useState(null)
  const focused = useRef({ part: 'body', element: null })

  const available = vocabulary.placeholders.filter((p) => p.events.includes(eventCode))
  const setText = (part, value) => onChange({ ...config, [part]: { ...config[part], [language]: language === 'ar' && !value ? null : value } })
  const insert = () => {
    if (!placeholder) return
    const token = `{{${placeholder}}}`
    const { part, element } = focused.current
    const current = config[part][language] ?? ''
    const start = element?.selectionStart ?? current.length
    const end = element?.selectionEnd ?? current.length
    setText(part, `${current.slice(0, start)}${token}${current.slice(end)}`)
    setPlaceholder('')
  }
  const fixedResolvers = resolvers.filter((r) => FIXED_TYPES.includes(r.type))
  const contextFor = (list) => config.recipients[list].filter((r) => r.type === 'CONTEXT').map((r) => r.who)
  const fixedFor = (list) => config.recipients[list].filter((r) => r.type !== 'CONTEXT')
  const setRecipients = (list, context, fixed) =>
    onChange({ ...config, recipients: { ...config.recipients, [list]: [...context.map((who) => ({ type: 'CONTEXT', who })), ...fixed] } })

  const usedTokens = [...new Set(
    ['en', 'ar'].flatMap((lang) => [...String(config.subject[lang] ?? '').matchAll(TOKEN), ...String(config.body[lang] ?? '').matchAll(TOKEN)].map((match) => match[1])),
  )]
  const sampleRows = usedTokens.length ? usedTokens : ['form.name', 'request.reference', 'requester.name', 'level.name']
  const sampleValues = { ...SAMPLES, ...samples }
  const fieldSamples = () => Object.fromEntries(
    Object.entries(samples).filter(([key]) => key.startsWith('field.')).map(([key, value]) => [key.slice(6), value]),
  )
  const render = (text) => String(text ?? '').replace(TOKEN, (_, name) => sampleValues[name] ?? `{{${name}}}`)
  const renderedSubject = render(config.subject[language])
  const renderedBody = render(config.body[language])
  const paragraphs = renderedBody.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean)
  const recipientsLabel = vocabulary.contextRecipients
    .filter((r) => contextFor('to').includes(r.who) || fixedFor('to').length)
    .map((r) => r.label)
    .join(', ') || (fixedFor('to').length ? 'Fixed recipients' : 'People of the event')

  const runPreview = async () => {
    setPreview({ pending: true, email: null, error: null })
    try {
      setPreview({ pending: false, email: await wf2Service.previewTemplate(ids.templateId, ids.versionId, fieldSamples()), error: null })
    } catch (error) {
      setPreview({ pending: false, email: null, error: describeWf2Failure(error) })
    }
  }
  const testSend = async () => {
    setSendState({ kind: 'pending' })
    try {
      const result = await wf2Service.testSendTemplate(ids.templateId, ids.versionId, fieldSamples())
      setSendState({
        kind: 'success',
        message: result.redirectedToTestMailbox ? 'Test e-mail sent to the approved test mailbox (TEST environment).' : 'Test e-mail sent to your own address.',
        details: [],
      })
    } catch (error) {
      setSendState(describeWf2Failure(error))
    }
  }

  return (
    <div className="zrv-wf2-tplwork">
      <div className="zrv-wf2-tplmain">
        <section className="zrv-wf2-mapside__card zrv-wf2-tplwrite">
          <div className="zrv-wf2-cardhead">
            <span className="zrv-wf2-cardhead__icon" data-tone="accent" aria-hidden="true"><OrvexaIcon name="pen-line" /></span>
            <div className="zrv-wf2-cardhead__text">
              <h2>Write the email</h2>
              <p>Plain text. A blank line starts a new paragraph.</p>
            </div>
            <div className="zrv-wf2-tpllangs" role="group" aria-label="Language">
              {[['en', 'English'], ['ar', 'العربية']].map(([code, label]) => (
                <button key={code} type="button" aria-pressed={language === code} onClick={() => setLanguage(code)}>{label}</button>
              ))}
            </div>
          </div>
          <label className="zrv-wf2-tplfield">
            <span>Subject</span>
            <input
              className="ux-input"
              dir={language === 'ar' ? 'rtl' : 'ltr'}
              maxLength={300}
              value={config.subject[language] ?? ''}
              disabled={readOnly}
              onFocus={(event) => { focused.current = { part: 'subject', element: event.target } }}
              onChange={(event) => setText('subject', event.target.value)}
            />
          </label>
          <label className="zrv-wf2-tplfield">
            <span>Message</span>
            <textarea
              className="ux-input zrv-wf2-textarea"
              dir={language === 'ar' ? 'rtl' : 'ltr'}
              rows={7}
              maxLength={20000}
              value={config.body[language] ?? ''}
              disabled={readOnly}
              onFocus={(event) => { focused.current = { part: 'body', element: event.target } }}
              onChange={(event) => setText('body', event.target.value)}
            />
          </label>
          {!readOnly && (
            <div className="zrv-wf2-tplinsert">
              <SearchSelect
                className="zrv-wf2-tplinsert__pick"
                ariaLabel="Insert a value"
                placeholder="Insert a value…"
                value={placeholder}
                options={[{ value: '', label: 'Insert a value…' }, ...available.map((p) => ({ value: p.name, label: p.label }))]}
                onChange={setPlaceholder}
              />
              <button type="button" className="zrv-wf2-rule__addbtn" disabled={!placeholder} onClick={insert}>
                <span className="zrv-wf2-rule__addicon"><OrvexaIcon name="plus" className="size-4" /></span> Insert
              </button>
            </div>
          )}
        </section>

        <section className="zrv-wf2-mapside__card">
          <details className="zrv-wf2-tplrecip">
            <summary><OrvexaIcon name="users" className="size-4" /> Recipients <small>To / CC / BCC and fixed people</small></summary>
            <div className="zrv-wf2-tplrecip__body">
              {LISTS.map(([list, label]) => (
                <fieldset key={list} className="zrv-wf2-rules">
                  <legend>{label}</legend>
                  <div className="zrv-wf2-checks">
                    {vocabulary.contextRecipients.map((r) => {
                      const inContext = r.events.includes(eventCode)
                      const checked = contextFor(list).includes(r.who)
                      if (!inContext && !checked) return null
                      return (
                        <label key={r.who} className="zrv-wf2-check">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={readOnly}
                            onChange={() => setRecipients(list, checked ? contextFor(list).filter((w) => w !== r.who) : [...contextFor(list), r.who], fixedFor(list))}
                          />
                          {r.label}
                          {!inContext && <small> (not available for this event)</small>}
                        </label>
                      )
                    })}
                  </div>
                  <ApproverEditor
                    label={`Fixed ${label} recipients`}
                    rules={fixedFor(list)}
                    onChange={(rules) => setRecipients(list, contextFor(list), rules)}
                    fields={[]}
                    roles={roles}
                    resolvers={fixedResolvers}
                    readOnly={readOnly}
                    max={10}
                    emptyText="Nobody fixed."
                  />
                </fieldset>
              ))}
            </div>
          </details>
        </section>

        <section className="zrv-wf2-mapside__card">
          <details className="zrv-wf2-tplrecip">
            <summary><OrvexaIcon name="table" className="size-4" /> Detail tables <small>rendered where you use {'{{lines}}'}</small></summary>
            <div className="zrv-wf2-tplrecip__body">
              <TableEditor tables={config.tables ?? []} onChange={(tables) => onChange({ ...config, tables })} readOnly={readOnly} />
            </div>
          </details>
        </section>
      </div>

      <aside className="zrv-wf2-mapside zrv-wf2-tplside">
        <section className="zrv-wf2-mapside__card zrv-wf2-tpllive">
          <div className="zrv-wf2-cardhead">
            <span className="zrv-wf2-cardhead__icon" data-tone="accent" aria-hidden="true"><OrvexaIcon name="eye" /></span>
            <div className="zrv-wf2-cardhead__text">
              <h2>Live preview</h2>
              <p>Updates as you type — sample values shown.</p>
            </div>
          </div>
          <div className="zrv-wf2-tplmail">
            <div className="zrv-wf2-tplmail__head">
              <span>From</span><b>Workflow Manager V2</b>
              <span>To</span><b>{recipientsLabel}</b>
              <span>Subject</span><b>{renderedSubject || '—'}</b>
            </div>
            <div className="zrv-wf2-tplmail__body">
              {paragraphs.length ? paragraphs.map((part, index) => (
                <p key={index}>{part}</p>
              )) : <p className="is-empty">Write a message to see it here.</p>}
            </div>
          </div>
          <div className="zrv-wf2-tplsamples">
            <div className="zrv-wf2-tplsamples__head">
              <span>Sample values</span>
              <small>edit any value — the preview updates as you type</small>
            </div>
            <div className="zrv-wf2-tplsamples__list">
              {sampleRows.map((name) => (
                <label key={name}>
                  <span title={name}>{name.startsWith('field.') ? name.slice(6) : name}</span>
                  <input
                    value={samples[name] ?? SAMPLES[name] ?? ''}
                    placeholder="Enter a sample value"
                    onChange={(event) => setSamples((current) => ({ ...current, [name]: event.target.value }))}
                  />
                </label>
              ))}
            </div>
          </div>
          <div className="zrv-wf2-row-actions">
            <button type="button" className="btn-secondary" disabled={preview.pending || dirty || readOnly} onClick={runPreview}>
              <OrvexaIcon name="eye" className="size-4" /> {preview.pending ? 'Rendering…' : 'Saved preview'}
            </button>
            {can(WF2.TEMPLATES_RUN) && (
              <button type="button" className="btn-secondary" disabled={sendState?.kind === 'pending' || sendState?.kind === 'unknown'} onClick={testSend}>
                <OrvexaIcon name="send" className="size-4" /> {sendState?.kind === 'pending' ? 'Sending…' : 'Send a test to me'}
              </button>
            )}
          </div>
          {dirty && <p className="zrv-wf2-mapside__note">Save to render the saved version and send a test.</p>}
          {sendState && sendState.kind !== 'pending' && <Wf2Feedback feedback={sendState} />}
          {preview.error && <p className="zrv-auth-field-error" role="alert">{preview.error.message}</p>}
          {preview.email && (
            <div className="zrv-wf2-email">
              <p><b>Subject:</b> {preview.email.subject}</p>
              <iframe title="Email preview" sandbox="" srcDoc={preview.email.html} className="zrv-wf2-email__frame" />
            </div>
          )}
        </section>

        <section className="zrv-wf2-mapside__card">
          <div className="zrv-wf2-cardhead">
            <span className="zrv-wf2-cardhead__icon" data-tone={findings.some((f) => f.severity === 'ERROR') ? 'warn' : 'good'} aria-hidden="true"><OrvexaIcon name="shield-check" /></span>
            <div className="zrv-wf2-cardhead__text"><h2>Checks</h2><p>Placeholders, recipients and people.</p></div>
          </div>
          <FindingsPanel findings={findings} />
        </section>
      </aside>
    </div>
  )
}
