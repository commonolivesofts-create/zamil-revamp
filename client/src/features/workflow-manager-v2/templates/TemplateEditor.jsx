import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { useResource } from '@/features/security-administration/useAdminData.js'
import ApproverEditor from '../designer/ApproverEditor.jsx'
import FindingsPanel from '../components/FindingsPanel.jsx'
import SearchSelect from '../components/SearchSelect.jsx'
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
  'field.jobTitle': 'HR Officer',
  'field.department': 'Human Resources',
  'field.division': 'IPP BU',
  'field.amount': '45000',
  'field.requester': '2172',
  'field.budget': 'IPP-100',
  'field.candidate': 'Sample Candidate',
  'field.startDate': '2026-12-01',
})

// Common workflow values shown as draggable cards beside the message.
const FIELD_ITEMS = Object.freeze([
  ['jobTitle', 'Job title'],
  ['department', 'Department'],
  ['division', 'Division'],
  ['amount', 'Amount'],
  ['requester', 'Requester'],
  ['budget', 'Budget'],
  ['candidate', 'Candidate'],
  ['startDate', 'Start date'],
])
const TOKEN = /\{\{\s*([a-zA-Z][a-zA-Z0-9]*(?:\.[a-zA-Z][a-zA-Z0-9]*)?)\s*\}\}/g

