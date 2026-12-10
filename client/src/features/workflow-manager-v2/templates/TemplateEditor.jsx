import {
  Fragment,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { useResource } from '@/features/security-administration/useAdminData.js'
import ApproverEditor from '../designer/ApproverEditor.jsx'
import FindingsPanel from '../components/FindingsPanel.jsx'
import SearchSelect from '../components/SearchSelect.jsx'
import { WF2, describeWf2Failure } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'
import { loadPublishedMapping } from '../wf2PublishedMapping.js'
import { Wf2Feedback } from '../components/Wf2Ui.jsx'
import {
  DESIGN_THEMES,
  allUnknownPlaceholders,
  buildComponentGroups,
  buildGlobalFormatConfig,
  buildPlaceholderGroups,
  renderLocalEmailPreview,
  replacePlaceholderToken,
  summarizeRecipients,
  usedPlaceholderInfos,
} from './templateBuilderModel.js'

const FIXED_TYPES = ['EMPLOYEE', 'ROLE', 'LOOKUP_LIST']
const LISTS = [
  ['to', 'To'],
  ['cc', 'CC'],
  ['bcc', 'BCC'],
]

// Realistic sample values for the live preview. Sample field values (name=value) override these.
const SAMPLES = Object.freeze({
  'form.name': 'Personnel Requisition',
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
  history:
    '2026-11-25 09:30 | Sample Requester | SUBMITTED | Request submitted\n2026-11-25 10:05 | Sample Approver | APPROVED | Looks good',
  'field.jobTitle': 'HR Officer',
  'field.department': 'Human Resources',
  'field.division': 'IPP BU',
  'field.amount': '45000',
  'field.requester': '2172',
  'field.budget': 'IPP-100',
  'field.candidate': 'Sample Candidate',
  'field.startDate': '2026-12-01',
})

// Common workflow values used to seed initial sample inputs cleanly.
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

const TOKEN = /\{\{\s*([a-zA-Z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)?)\s*\}\}/g

// Dynamic Table Builder Component: lets authors choose rows (1..20), columns (1..6), table styles,
// and assign mapped form fields, workflow variables, or custom text into any cell.
export function TableEditor({
  tables = [],
  onChange,
  readOnly,
  fieldOptions = [],
  onInsertTable,
  activeBody = '',
}) {
  const [hover, setHover] = useState(null)
  const update = (index, changes) =>
    onChange(tables.map((table, i) => (i === index ? { ...table, ...changes } : table)))
  const setCell = (tableIndex, rowIndex, columnIndex, value) =>
    update(tableIndex, {
      rows: tables[tableIndex].rows.map((row, ri) =>
        ri === rowIndex ? row.map((cell, ci) => (ci === columnIndex ? value : cell)) : row,
      ),
    })
  const appendTokenToCell = (tableIndex, rowIndex, columnIndex, token) => {
    if (!token) return
    const current = tables[tableIndex].rows[rowIndex][columnIndex] ?? ''
    setCell(tableIndex, rowIndex, columnIndex, current ? `${current} ${token}` : token)
  }
  const setColumns = (index, count) => {
    const table = tables[index]
    const columns = Array.from({ length: count }, (_, i) => table.columns[i] ?? `Heading ${i + 1}`)
    update(index, { columns, rows: table.rows.map((row) => columns.map((_, i) => row[i] ?? '')) })
  }
  const setRows = (index, count) => {
    const table = tables[index]
    const rows = Array.from(
      { length: count },
      (_, i) => table.rows[i] ?? table.columns.map(() => ''),
    )
    update(index, { rows })
  }
  const removeRow = (index, rowIndex) => {
    const table = tables[index]
    if (table.rows.length <= 1) return
    update(index, { rows: table.rows.filter((_, ri) => ri !== rowIndex) })
  }
  const setStyle = (index, key, val) => {
    const table = tables[index]
    update(index, {
      style: {
        stripe: table.style?.stripe !== false,
        bordered: table.style?.bordered === true,
        compact: table.style?.compact === true,
        [key]: val,
      },
    })
  }
  const dropIntoCell = (event, tableIndex, rowIndex, columnIndex) => {
    event.preventDefault()
    const token = event.dataTransfer.getData('text/plain')
    setHover(null)
    appendTokenToCell(tableIndex, rowIndex, columnIndex, token)
  }
  const addDefaultTable = () => {
    const nextIndex = tables.length + 1
    onChange([
      ...tables,
      {
        label: `Table ${nextIndex}`,
        columns: ['Field', 'Details'],
        rows: [
          ['', ''],
          ['', ''],
        ],
        style: { stripe: true, bordered: false, compact: false },
      },
    ])
  }

  return (
    <div className="zrv-wf2-tables">
      {tables.map((table, index) => {
        const tableToken = `{{table.${index + 1}}}`
        const inMessage = activeBody.includes(tableToken) || activeBody.includes('{{lines}}')
        return (
          <div key={index} className="zrv-wf2-tables__item">
            <div className="zrv-wf2-tables__head">
              <span className="zrv-wf2-tables__badge">Table {index + 1}</span>
              <input
                className="ux-input"
                aria-label={`Table ${index + 1} name`}
                placeholder="Table title, e.g. Request details or Cost breakdown"
                maxLength={200}
                value={table.label}
                disabled={readOnly}
                onChange={(event) => update(index, { label: event.target.value })}
              />
              {onInsertTable && !readOnly && (
                <button
                  type="button"
                  className={`btn-secondary zrv-wf2-tplbtn${inMessage ? ' is-on' : ''}`}
                  title={`Insert ${tableToken} into Email Message`}
                  onClick={() => onInsertTable(tableToken)}
                >
                  <OrvexaIcon name={inMessage ? 'check' : 'plus'} className="size-3" />
                  <code>{tableToken}</code>
                </button>
              )}
              {!readOnly && (
                <button
                  type="button"
                  className="zrv-wf2-remove zrv-wf2-remove--icon"
                  aria-label="Remove this table"
                  title="Remove table"
                  onClick={() => onChange(tables.filter((_, i) => i !== index))}
                >
                  <OrvexaIcon name="trash-2" className="size-4" />
                </button>
              )}
            </div>

            {!readOnly && (
              <div className="zrv-wf2-tables__counts">
                <label>
                  Columns{' '}
                  <select
                    aria-label={`Table ${index + 1} columns`}
                    value={table.columns.length}
                    onChange={(event) => setColumns(index, Number(event.target.value))}
                  >
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Rows{' '}
                  <select
                    aria-label={`Table ${index + 1} rows`}
                    value={table.rows.length}
                    onChange={(event) => setRows(index, Number(event.target.value))}
                  >
                    {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="zrv-wf2-tables__opt">
                  <input
                    type="checkbox"
                    checked={table.style?.stripe !== false}
                    onChange={(event) => setStyle(index, 'stripe', event.target.checked)}
                  />
                  Striped
                </label>
                <label className="zrv-wf2-tables__opt">
                  <input
                    type="checkbox"
                    checked={table.style?.bordered === true}
                    onChange={(event) => setStyle(index, 'bordered', event.target.checked)}
                  />
                  Bordered
                </label>
                <label className="zrv-wf2-tables__opt">
                  <input
                    type="checkbox"
                    checked={table.style?.compact === true}
                    onChange={(event) => setStyle(index, 'compact', event.target.checked)}
                  />
                  Compact
                </label>
              </div>
            )}

            <div
              className="zrv-wf2-tables__sheet zrv-wf2-tables__sheet--dynamic"
              style={{
                gridTemplateColumns: `28px repeat(${table.columns.length}, minmax(135px, 1fr))${
                  !readOnly && table.rows.length > 1 ? ' 28px' : ''
                }`,
              }}
            >
              <span className="zrv-wf2-tables__corner">#</span>
              {table.columns.map((column, columnIndex) => (
                <input
                  key={`h${columnIndex}`}
                  className="is-head"
                  aria-label={`Heading ${columnIndex + 1}`}
                  placeholder={`Heading ${columnIndex + 1}`}
                  value={column}
                  disabled={readOnly}
                  onChange={(event) =>
                    update(index, {
                      columns: table.columns.map((value, ci) =>
                        ci === columnIndex ? event.target.value : value,
                      ),
                    })
                  }
                />
              ))}
              {!readOnly && table.rows.length > 1 && (
                <span className="zrv-wf2-tables__corner" aria-hidden="true" />
              )}

              {table.rows.map((row, rowIndex) => (
                <Fragment key={rowIndex}>
                  <span className="zrv-wf2-tables__rowno">{rowIndex + 1}</span>
                  {table.columns.map((_, columnIndex) => {
                    const key = `${index}-${rowIndex}-${columnIndex}`
                    const cellVal = row[columnIndex] ?? ''
                    return (
                      <div
                        key={key}
                        className={`zrv-wf2-cellwrap${hover === key ? ' is-drop' : ''}`}
                        onDragOver={(event) => {
                          if (readOnly) return
                          event.preventDefault()
                          event.dataTransfer.dropEffect = 'copy'
                          setHover(key)
                        }}
                        onDragLeave={() => setHover(null)}
                        onDrop={(event) => dropIntoCell(event, index, rowIndex, columnIndex)}
                      >
                        <input
                          aria-label={`Row ${rowIndex + 1}, ${table.columns[columnIndex] || `column ${columnIndex + 1}`}`}
                          placeholder="Text or {{field}}"
                          value={cellVal}
                          disabled={readOnly}
                          onChange={(event) =>
                            setCell(index, rowIndex, columnIndex, event.target.value)
                          }
                        />
                        {!readOnly && fieldOptions.length > 0 && (
                          <select
                            className="zrv-wf2-cellwrap__pick"
                            aria-label={`Select field for Row ${rowIndex + 1}, Column ${columnIndex + 1}`}
                            value=""
                            onChange={(event) => {
                              const picked = event.target.value
                              if (picked) appendTokenToCell(index, rowIndex, columnIndex, picked)
                            }}
                          >
                            <option value="">+ Field…</option>
                            {fieldOptions.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    )
                  })}
                  {!readOnly && table.rows.length > 1 && (
                    <button
                      type="button"
                      className="zrv-wf2-tables__delrow"
                      aria-label={`Delete row ${rowIndex + 1}`}
                      title={`Delete row ${rowIndex + 1}`}
                      onClick={() => removeRow(index, rowIndex)}
                    >
                      <OrvexaIcon name="x" className="size-3" />
                    </button>
                  )}
                </Fragment>
              ))}
            </div>

            {!readOnly && table.rows.length < 20 && (
              <div className="zrv-wf2-tables__foot">
                <button type="button" onClick={() => setRows(index, table.rows.length + 1)}>
                  <OrvexaIcon name="plus" className="size-3" /> Add row
                </button>
                {table.columns.length < 6 && (
                  <button type="button" onClick={() => setColumns(index, table.columns.length + 1)}>
                    <OrvexaIcon name="plus" className="size-3" /> Add column
                  </button>
                )}
              </div>
            )}
          </div>
        )
      })}
      {!readOnly && tables.length < 5 && (
        <button type="button" className="zrv-wf2-rule__addbtn" onClick={addDefaultTable}>
          <span className="zrv-wf2-rule__addicon">
            <OrvexaIcon name="plus" className="size-4" />
          </span>{' '}
          {tables.length === 0 ? 'Add dynamic table' : 'Add another table'}
        </button>
      )}
    </div>
  )
}

function caretAt(event, element) {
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

// Enterprise three-section Email Template Builder: Data Mapping | Configuration & Editor | Live Preview.
export default function TemplateEditor({
  ids,
  eventCode,
  config,
  onChange,
  readOnly,
  vocabulary,
  resolvers,
  roles,
  dirty,
  findings,
  formId,
}) {
  const { can } = usePermissions()
  const [selectedFormId, setSelectedFormId] = useState(formId ?? '')
  const forms = useResource(can(WF2.FORMS_VIEW) ? 'wf2-tpl-forms' : null, (signal) =>
    wf2Service.listForms({ pageSize: 100, status: 'ACTIVE', sortBy: 'FORM_NAME' }, { signal }),
  )
  const mapping = useResource(
    selectedFormId ? `wf2-tpl-mapping:${selectedFormId}` : null,
    // Shared with the page, which starts it as soon as the form is known.
    async () => (await loadPublishedMapping(selectedFormId))?.detail ?? null,
  )

  const [language, setLanguage] = useState('en')
  const [paletteTab, setPaletteTab] = useState('fields')
  const [searchQuery, setSearchQuery] = useState('')
  const [copiedKey, setCopiedKey] = useState('')
  const [draggingToken, setDraggingToken] = useState('')
  const [dropZone, setDropZone] = useState('')
  const [dropped, setDropped] = useState(false)
  const [showCommon, setShowCommon] = useState(false)
  const [showComponents, setShowComponents] = useState(false)
  const [quickVar, setQuickVar] = useState('')
  const [quickComp, setQuickComp] = useState('')
  const [previewWidth, setPreviewWidth] = useState('desktop')
  const [blockImages, setBlockImages] = useState(false)
  const [previewModalOpen, setPreviewModalOpen] = useState(false)
  const [mobileSection, setMobileSection] = useState('editor')
  const [activeTarget, setActiveTarget] = useState('body')
  const [samples, setSamples] = useState(() =>
    Object.fromEntries(FIELD_ITEMS.map(([key]) => [`field.${key}`, SAMPLES[`field.${key}`]])),
  )
  const [live, setLive] = useState({ pending: true, email: null, error: null })
  const [frameHeight, setFrameHeight] = useState(360)
  const [sendState, setSendState] = useState(null)

  const liveSeq = useRef(0)
  const liveRequest = useRef(null)
  const frameRef = useRef(null)
  const subjectRef = useRef(null)
  const bodyRef = useRef(null)
  const mappingSectionRef = useRef(null)
  const editorSectionRef = useRef(null)
  const previewSectionRef = useRef(null)
  const flashTimer = useRef(0)
  const copyTimer = useRef(0)

  const mappedFields = useMemo(() => mapping.data?.config?.fields ?? [], [mapping.data])
  const selectedFormName = useMemo(
    () => forms.data?.items?.find((form) => form.formId === selectedFormId)?.formName ?? '',
    [forms.data, selectedFormId],
  )
  const placeholderGroups = useMemo(
    () =>
      buildPlaceholderGroups({
        mappedFields,
        formName: selectedFormName,
        vocabularyPlaceholders: vocabulary.placeholders,
        eventCode,
        searchQuery,
      }),
    [mappedFields, selectedFormName, vocabulary.placeholders, eventCode, searchQuery],
  )
  const allInsertOptions = useMemo(() => {
    const groups = buildPlaceholderGroups({
      mappedFields,
      formName: selectedFormName,
      vocabularyPlaceholders: vocabulary.placeholders,
      eventCode,
      searchQuery: '',
    })
    return groups.flatMap((group) =>
      group.items.map((item) => ({
        value: item.token,
        label: `${item.label} (${item.token})`,
      })),
    )
  }, [mappedFields, selectedFormName, vocabulary.placeholders, eventCode])

  const componentGroups = useMemo(
    () => buildComponentGroups({ eventCode, searchQuery }),
    [eventCode, searchQuery],
  )
  const allComponentOptions = useMemo(() => {
    const groups = buildComponentGroups({ eventCode, searchQuery: '' })
    return groups.flatMap((group) =>
      group.items.map((item) => ({
        value: item.token,
        label: `${item.label} · ${item.meta} (${item.token})`,
      })),
    )
  }, [eventCode])
  const quickComponentList = useMemo(() => {
    const groups = buildComponentGroups({ eventCode, searchQuery: '' })
    return groups.flatMap((group) => group.items).slice(0, 12)
  }, [eventCode])

  const designConfig = useMemo(
    () => ({
      theme: config.design?.theme || 'zamil-corporate',
      mode: config.design?.mode || 'light',
      width: config.design?.width || '680',
    }),
    [config.design],
  )
  const setDesign = (patch) =>
    onChange({
      ...config,
      design: { ...designConfig, ...patch },
    })

  const commonNames = [
    'form.name',
    'request.reference',
    'requester.name',
    'requester.number',
    'level.name',
    'task.assignee',
    'task.dueAt',
    'action.actor',
    'action.comment',
    'link.task',
    'link.form',
    'history',
  ]
  const commonValues = vocabulary.placeholders.filter(
    (p) => p.events.includes(eventCode) && commonNames.includes(p.name),
  )

  const setText = (part, value) =>
    onChange({
      ...config,
      [part]: { ...config[part], [language]: language === 'ar' && !value ? null : value },
    })

  const flashDrop = () => {
    setDropped(true)
    window.clearTimeout(flashTimer.current)
    flashTimer.current = window.setTimeout(() => setDropped(false), 650)
  }

  const insertToken = (token, part = activeTarget, position = null) => {
    if (!token || readOnly) return
    const isComponent = /^\{\{\s*(?:btn|msg|card|wf|status|ui|table|tx|doc|sec|kpi)\./.test(token)
    const targetPart = !isComponent && part === 'subject' ? 'subject' : 'body'
    const element = targetPart === 'subject' ? subjectRef.current : bodyRef.current
    const current = config[targetPart][language] ?? ''
    const start = position ?? element?.selectionStart ?? current.length
    const end = position ?? element?.selectionEnd ?? current.length
    const before = current.slice(0, start)
    const after = current.slice(end)
    const needsLeadBreak = isComponent && before && !before.endsWith('\n\n')
    const needsTrailBreak = isComponent && after && !after.startsWith('\n\n')
    const inserted =
      (needsLeadBreak ? (before.endsWith('\n') ? '\n' : '\n\n') : '') +
      token +
      (needsTrailBreak ? (after.startsWith('\n') ? '\n' : '\n\n') : '')
    const tableMatch = token.match(/^\{\{\s*table\.([1-5])\s*\}\}$/)
    let nextTables = config.tables ?? []
    if (tableMatch) {
      const needed = Number(tableMatch[1])
      if (nextTables.length < needed) {
        nextTables = [...nextTables]
        while (nextTables.length < needed) {
          nextTables.push({
            label: `Table ${nextTables.length + 1}`,
            columns: ['Field', 'Value'],
            rows: [
              ['Requested by', '{{requester.name}}'],
              ['Department / BU', '{{field.division}}'],
            ],
            style: { stripe: true, bordered: false, compact: false },
          })
        }
      }
    }
    onChange({
      ...config,
      ...(nextTables !== config.tables ? { tables: nextTables } : {}),
      [targetPart]: {
        ...config[targetPart],
        [language]:
          language === 'ar' && !`${before}${inserted}${after}`
            ? null
            : `${before}${inserted}${after}`,
      },
    })
    flashDrop()
    requestAnimationFrame(() => {
      element?.focus()
      element?.setSelectionRange(start + inserted.length, start + inserted.length)
    })
  }

  const copyToken = async (token, key) => {
    try {
      await navigator.clipboard?.writeText(token)
      setCopiedKey(key)
      window.clearTimeout(copyTimer.current)
      copyTimer.current = window.setTimeout(() => setCopiedKey(''), 1400)
    } catch {
      // Clipboard API unavailable in non-secure contexts; falling back cleanly.
    }
  }

  const fixPlaceholder = (wrongName, rightName) => {
    if (!wrongName || !rightName || readOnly) return
    onChange({
      ...config,
      subject: {
        ...config.subject,
        en: replacePlaceholderToken(config.subject.en, wrongName, rightName),
        ar: config.subject.ar
          ? replacePlaceholderToken(config.subject.ar, wrongName, rightName)
          : config.subject.ar,
      },
      body: {
        ...config.body,
        en: replacePlaceholderToken(config.body.en, wrongName, rightName),
        ar: config.body.ar
          ? replacePlaceholderToken(config.body.ar, wrongName, rightName)
          : config.body.ar,
      },
    })
  }

  const handleDrop = (part, event) => {
    event.preventDefault()
    setDropZone('')
    setDraggingToken('')
    const element = part === 'subject' ? subjectRef.current : bodyRef.current
    insertToken(event.dataTransfer.getData('text/plain'), part, caretAt(event, element))
  }

  const fixedResolvers = resolvers.filter((r) => FIXED_TYPES.includes(r.type))
  const contextFor = (list) =>
    config.recipients[list].filter((r) => r.type === 'CONTEXT').map((r) => r.who)
  const fixedFor = (list) => config.recipients[list].filter((r) => r.type !== 'CONTEXT')
  const setRecipients = (list, context, fixed) =>
    onChange({
      ...config,
      recipients: {
        ...config.recipients,
        [list]: [...context.map((who) => ({ type: 'CONTEXT', who })), ...fixed],
      },
    })

  const tableTokenTexts = (config.tables ?? []).flatMap((t) => [
    t.label,
    ...(t.columns ?? []),
    ...(t.rows ?? []).flat(),
  ])
  const usedTokens = [
    ...new Set([
      ...['en', 'ar'].flatMap((lang) =>
        [
          ...String(config.subject[lang] ?? '').matchAll(TOKEN),
          ...String(config.body[lang] ?? '').matchAll(TOKEN),
        ].map((match) => match[1]),
      ),
      ...tableTokenTexts.flatMap((txt) => [...String(txt ?? '').matchAll(TOKEN)].map((m) => m[1])),
    ]),
  ]
  const sampleRows = usedTokens.length
    ? usedTokens
    : ['form.name', 'request.reference', 'requester.name', 'level.name']

  const activeSubject = config.subject[language] ?? ''
  const activeBody = config.body[language] ?? ''
  const activeVariables = useMemo(
    () =>
      usedPlaceholderInfos({
        subject: activeSubject,
        body: activeBody,
        mappedFields,
        vocabularyPlaceholders: vocabulary.placeholders,
        eventCode,
      }),
    [activeSubject, activeBody, mappedFields, vocabulary.placeholders, eventCode],
  )
  const crossLangUnknowns = useMemo(
    () =>
      allUnknownPlaceholders({
        config,
        mappedFields,
        vocabularyPlaceholders: vocabulary.placeholders,
        eventCode,
      }).filter((item) => !activeVariables.some((v) => v.name === item.name)),
    [config, mappedFields, vocabulary.placeholders, eventCode, activeVariables],
  )
  const recipientSummary = useMemo(
    () => summarizeRecipients(config.recipients, vocabulary.contextRecipients),
    [config.recipients, vocabulary.contextRecipients],
  )
  const subjectFindings = findings.filter(
    (item) => item.path.startsWith(`subject.${language}`) || item.path === 'subject',
  )
  const bodyFindings = findings.filter(
    (item) => item.path.startsWith(`body.${language}`) || item.path === 'body',
  )

  const fieldSamples = useCallback(
    () =>
      Object.fromEntries(
        Object.entries(samples)
          .filter(([key]) => key.startsWith('field.'))
          .map(([key, value]) => [key.slice(6), value]),
      ),
    [samples],
  )

  const mergedSamples = useMemo(() => ({ ...SAMPLES, ...samples }), [samples])
  const previewHistory = useMemo(
    () => [
      [
        mergedSamples['request.submittedAt'],
        mergedSamples['requester.name'],
        'SUBMITTED',
        `${mergedSamples['form.name']} submitted`,
      ],
      [
        mergedSamples['request.submittedAt'],
        mergedSamples['level.name'],
        'TASK_ASSIGNED',
        `Assigned to ${mergedSamples['task.assignee']}`,
      ],
      [
        mergedSamples['task.dueAt'],
        mergedSamples['action.actor'],
        mergedSamples['action.name'],
        mergedSamples['action.comment'],
      ],
    ],
    [mergedSamples],
  )
  // The previews follow the design a moment behind typing, so keystrokes stay responsive.
  const previewConfig = useDeferredValue(config)
  // The client-side render (about 750 lines of HTML building) is shown only with images blocked
  // or until the server preview has answered, so it is not built on every keystroke otherwise.
  const localPreviewNeeded = blockImages || !live.email
  const localPreviewEmail = useMemo(
    () =>
      localPreviewNeeded
        ? renderLocalEmailPreview(previewConfig, mergedSamples, fieldSamples(), previewHistory, {
            eventCode,
            blockImages,
          })
        : null,
    [
      localPreviewNeeded,
      previewConfig,
      mergedSamples,
      fieldSamples,
      previewHistory,
      eventCode,
      blockImages,
    ],
  )
  const displayedEmail = blockImages ? localPreviewEmail : (live.email ?? localPreviewEmail)

  const fetchPreview = useCallback(
    async (sequence) => {
      // A newer preview replaces the one still on its way.
      liveRequest.current?.abort()
      const controller = new AbortController()
      liveRequest.current = controller
      try {
        const email = await wf2Service.previewDraftTemplate(
          previewConfig,
          fieldSamples(),
          previewHistory,
          eventCode,
          { signal: controller.signal },
        )
        if (sequence !== liveSeq.current) return
        // An unchanged result keeps the same object, so the preview frame is not reloaded.
        setLive((current) =>
          current.email &&
          !current.pending &&
          !current.error &&
          current.email.html === email.html &&
          current.email.subject === email.subject
            ? current
            : { pending: false, email, error: null },
        )
      } catch (error) {
        if (controller.signal.aborted) return
        if (sequence === liveSeq.current) {
          setLive({ pending: false, email: null, error: describeWf2Failure(error) })
        }
      }
    },
    [previewConfig, fieldSamples, previewHistory, eventCode],
  )

  useEffect(() => {
    const sequence = ++liveSeq.current
    const timer = window.setTimeout(() => fetchPreview(sequence), 500)
    return () => window.clearTimeout(timer)
  }, [fetchPreview])
  useEffect(() => () => liveRequest.current?.abort(), [])

  const triggerPreviewNow = () => {
    const sequence = ++liveSeq.current
    setLive((current) => ({ ...current, pending: true, error: null }))
    fetchPreview(sequence)
    setPreviewModalOpen(true)
  }

  const jumpToSection = (key, ref) => {
    setMobileSection(key)
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const testSend = async () => {
    setSendState({ kind: 'pending' })
    try {
      const result = await wf2Service.testSendTemplate(
        ids.templateId,
        ids.versionId,
        fieldSamples(),
      )
      setSendState({
        kind: 'success',
        message: result.redirectedToTestMailbox
          ? 'Test e-mail sent to the approved test mailbox (TEST environment).'
          : 'Test e-mail sent to your own address.',
        details: [],
      })
    } catch (error) {
      setSendState(describeWf2Failure(error))
    }
  }

  return (
    <div className="zrv-wf2-tplbuilder">
      {/* Accessible section switcher on compact / mobile viewports */}
      <nav className="zrv-wf2-tplnav" aria-label="Email builder sections">
        {[
          ['mapping', 'Data Mapping', 'database', mappingSectionRef],
          ['editor', 'Email Editor', 'pen-line', editorSectionRef],
          ['preview', 'Live Preview', 'eye', previewSectionRef],
        ].map(([key, label, icon, ref]) => (
          <button
            key={key}
            type="button"
            className={mobileSection === key ? 'is-active' : undefined}
            aria-current={mobileSection === key ? 'true' : undefined}
            onClick={() => jumpToSection(key, ref)}
          >
            <OrvexaIcon name={icon} className="size-4" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="zrv-wf2-tplwork">
        {/* LEFT COLUMN: Data Mapping & Email Design Components Panel */}
        <aside
          ref={mappingSectionRef}
          className="zrv-wf2-tplpanel zrv-wf2-tplmap"
          aria-label="Data mapping and components panel"
        >
          <div className="zrv-wf2-cardhead">
            <span className="zrv-wf2-cardhead__icon" data-tone="accent" aria-hidden="true">
              <OrvexaIcon name={paletteTab === 'components' ? 'layout-grid' : 'database'} />
            </span>
            <div className="zrv-wf2-cardhead__text">
              <h2>{paletteTab === 'components' ? 'Email Components' : 'Data Mapping'}</h2>
              <p>
                {paletteTab === 'components'
                  ? 'Buttons, alerts, cards & workflow blocks'
                  : selectedFormName
                    ? `Published columns from ${selectedFormName}`
                    : 'Drag or click variables to insert'}
              </p>
            </div>
          </div>

          <div className="zrv-wf2-tplsubtabs" role="tablist" aria-label="Library sections">
            <button
              type="button"
              role="tab"
              aria-selected={paletteTab === 'fields'}
              className={paletteTab === 'fields' ? 'is-active' : undefined}
              onClick={() => setPaletteTab('fields')}
            >
              <OrvexaIcon name="database" className="size-3" />
              <span>Data Fields</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={paletteTab === 'components'}
              className={paletteTab === 'components' ? 'is-active' : undefined}
              onClick={() => setPaletteTab('components')}
            >
              <OrvexaIcon name="layout-grid" className="size-3" />
              <span>Components</span>
            </button>
          </div>

          <div className="zrv-wf2-tplsearch">
            <OrvexaIcon name="search" className="size-4" />
            <input
              type="search"
              className="ux-input"
              aria-label="Search placeholders"
              placeholder={
                paletteTab === 'components'
                  ? 'Search buttons, alerts, cards…'
                  : 'Search fields or {{variables}}…'
              }
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="zrv-wf2-tplsearch__clear"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
              >
                <OrvexaIcon name="x" className="size-3" />
              </button>
            )}
          </div>

          <div className="zrv-wf2-tplmap__scroll">
            {paletteTab === 'fields' && mapping.status === 'loading' && (
              <div className="zrv-wf2-tplpalette__state" role="status">
                <span className="zrv-wf2-picker__spin" />
                <span>Loading published mapping columns…</span>
              </div>
            )}
            {paletteTab === 'fields' && mapping.status === 'error' && (
              <div className="zrv-wf2-tplpalette__state" role="alert">
                <OrvexaIcon name="triangle-alert" className="size-4" />
                <span>
                  Could not load the selected form’s mapping. System variables remain ready.
                </span>
              </div>
            )}
            {paletteTab === 'fields' &&
              selectedFormId &&
              mapping.status === 'ready' &&
              !mappedFields.length && (
                <div className="zrv-wf2-tplpalette__note">
                  <OrvexaIcon name="info" className="size-4" />
                  <span>No published mapping columns for this form yet.</span>
                </div>
              )}
            {paletteTab === 'fields' && !selectedFormId && (
              <div className="zrv-wf2-tplpalette__note">
                <OrvexaIcon name="info" className="size-4" />
                <span>Select a Data Mapping in Email Configuration to add form columns.</span>
              </div>
            )}

            {(paletteTab === 'components' ? componentGroups : placeholderGroups).length === 0 ? (
              <p className="zrv-wf2-tplmap__empty">
                {paletteTab === 'components'
                  ? `No components match “${searchQuery}”.`
                  : `No variables match “${searchQuery}”.`}
              </p>
            ) : (
              (paletteTab === 'components' ? componentGroups : placeholderGroups).map((group) => (
                <section key={group.id} className="zrv-wf2-tplgroup">
                  <header className="zrv-wf2-tplgroup__head">
                    <span>{group.title}</span>
                    <small>{group.items.length}</small>
                  </header>
                  <ul className="zrv-wf2-tplgroup__list">
                    {group.items.map((item) => {
                      const isDragging = draggingToken === item.token
                      const isCopied = copiedKey === item.id
                      return (
                        <li
                          key={item.id}
                          className={`zrv-wf2-tplvar${item.kind === 'component' ? ' is-component' : ''}${
                            isDragging ? ' is-dragging' : ''
                          }`}
                        >
                          <button
                            type="button"
                            className="zrv-wf2-tplvar__main"
                            draggable={!readOnly}
                            disabled={readOnly}
                            title={readOnly ? item.token : `Click or drag to insert ${item.token}`}
                            onDragStart={(event) => {
                              setDraggingToken(item.token)
                              event.dataTransfer.setData('text/plain', item.token)
                              event.dataTransfer.effectAllowed = 'copy'
                            }}
                            onDragEnd={() => {
                              setDraggingToken('')
                              setDropZone('')
                            }}
                            onClick={() => insertToken(item.token)}
                          >
                            {!readOnly && (
                              <OrvexaIcon
                                name="grip-vertical"
                                className="size-3 zrv-wf2-tplvar__grip"
                              />
                            )}
                            <span className="zrv-wf2-tplvar__text">
                              <strong>{item.label}</strong>
                              <span className="zrv-wf2-tplvar__meta">
                                <code>{item.token}</code>
                                {item.meta && <small>{item.meta}</small>}
                              </span>
                            </span>
                          </button>
                          <button
                            type="button"
                            className={`zrv-wf2-tplvar__copy${isCopied ? ' is-copied' : ''}`}
                            aria-label={`Copy ${item.token}`}
                            title={isCopied ? 'Copied!' : `Copy ${item.token}`}
                            onClick={() => copyToken(item.token, item.id)}
                          >
                            <OrvexaIcon name={isCopied ? 'check' : 'copy'} className="size-3" />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ))
            )}
          </div>
        </aside>

        {/* CENTER COLUMN: Section A (Configuration) + Section B (Email Content Editor) + Recipients */}
        <div ref={editorSectionRef} className="zrv-wf2-tplmain">
          {/* Section A: Email Configuration */}
          <section className="zrv-wf2-tplpanel zrv-wf2-tplconfig" aria-label="Email configuration">
            <div className="zrv-wf2-cardhead">
              <span className="zrv-wf2-cardhead__icon" data-tone="accent" aria-hidden="true">
                <OrvexaIcon name="settings-2" />
              </span>
              <div className="zrv-wf2-cardhead__text">
                <h2>Email Configuration</h2>
                <p>Select language, linked form mapping, and subject line.</p>
              </div>
              <div className="zrv-wf2-tpllangs" role="group" aria-label="Language">
                {[
                  ['en', 'English'],
                  ['ar', 'العربية'],
                ].map(([code, label]) => {
                  const hasContent = Boolean(config.subject[code] || config.body[code])
                  return (
                    <button
                      key={code}
                      type="button"
                      aria-pressed={language === code}
                      onClick={() => setLanguage(code)}
                    >
                      {label}
                      {hasContent && <i className="zrv-wf2-tpllangs__dot" aria-hidden="true" />}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="zrv-wf2-tplconfig__row">
              <div className="zrv-wf2-tplfield">
                <span className="zrv-wf2-tplfield__head">
                  <span>Data Mapping</span>
                  <small>Optional · adds form columns</small>
                </span>
                <SearchSelect
                  className="zrv-wf2-tplformpick__select"
                  ariaLabel="Form data mapping"
                  placeholder="No form (workflow variables only)"
                  value={selectedFormId}
                  disabled={readOnly}
                  options={[
                    { value: '', label: 'No form (workflow variables only)' },
                    ...(forms.data?.items ?? [])
                      .filter((form) => form.publishedMappingNo !== null)
                      .map((form) => ({
                        value: form.formId,
                        label: `${form.formName} (${form.formCode})`,
                      })),
                  ]}
                  onChange={setSelectedFormId}
                />
                <span className="zrv-wf2-tplfield__hint">
                  Choose a published form mapping to unlock its fields in the left panel.
                </span>
              </div>
            </div>

            <div className="zrv-wf2-tpldesignrow" aria-label="Email design theme and layout">
              <label className="zrv-wf2-tplfield">
                <span className="zrv-wf2-tplfield__head">
                  <span>Color Palette</span>
                </span>
                <select
                  className="ux-input"
                  aria-label="Email color palette"
                  disabled={readOnly}
                  value={designConfig.theme}
                  onChange={(event) => setDesign({ theme: event.target.value })}
                >
                  {Object.entries(DESIGN_THEMES).map(([id, theme]) => (
                    <option key={id} value={id}>
                      {theme.name}
                      {id === 'zamil-corporate' ? ' (Default)' : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="zrv-wf2-tplfield">
                <span className="zrv-wf2-tplfield__head">
                  <span>Appearance</span>
                </span>
                <select
                  className="ux-input"
                  aria-label="Email appearance mode"
                  disabled={readOnly}
                  value={designConfig.mode}
                  onChange={(event) => setDesign({ mode: event.target.value })}
                >
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </label>

              <label className="zrv-wf2-tplfield">
                <span className="zrv-wf2-tplfield__head">
                  <span>Email Width</span>
                </span>
                <select
                  className="ux-input"
                  aria-label="Email container width"
                  disabled={readOnly}
                  value={designConfig.width}
                  onChange={(event) => setDesign({ width: event.target.value })}
                >
                  <option value="680">Standard · 680px</option>
                  <option value="800">Wide · 800px</option>
                  <option value="100%">Full width</option>
                </select>
              </label>
            </div>

            <label className="zrv-wf2-check zrv-wf2-tplglobalcheck">
              <input
                type="checkbox"
                checked={config.isGlobal === true}
                disabled={readOnly}
                onChange={(event) =>
                  onChange({
                    ...config,
                    isGlobal: event.target.checked,
                  })
                }
              />
              <span>
                Global Email Standard — apply automatically across all forms for{' '}
                <b>{eventCode || 'this event'}</b>
              </span>
            </label>

            <label className="zrv-wf2-tplfield">
              <span className="zrv-wf2-tplfield__head">
                <span>Email Subject {language === 'en' && <em className="zrv-wf2-req">*</em>}</span>
                <small>{activeSubject.length} / 300</small>
              </span>
              <input
                ref={subjectRef}
                className={`ux-input zrv-wf2-tplsubject${dropZone === 'subject' ? ' is-over' : ''}${
                  subjectFindings.length ? ' is-invalid' : ''
                }`}
                dir={language === 'ar' ? 'rtl' : 'ltr'}
                maxLength={300}
                placeholder={
                  language === 'ar'
                    ? 'مثال: يرجى مراجعة {{form.name}} ({{request.reference}})'
                    : 'e.g. Action required: {{form.name}} ({{request.reference}})'
                }
                value={activeSubject}
                disabled={readOnly}
                onFocus={() => setActiveTarget('subject')}
                onDragOver={(event) => {
                  if (readOnly) return
                  event.preventDefault()
                  event.dataTransfer.dropEffect = 'copy'
                  setDropZone('subject')
                }}
                onDragLeave={() => setDropZone('')}
                onDrop={(event) => handleDrop('subject', event)}
                onChange={(event) => setText('subject', event.target.value)}
              />
              <span className="zrv-wf2-tplfield__hint">
                {subjectFindings[0]?.message ||
                  'Supports dynamic placeholders like {{form.name}} or drag from Data Mapping.'}
              </span>
            </label>
          </section>

          {/* Section B: Email Content Editor */}
          <section className="zrv-wf2-tplpanel zrv-wf2-tplwrite" aria-label="Email content editor">
            <div className="zrv-wf2-cardhead">
              <span className="zrv-wf2-cardhead__icon" data-tone="accent" aria-hidden="true">
                <OrvexaIcon name="pen-line" />
              </span>
              <div className="zrv-wf2-cardhead__text">
                <h2>Message Content</h2>
                <p>
                  Plain text formatted with corporate email layout. Blank lines start paragraphs.
                </p>
              </div>
              <span className="zrv-wf2-tplstats">
                {activeBody.length} chars · {activeVariables.length}{' '}
                {activeVariables.length === 1 ? 'variable' : 'variables'}
              </span>
            </div>

            {!readOnly && (
              <div className="zrv-wf2-tpleditorbar">
                <div className="zrv-wf2-tpleditorbar__left">
                  <button
                    type="button"
                    className={`btn-secondary zrv-wf2-tplbtn${showCommon ? ' is-on' : ''}`}
                    aria-expanded={showCommon}
                    onClick={() => {
                      setShowCommon((was) => !was)
                      setShowComponents(false)
                    }}
                  >
                    <OrvexaIcon name="braces" className="size-4" />
                    Common Values
                    <span className="zrv-wf2-tplbtn__badge">{commonValues.length}</span>
                  </button>
                  <button
                    type="button"
                    className={`btn-secondary zrv-wf2-tplbtn${showComponents ? ' is-on' : ''}`}
                    aria-expanded={showComponents}
                    onClick={() => {
                      setShowComponents((was) => !was)
                      setShowCommon(false)
                    }}
                  >
                    <OrvexaIcon name="layout-grid" className="size-4" />
                    Components
                    <span className="zrv-wf2-tplbtn__badge">{quickComponentList.length}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary zrv-wf2-tplbtn"
                    title="Populate unified Zamil Corporate Design System layout for this event"
                    onClick={() => {
                      onChange(buildGlobalFormatConfig(eventCode, config))
                      flashDrop()
                    }}
                  >
                    <OrvexaIcon name="sparkles" className="size-4" />
                    Use Global Format
                  </button>
                  <div className="zrv-wf2-tplinsertbox">
                    <SearchSelect
                      ariaLabel="Insert Variable"
                      placeholder="Insert Variable…"
                      value={quickVar}
                      disabled={readOnly}
                      options={allInsertOptions}
                      onChange={(token) => {
                        insertToken(token)
                        setQuickVar('')
                      }}
                    />
                  </div>
                  <div className="zrv-wf2-tplinsertbox">
                    <SearchSelect
                      ariaLabel="Insert Component"
                      placeholder="Insert Component…"
                      value={quickComp}
                      disabled={readOnly}
                      options={allComponentOptions}
                      onChange={(token) => {
                        insertToken(token, 'body')
                        setQuickComp('')
                      }}
                    />
                  </div>
                </div>
                <span className="zrv-wf2-tpleditorbar__tip">
                  Target: <b>{activeTarget === 'subject' ? 'Subject' : 'Message'}</b>
                </span>
              </div>
            )}

            {!readOnly && showCommon && (
              <div className="zrv-wf2-common" role="region" aria-label="Common workflow values">
                {commonValues.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    className="zrv-wf2-common__chip"
                    title={`Insert {{${item.name}}}`}
                    onClick={() => insertToken(`{{${item.name}}}`)}
                  >
                    <OrvexaIcon name="plus" className="size-3" />
                    {item.label}
                  </button>
                ))}
              </div>
            )}

            {!readOnly && showComponents && (
              <div className="zrv-wf2-common" role="region" aria-label="Email design components">
                {quickComponentList.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="zrv-wf2-common__chip is-component"
                    title={`Insert ${item.token} — ${item.meta}`}
                    onClick={() => insertToken(item.token, 'body')}
                  >
                    <OrvexaIcon name="plus" className="size-3" />
                    {item.label}
                  </button>
                ))}
              </div>
            )}

            <div
              className={`zrv-wf2-msgdrop${dropZone === 'body' ? ' is-over' : ''}${
                dropped ? ' is-dropped' : ''
              }${bodyFindings.length ? ' is-invalid' : ''}`}
              onDragOver={(event) => {
                if (readOnly) return
                event.preventDefault()
                event.dataTransfer.dropEffect = 'copy'
                setDropZone('body')
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setDropZone('')
              }}
              onDrop={(event) => handleDrop('body', event)}
            >
              {dropZone === 'body' && (
                <div className="zrv-wf2-msgdrop__banner" aria-hidden="true">
                  <OrvexaIcon name="sparkles" className="size-4" />
                  Drop variable here to insert into message
                </div>
              )}

              {readOnly ? (
                <div className="zrv-wf2-tplreadonly" dir={language === 'ar' ? 'rtl' : 'ltr'}>
                  {activeBody ? (
                    activeBody.split(/\n\s*\n/).map((part, index) => <p key={index}>{part}</p>)
                  ) : (
                    <span className="is-empty">No message content for this language.</span>
                  )}
                </div>
              ) : (
                <textarea
                  ref={bodyRef}
                  aria-label="Email message body"
                  className="ux-input zrv-wf2-textarea"
                  dir={language === 'ar' ? 'rtl' : 'ltr'}
                  rows={10}
                  maxLength={20000}
                  placeholder={
                    language === 'ar'
                      ? 'اكتب نص الرسالة هنا. اسحب المتغيرات من لوحة ربط البيانات لإدراجها…'
                      : 'Write your email message here. Drag variables from Data Mapping or use Insert Variable…'
                  }
                  value={activeBody}
                  onFocus={() => setActiveTarget('body')}
                  onChange={(event) => setText('body', event.target.value)}
                />
              )}

              {bodyFindings[0] && (
                <p className="zrv-wf2-tplfield__error" role="alert">
                  {bodyFindings[0].message}
                </p>
              )}

              <div className="zrv-wf2-tpltokens" aria-label="Inserted dynamic variables">
                <span className="zrv-wf2-tpltokens__label">Inserted variables:</span>
                {activeVariables.length === 0 ? (
                  <span className="zrv-wf2-tpltokens__empty">
                    None yet — click or drag a variable to personalize this message.
                  </span>
                ) : (
                  <div className="zrv-wf2-tpltokens__list">
                    {activeVariables.map((item) => (
                      <span
                        key={item.name}
                        className={`zrv-wf2-tpltoken${item.known ? '' : ' is-unknown'}`}
                        title={
                          item.known
                            ? `${item.label} (${item.token})`
                            : item.suggestion
                              ? `${item.token} is not recognized. Click to fix to {{${item.suggestion}}}.`
                              : `${item.token} is not mapped for this event`
                        }
                      >
                        <code>{item.token}</code>
                        <small>{item.known ? item.label : 'Unknown'}</small>
                        {!readOnly && !item.known && item.suggestion && (
                          <button
                            type="button"
                            className="zrv-wf2-tpltoken__fix"
                            onClick={() => fixPlaceholder(item.name, item.suggestion)}
                          >
                            <OrvexaIcon name="wand-2" className="size-3" /> Use{' '}
                            <code>{`{{${item.suggestion}}}`}</code>
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Custom Dynamic Tables */}
          <section className="zrv-wf2-tplpanel" aria-label="Custom data tables">
            <div className="zrv-wf2-cardhead">
              <span className="zrv-wf2-cardhead__icon" data-tone="accent" aria-hidden="true">
                <OrvexaIcon name="table" />
              </span>
              <div className="zrv-wf2-cardhead__text">
                <h2>Dynamic Tables</h2>
                <p>Choose rows &amp; columns and pick which field renders in each cell.</p>
              </div>
              {(config.tables?.length ?? 0) > 0 && !readOnly && (
                <button
                  type="button"
                  className="btn-secondary zrv-wf2-tplbtn"
                  title="Insert all custom tables using {{lines}}"
                  onClick={() => insertToken('{{lines}}', 'body')}
                >
                  <OrvexaIcon name="plus" className="size-3" /> <code>{'{{lines}}'}</code>
                </button>
              )}
            </div>
            <TableEditor
              tables={config.tables ?? []}
              onChange={(tables) => onChange({ ...config, tables })}
              readOnly={readOnly}
              fieldOptions={[
                ...allInsertOptions,
                {
                  value: '{{status.badge}}',
                  label: 'Status: Dynamic workflow pill ({{status.badge}})',
                },
                {
                  value: '{{status.success}}',
                  label: 'Status: Approved — Green ({{status.success}})',
                },
                {
                  value: '{{status.warning}}',
                  label: 'Status: Pending Review — Amber ({{status.warning}})',
                },
                { value: '{{status.error}}', label: 'Status: Rejected — Red ({{status.error}})' },
                { value: '{{status.info}}', label: 'Status: In Review — Blue ({{status.info}})' },
                {
                  value: '{{status.progress}}',
                  label: 'Status: In Progress — Indigo ({{status.progress}})',
                },
                {
                  value: '{{status.neutral}}',
                  label: 'Status: Draft / Closed — Grey ({{status.neutral}})',
                },
              ]}
              onInsertTable={(token) => insertToken(token, 'body')}
              activeBody={activeBody}
            />
          </section>

          {/* Recipients */}
          <section className="zrv-wf2-tplpanel" aria-label="Email recipients">
            <details className="zrv-wf2-tplrecip">
              <summary>
                <span className="zrv-wf2-tplrecip__title">
                  <OrvexaIcon name="users" className="size-4" />
                  <span>Recipients</span>
                  <small>To / CC / BCC and fixed people</small>
                </span>
                <span className="zrv-wf2-tplbtn__badge">{recipientSummary.totalCount}</span>
              </summary>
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
                              onChange={() =>
                                setRecipients(
                                  list,
                                  checked
                                    ? contextFor(list).filter((w) => w !== r.who)
                                    : [...contextFor(list), r.who],
                                  fixedFor(list),
                                )
                              }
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

        {/* RIGHT COLUMN: Section C (Live Preview + Sample Data + Checks) */}
        <aside
          ref={previewSectionRef}
          className="zrv-wf2-tplside"
          aria-label="Live email preview panel"
        >
          <section className="zrv-wf2-tplpanel zrv-wf2-tpllive">
            <div className="zrv-wf2-cardhead">
              <span className="zrv-wf2-cardhead__icon" data-tone="accent" aria-hidden="true">
                <OrvexaIcon name="eye" />
              </span>
              {/* <div className="zrv-wf2-cardhead__text">
                <h2>Live Preview</h2>
                <p>Corporate Zamil Plastics template rendered with sample data.</p>
              </div> */}
              <div className="zrv-wf2-tpllive__tools">
                <button
                  type="button"
                  className={`btn-secondary zrv-wf2-tplbtn${blockImages ? ' is-on' : ''}`}
                  aria-pressed={blockImages}
                  title="Preview email with images blocked"
                  onClick={() => setBlockImages((was) => !was)}
                >
                  <OrvexaIcon name="image-off" className="size-3" /> Images off
                </button>
                <div className="zrv-wf2-tplwidths" role="group" aria-label="Preview width">
                  <button
                    type="button"
                    aria-pressed={previewWidth === 'desktop'}
                    title="Desktop email width"
                    onClick={() => setPreviewWidth('desktop')}
                  >
                    <OrvexaIcon name="monitor" className="size-3" />
                  </button>
                  <button
                    type="button"
                    aria-pressed={previewWidth === 'mobile'}
                    title="Mobile email width (375px)"
                    onClick={() => setPreviewWidth('mobile')}
                  >
                    <OrvexaIcon name="smartphone" className="size-3" />
                  </button>
                </div>
                <button
                  type="button"
                  className="btn-secondary zrv-wf2-tplbtn"
                  onClick={triggerPreviewNow}
                >
                  <OrvexaIcon name="maximize-2" className="size-3" /> Preview
                </button>
              </div>
            </div>

            <div className="zrv-wf2-tplmail">
              {live.error && (
                <p className="zrv-wf2-tpllive__note" role="status">
                  Showing instant client preview ({live.error.message})
                </p>
              )}
              <div className="zrv-wf2-tplenvelope">
                <div className="zrv-wf2-tplenvelope__row">
                  <span>From</span>
                  <strong>Zamil Plastics · Zamil Digitalization</strong>
                </div>
                <div className="zrv-wf2-tplenvelope__row">
                  <span>To</span>
                  <span>
                    {recipientSummary.to}
                    {recipientSummary.cc ? ` · CC: ${recipientSummary.cc}` : ''}
                  </span>
                </div>
                <div className="zrv-wf2-tplenvelope__row is-subject">
                  <span>Subject</span>
                  <strong dir={language === 'ar' ? 'rtl' : 'ltr'}>
                    {displayedEmail.subject || '(No subject)'}
                  </strong>
                </div>
              </div>
              <div
                className={`zrv-wf2-email__viewport${
                  previewWidth === 'mobile' ? ' is-mobile' : ''
                }`}
              >
                <iframe
                  ref={frameRef}
                  title="Live email preview"
                  sandbox="allow-same-origin"
                  scrolling="no"
                  srcDoc={displayedEmail.html}
                  className="zrv-wf2-email__frame zrv-wf2-email__frame--live"
                  style={{ height: frameHeight }}
                  onLoad={() => {
                    const doc = frameRef.current?.contentDocument
                    const height = Math.max(
                      doc?.body?.scrollHeight ?? 0,
                      doc?.documentElement?.scrollHeight ?? 0,
                    )
                    if (height) setFrameHeight(Math.max(400, height + 24))
                  }}
                />
              </div>
            </div>

            <details className="zrv-wf2-tplsamples">
              <summary className="zrv-wf2-tplsamples__head">
                <span>
                  <OrvexaIcon name="sliders" className="size-3" /> Sample Preview Data
                  <span className="zrv-wf2-tplbtn__badge">{sampleRows.length}</span>
                </span>
                <small>Click to customize sample values</small>
              </summary>
              <div className="zrv-wf2-tplsamples__list">
                {sampleRows.map((name) => (
                  <label key={name}>
                    <span title={name}>{name.startsWith('field.') ? name.slice(6) : name}</span>
                    <input
                      value={samples[name] ?? SAMPLES[name] ?? ''}
                      placeholder="Sample value"
                      onChange={(event) =>
                        setSamples((current) => ({ ...current, [name]: event.target.value }))
                      }
                    />
                  </label>
                ))}
              </div>
            </details>

            <div className="zrv-wf2-tpllive__actions">
              {can(WF2.TEMPLATES_RUN) && (
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={
                    dirty ||
                    readOnly ||
                    sendState?.kind === 'pending' ||
                    sendState?.kind === 'unknown'
                  }
                  onClick={testSend}
                >
                  <OrvexaIcon name="send" className="size-4" />{' '}
                  {sendState?.kind === 'pending' ? 'Sending test…' : 'Send test email'}
                </button>
              )}
              {dirty && (
                <span className="zrv-wf2-tpllive__note">
                  Save template changes before sending a test email.
                </span>
              )}
            </div>
            {sendState && sendState.kind !== 'pending' && <Wf2Feedback feedback={sendState} />}
          </section>

          <section className="zrv-wf2-tplpanel" aria-label="Template validation checks">
            <div className="zrv-wf2-cardhead">
              <span
                className="zrv-wf2-cardhead__icon"
                data-tone={findings.some((f) => f.severity === 'ERROR') ? 'warn' : 'good'}
                aria-hidden="true"
              >
                <OrvexaIcon name="shield-check" />
              </span>
              <div className="zrv-wf2-cardhead__text">
                <h2>Template Checks</h2>
                <p>Validates placeholders, syntax, and recipients.</p>
              </div>
            </div>
            {crossLangUnknowns.length > 0 && !readOnly && (
              <div className="zrv-wf2-tpltokens__other">
                <span>Other language issues:</span>
                {crossLangUnknowns.map((item) => (
                  <span key={item.name} className="zrv-wf2-tpltoken is-unknown">
                    <code>{item.token}</code>
                    <small>({item.languages.join(', ').toUpperCase()})</small>
                    {item.suggestion && (
                      <button
                        type="button"
                        className="zrv-wf2-tpltoken__fix"
                        onClick={() => fixPlaceholder(item.name, item.suggestion)}
                      >
                        <OrvexaIcon name="wand-2" className="size-3" /> Use{' '}
                        <code>{`{{${item.suggestion}}}`}</code>
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}
            <FindingsPanel findings={findings} />
          </section>
        </aside>
      </div>

      {previewModalOpen && (
        <div
          className="zrv-wf2-tplmodal"
          role="dialog"
          aria-modal="true"
          aria-label="Full email preview"
          onClick={(event) => {
            if (event.target === event.currentTarget) setPreviewModalOpen(false)
          }}
        >
          <div className="zrv-wf2-tplmodal__dialog">
            <header className="zrv-wf2-tplmodal__head">
              <div>
                <h3>Email Preview</h3>
                <p>Standard Zamil Plastics corporate notification layout</p>
              </div>
              <div className="zrv-wf2-tpllive__tools">
                <div className="zrv-wf2-tplwidths" role="group" aria-label="Modal preview width">
                  <button
                    type="button"
                    aria-pressed={previewWidth === 'desktop'}
                    title="Desktop email width"
                    onClick={() => setPreviewWidth('desktop')}
                  >
                    <OrvexaIcon name="monitor" className="size-3" />
                  </button>
                  <button
                    type="button"
                    aria-pressed={previewWidth === 'mobile'}
                    title="Mobile email width (375px)"
                    onClick={() => setPreviewWidth('mobile')}
                  >
                    <OrvexaIcon name="smartphone" className="size-3" />
                  </button>
                </div>
                <button
                  type="button"
                  className="btn-secondary zrv-wf2-tplbtn"
                  onClick={() => setPreviewModalOpen(false)}
                >
                  <OrvexaIcon name="x" className="size-4" /> Close
                </button>
              </div>
            </header>
            <div className="zrv-wf2-tplmodal__meta">
              <span>
                <b>From:</b> Zamil Plastics · Zamil Digitalization
              </span>
              <span>
                <b>To:</b> {recipientSummary.to}
                {recipientSummary.cc ? ` · CC: ${recipientSummary.cc}` : ''}
              </span>
              <span>
                <b>Subject:</b> {displayedEmail.subject || '(No subject)'}
              </span>
            </div>
            <div
              className={`zrv-wf2-tplmodal__body${previewWidth === 'mobile' ? ' is-mobile' : ''}`}
            >
              <iframe
                title="Full corporate email preview"
                sandbox="allow-same-origin"
                srcDoc={displayedEmail.html}
                className="zrv-wf2-tplmodal__frame"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