// A tiny spreadsheet: choose columns/rows, drop values into cells, see it exactly as the email shows it.
// TABLE BUILDER — temporarily disabled in the UI; kept here for a later iteration.
export function TableEditor({ tables, onChange, readOnly }) {
  const [hover, setHover] = useState(null)
  const update = (index, changes) => onChange(tables.map((table, i) => (i === index ? { ...table, ...changes } : table)))
  const setCell = (tableIndex, rowIndex, columnIndex, value) =>
    update(tableIndex, {
      rows: tables[tableIndex].rows.map((row, ri) => (ri === rowIndex ? row.map((cell, ci) => (ci === columnIndex ? value : cell)) : row)),
    })
  const setColumns = (index, count) => {
    const table = tables[index]
    const columns = Array.from({ length: count }, (_, i) => table.columns[i] ?? `Heading ${i + 1}`)
    update(index, { columns, rows: table.rows.map((row) => columns.map((_, i) => row[i] ?? '')) })
  }
  const setRows = (index, count) => {
    const table = tables[index]
    const rows = Array.from({ length: count }, (_, i) => table.rows[i] ?? table.columns.map(() => ''))
    update(index, { rows })
  }
  const dropIntoCell = (event, tableIndex, rowIndex, columnIndex) => {
    event.preventDefault()
    const token = event.dataTransfer.getData('text/plain')
    setHover(null)
    if (!token) return
    const current = tables[tableIndex].rows[rowIndex][columnIndex] ?? ''
    setCell(tableIndex, rowIndex, columnIndex, `${current}${current ? ' ' : ''}${token}`)
  }
  return (
    <div className="zrv-wf2-tables">
      {tables.map((table, index) => (
        <div key={index} className="zrv-wf2-tables__item">
          <div className="zrv-wf2-tables__head">
            <span className="zrv-wf2-tables__badge">Table {index + 1}</span>
            <input className="ux-input" aria-label="Table name" placeholder="Table name, e.g. Cost breakdown" maxLength={200} value={table.label} disabled={readOnly} onChange={(event) => update(index, { label: event.target.value })} />
            {!readOnly && (
              <button type="button" className="zrv-wf2-remove zrv-wf2-remove--icon" aria-label="Remove this table" title="Remove table" onClick={() => onChange(tables.filter((_, i) => i !== index))}>
                <OrvexaIcon name="trash-2" className="size-4" />
              </button>
            )}
          </div>
          {!readOnly && (
            <div className="zrv-wf2-tables__counts">
              <label>Columns <select value={table.columns.length} onChange={(event) => setColumns(index, Number(event.target.value))}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
              <label>Rows <select value={table.rows.length} onChange={(event) => setRows(index, Number(event.target.value))}>{Array.from({ length: 20 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
              <span>Rename the green headings, then drag mapped columns into the cells.</span>
            </div>
          )}
          <div className="zrv-wf2-tables__sheet" style={{ gridTemplateColumns: `26px repeat(${table.columns.length}, minmax(90px, 1fr))` }}>
            <span className="zrv-wf2-tables__corner">#</span>
            {table.columns.map((column, columnIndex) => (
              <input key={`h${columnIndex}`} className="is-head" aria-label={`Heading ${columnIndex + 1}`} placeholder={`Heading ${columnIndex + 1}`} value={column} disabled={readOnly} onChange={(event) => update(index, { columns: table.columns.map((value, ci) => (ci === columnIndex ? event.target.value : value)) })} />
            ))}
            {table.rows.map((row, rowIndex) => (
              <Fragment key={rowIndex}>
                <span className="zrv-wf2-tables__rowno">{rowIndex + 1}</span>
                {table.columns.map((_, columnIndex) => {
                  const key = `${rowIndex}-${columnIndex}`
                  return (
                    <input
                      key={key}
                      className={hover === key ? 'is-drop' : ''}
                      aria-label={`Row ${rowIndex + 1}, ${table.columns[columnIndex] || `column ${columnIndex + 1}`}`}
                      placeholder="Type here"
                      value={row[columnIndex] ?? ''}
                      disabled={readOnly}
                      onChange={(event) => setCell(index, rowIndex, columnIndex, event.target.value)}
                      onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; setHover(key) }}
                      onDragLeave={() => setHover(null)}
                      onDrop={(event) => dropIntoCell(event, index, rowIndex, columnIndex)}
                    />
                  )
                })}
              </Fragment>
            ))}
          </div>
          <details className="zrv-wf2-tables__preview" open>
            <summary>Preview as the email will show it</summary>
            <table>
              <thead><tr>{table.columns.map((column, ci) => <th key={ci}>{column || `Heading ${ci + 1}`}</th>)}</tr></thead>
              <tbody>
                {table.rows.map((row, ri) => (
                  <tr key={ri}>{table.columns.map((_, ci) => <td key={ci}>{row[ci] || '—'}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </details>
        </div>
      ))}
      {!readOnly && tables.length < 5 && (
        <button type="button" className="zrv-wf2-rule__addbtn" onClick={() => onChange([...tables, { label: 'Details', columns: ['Item', 'Value', 'Note'], rows: [['', '', ''], ['', '', ''], ['', '', '']] }])}>
          <span className="zrv-wf2-rule__addicon"><OrvexaIcon name="plus" className="size-4" /></span> Add another table
        </button>
      )}
    </div>
  )
}

// Compact two-column editor: write on the left, live preview and checks on the right.
export default function TemplateEditor({ ids, eventCode, config, onChange, readOnly, vocabulary, resolvers, roles, dirty, findings, formId }) {
  const { can } = usePermissions()
  // Auto-set from the guided flow; otherwise the author picks the form here.
  const [selectedFormId, setSelectedFormId] = useState(formId ?? '')
  const forms = useResource(can(WF2.FORMS_VIEW) ? 'wf2-tpl-forms' : null, (signal) =>
    wf2Service.listForms({ pageSize: 100, status: 'ACTIVE', sortBy: 'FORM_NAME' }, { signal }),
  )
  // The published data mapping's selected columns become draggable form values here.
  const mapping = useResource(selectedFormId ? `wf2-tpl-mapping:${selectedFormId}` : null, async (signal) => {
    const versions = await wf2Service.listMappings(selectedFormId, { signal })
    const published = versions.find((version) => version.lifecycleState === 'PUBLISHED')
    if (!published) return null
    return wf2Service.getMapping(selectedFormId, published.mappingId, { signal })
  })
  const [language, setLanguage] = useState('en')
  // Named sample values, prefilled from the defaults below. Editing a row updates the preview live.
  const [samples, setSamples] = useState(() => Object.fromEntries(FIELD_ITEMS.map(([key]) => [`field.${key}`, SAMPLES[`field.${key}`]])))
  // The preview is rendered by the server's mail renderer — identical to a delivered email.
  const [live, setLive] = useState({ pending: true, email: null, error: null })
  const [frameHeight, setFrameHeight] = useState(260)
  const [sendState, setSendState] = useState(null)
  const liveSeq = useRef(0)
  const frameRef = useRef(null)
  const [dragOver, setDragOver] = useState(false)
  const [dropped, setDropped] = useState(false)
  const [showCommon, setShowCommon] = useState(false)
  // const [tableSetup, setTableSetup] = useState(null) // table builder disabled for now
  const focused = useRef('body')
  const subjectRef = useRef(null)
  const bodyRef = useRef(null)
  const flashTimer = useRef(0)

  // The side column is intentionally limited to the selected form's mapped columns.
  const mappedFields = mapping.data?.config?.fields ?? []
  // Event placeholders are available in a compact strip above the message, not in that column.
  const commonNames = ['form.name', 'request.reference', 'requester.name', 'requester.number', 'level.name', 'task.assignee', 'task.dueAt', 'action.actor', 'action.comment', 'link.task', 'link.form', 'history']
  const commonValues = vocabulary.placeholders.filter((p) => p.events.includes(eventCode) && commonNames.includes(p.name))
  const setText = (part, value) => onChange({ ...config, [part]: { ...config[part], [language]: language === 'ar' && !value ? null : value } })
  const flash = () => {
    setDropped(true)
    window.clearTimeout(flashTimer.current)
    flashTimer.current = window.setTimeout(() => setDropped(false), 650)
  }
  const insertToken = (token, part = focused.current, position = null) => {
    if (!token || readOnly) return
    const element = part === 'subject' ? subjectRef.current : bodyRef.current
    const current = config[part][language] ?? ''
    const start = position ?? element?.selectionStart ?? current.length
    const end = position ?? element?.selectionEnd ?? current.length
    setText(part, `${current.slice(0, start)}${token}${current.slice(end)}`)
    flash()
    requestAnimationFrame(() => {
      element?.focus()
      element?.setSelectionRange(start + token.length, start + token.length)
    })
  }
  const caretAt = (event) => {
    const element = bodyRef.current
    if (!element) return null
    if (document.caretPositionFromPoint) {
      const position = document.caretPositionFromPoint(event.clientX, event.clientY)
      if (position?.offsetNode && element.contains(position.offsetNode)) return position.offset
    }
    if (document.caretRangeFromPoint) {
      const range = document.caretRangeFromPoint(event.clientX, event.clientY)
      if (range && element.contains(range.startContainer)) return range.startOffset
    }
    return null
  }
  const onValueDrop = (event) => {
    event.preventDefault()
    setDragOver(false)
    insertToken(event.dataTransfer.getData('text/plain'), 'body', caretAt(event))
  }
  /* TABLE BUILDER — disabled for now, kept for a later iteration.
  const addTable = () => { ... }
  const createTable = () => { ... }
  */
  const fixedResolvers = resolvers.filter((r) => FIXED_TYPES.includes(r.type))
  const contextFor = (list) => config.recipients[list].filter((r) => r.type === 'CONTEXT').map((r) => r.who)
  const fixedFor = (list) => config.recipients[list].filter((r) => r.type !== 'CONTEXT')
  const setRecipients = (list, context, fixed) =>
    onChange({ ...config, recipients: { ...config.recipients, [list]: [...context.map((who) => ({ type: 'CONTEXT', who })), ...fixed] } })

  const usedTokens = [...new Set(
    ['en', 'ar'].flatMap((lang) => [...String(config.subject[lang] ?? '').matchAll(TOKEN), ...String(config.body[lang] ?? '').matchAll(TOKEN)].map((match) => match[1])),
  )]
  const sampleRows = usedTokens.length ? usedTokens : ['form.name', 'request.reference', 'requester.name', 'level.name']
  const fieldSamples = useCallback(
    () => Object.fromEntries(Object.entries(samples).filter(([key]) => key.startsWith('field.')).map(([key, value]) => [key.slice(6), value])),
    [samples],
  )
  // Debounced server render: the exact branded HTML, tables and history used for delivery.
  useEffect(() => {
    const sequence = ++liveSeq.current
    const timer = window.setTimeout(async () => {
      try {
        const values = { ...SAMPLES, ...samples }
        const history = [
          [values['request.submittedAt'], values['requester.name'], 'SUBMITTED', `${values['form.name']} submitted`],
          [values['request.submittedAt'], values['level.name'], 'TASK_ASSIGNED', `Assigned to ${values['task.assignee']}`],
          [values['task.dueAt'], values['action.actor'], values['action.name'], values['action.comment']],
        ]
        const email = await wf2Service.previewDraftTemplate(config, fieldSamples(), history)
        if (sequence === liveSeq.current) setLive({ pending: false, email, error: null })
      } catch (error) {
        if (sequence === liveSeq.current) setLive({ pending: false, email: null, error: describeWf2Failure(error) })
      }
    }, 250)
    return () => window.clearTimeout(timer)
  }, [config, fieldSamples, samples])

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
          <div className="zrv-wf2-tplformpick">
            <span className="zrv-wf2-tplformpick__icon" aria-hidden="true"><OrvexaIcon name="database" /></span>
            <div className="zrv-wf2-tplformpick__text">
              <b>Data mapping</b>
              <small>{selectedFormId ? 'Columns from this form’s published mapping' : 'Choose a form to see its mapped columns'}</small>
            </div>
            <SearchSelect
              className="zrv-wf2-tplformpick__select"
              ariaLabel="Form data mapping"
              placeholder="No form (sample columns)"
              value={selectedFormId}
              disabled={readOnly}
              options={[
                { value: '', label: 'No form (sample columns)' },
                ...(forms.data?.items ?? [])
                  .filter((form) => form.publishedMappingNo !== null)
                  .map((form) => ({ value: form.formId, label: `${form.formName} (${form.formCode})` })),
              ]}
              onChange={setSelectedFormId}
            />
          </div>
          <label className="zrv-wf2-tplfield">
            <span>Subject</span>
            <input
              ref={subjectRef}
              className="ux-input"
              dir={language === 'ar' ? 'rtl' : 'ltr'}
              maxLength={300}
              value={config.subject[language] ?? ''}
              disabled={readOnly}
              onFocus={() => { focused.current = 'subject' }}
              onChange={(event) => setText('subject', event.target.value)}
            />
          </label>
          <div className={`zrv-wf2-tplcomposer${readOnly ? ' is-readonly' : ''}`}>
            {!readOnly && (
              <div className="zrv-wf2-tplpalette" aria-label="Mapped columns">
                {mapping.status === 'loading' && (
                  <>
                    <div className="zrv-wf2-tplpalette__state">
                      <span className="zrv-wf2-picker__spin" />
                      <span>Loading mapped columns…</span>
                    </div>
                    {[0, 1, 2, 3].map((item) => <span key={item} className="zrv-wf2-tplpalette__skeleton" />)}
                  </>
                )}
                {mapping.status === 'error' && (
                  <div className="zrv-wf2-tplpalette__state">
                    <OrvexaIcon name="triangle-alert" className="size-4" />
                    <span>Could not load the mapping. Try again.</span>
                  </div>
                )}
                {mapping.status === 'idle' && (
                  <div className="zrv-wf2-tplpalette__state">
                    <OrvexaIcon name="database" className="size-4" />
                    <span>Choose a data mapping above to see its columns.</span>
                  </div>
                )}
                {mapping.status === 'ready' && !mappedFields.length && (
                  <div className="zrv-wf2-tplpalette__state">
                    <OrvexaIcon name="database" className="size-4" />
                    <span>No published mapping columns for this form.</span>
                  </div>
                )}
                {mapping.status === 'ready' && mappedFields.length > 0 && (
                  <div className="zrv-wf2-tplpalette__group">
                    <span>{forms.data?.items?.find((form) => form.formId === selectedFormId)?.formName ?? 'Mapped'} columns</span>
                    {mappedFields.map((field) => {
                      // The workflow always exposes its Requester as `requester`, even when the
                      // data mapping calls the same column `requestedBy`.
                      const key = field.role === 'REQUESTER' ? 'requester' : field.key
                      const token = `{{field.${key}}}`
                      return (
                        <button
                          key={field.key}
                          type="button"
                          draggable
                          title={`Drag or click to add ${token}`}
                          onDragStart={(event) => { event.dataTransfer.setData('text/plain', token); event.dataTransfer.effectAllowed = 'copy' }}
                          onClick={() => insertToken(token, 'body')}
                        >
                          <OrvexaIcon name="grip-vertical" className="size-3" />
                          <span>{field.label}{field.column && <small>{field.column}</small>}</span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
            <div
              className={`zrv-wf2-msgdrop${dragOver ? ' is-over' : ''}${dropped ? ' is-dropped' : ''}`}
              onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; setDragOver(true) }}
              onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragOver(false) }}
              onDrop={onValueDrop}
            >
              <div className="zrv-wf2-msgdrop__head">
                <span>Message</span>
                <small>{readOnly ? 'Published version — read only' : 'Drag a value here, or click one'}</small>
              </div>
              {!readOnly && (
                <div className="zrv-wf2-common">
                  <button type="button" className="zrv-wf2-common__toggle" aria-expanded={showCommon} onClick={() => setShowCommon((was) => !was)}>
                    <OrvexaIcon name="braces" className="size-3" /> Common values <small>{showCommon ? 'hide' : 'show'}</small>
                  </button>
                  {showCommon && commonValues.map((item) => (
                    <button key={item.name} type="button" className="zrv-wf2-common__chip" title={`Insert {{${item.name}}}`} onClick={() => insertToken(`{{${item.name}}}`, 'body')}>
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
              {readOnly ? (
                <div className="zrv-wf2-tplreadonly" dir={language === 'ar' ? 'rtl' : 'ltr'}>
                  {String(config.body[language] ?? '').split(/\n\s*\n/).map((part, index) => (
                    <p key={index}>{part}</p>
                  ))}
                </div>
              ) : (
                <textarea
                  ref={bodyRef}
                  className="ux-input zrv-wf2-textarea"
                  dir={language === 'ar' ? 'rtl' : 'ltr'}
                  rows={7}
                  maxLength={20000}
                  value={config.body[language] ?? ''}
                  onFocus={() => { focused.current = 'body' }}
                  onChange={(event) => setText('body', event.target.value)}
                />
              )}
              {/* TABLE BUILDER — disabled for now, kept in the source for a later iteration.
              {!readOnly && (
                <div className="zrv-wf2-msgdrop__foot"> ... Add table here ... </div>
              )}
              {tableSetup && <div className="zrv-wf2-tablesetup"> ... size picker ... </div>}
              {config.tables?.length > 0 && <TableEditor ... />}
              */}
            </div>
          </div>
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
            {live.pending && !live.email && <p className="is-empty">Rendering the email…</p>}
            {live.error && <p className="zrv-auth-field-error" role="alert">{live.error.message}</p>}
            {live.email && (
              <>
                <p className="zrv-wf2-tplmail__subject"><b>Subject</b> {live.email.subject}</p>
                <iframe
                  ref={frameRef}
                  title="Live email preview"
                  sandbox="allow-same-origin"
                  scrolling="no"
                  srcDoc={live.email.html}
                  className="zrv-wf2-email__frame zrv-wf2-email__frame--live"
                  style={{ height: frameHeight }}
                  onLoad={() => {
                    const height = frameRef.current?.contentDocument?.body?.scrollHeight
                    if (height) setFrameHeight(Math.max(260, height + 24))
                  }}
                />
              </>
            )}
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
            {can(WF2.TEMPLATES_RUN) && (
              <button type="button" className="btn-secondary" disabled={dirty || readOnly || sendState?.kind === 'pending' || sendState?.kind === 'unknown'} onClick={testSend}>
                <OrvexaIcon name="send" className="size-4" /> {sendState?.kind === 'pending' ? 'Sending…' : 'Send a test to me'}
              </button>
            )}
          </div>
          {dirty && <p className="zrv-wf2-mapside__note">The live preview already shows your changes. Save before sending a test.</p>}
          {sendState && sendState.kind !== 'pending' && <Wf2Feedback feedback={sendState} />}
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
