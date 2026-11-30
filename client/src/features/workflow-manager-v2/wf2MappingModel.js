// Form data mapping (M2): pure helpers for the guided mapping editor. The server is the
// authority (it validates every save against the live Oracle dictionary); these helpers keep the
// editor's config consistent while the user works (e.g. removing a related record also removes
// the records linked from it and their fields).

// The mapping steps in plain words: what the step is about (`hint`) and what to do (`guide`).
export const STEPS = Object.freeze([
  {
    key: 'record',
    label: 'Find the record',
    hint: 'Where is one request of this form stored?',
    guide: [
      'Pick the table or view that stores this form — the best match is suggested for you.',
      'Tick the column that identifies each request, usually its ID.',
    ],
  },
  {
    key: 'related',
    label: 'Linked info',
    optional: true,
    hint: 'Extra details stored in another table, such as the employee or department.',
    guide: ['Skip this step if everything you need is already in the record.', 'Otherwise add a link and say which columns match.'],
  },
  {
    key: 'lines',
    label: 'Repeating rows',
    optional: true,
    hint: 'Rows that belong to one request, such as items or trainees.',
    guide: ['Most forms have none — skip this step.', 'Only available in Advanced mode.'],
  },
  {
    key: 'fields',
    label: 'Pick the values',
    hint: 'Which values do approvals and emails need?',
    guide: [
      'Tick each value the workflow needs and give it a clear name.',
      'Mark the requester’s employee number with the Requester role.',
    ],
  },
  {
    key: 'status',
    label: 'Status values',
    hint: 'How does the form store In approval, Approved and Rejected?',
    guide: ['Pick the status column.', 'Choose the stored value for each outcome.'],
  },
  {
    key: 'preview',
    label: 'Test it',
    hint: 'Try it on a real request before publishing.',
    guide: ['Enter the ID of a real request and check the values look right.'],
  },
])

export const ROLE_LABELS = Object.freeze({
  REQUESTER: 'Requester (employee number)',
  RECORD_REFERENCE: 'Record reference',
  REQUEST_DATE: 'Request date',
  TITLE: 'Request title',
  DEPARTMENT: 'Department',
  DIVISION: 'Division',
  ORGANIZATION: 'Organization',
  AMOUNT: 'Amount',
})

export const OUTCOME_LABELS = Object.freeze({
  DRAFT: 'Draft (not submitted)',
  IN_PROCESS: 'In approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  RETURNED: 'Returned for correction',
  CANCELLED: 'Cancelled',
})
export const REQUIRED_OUTCOMES = Object.freeze(['IN_PROCESS', 'APPROVED', 'REJECTED'])

export const TYPE_LABELS = Object.freeze({ STRING: 'Text', NUMBER: 'Number', DATE: 'Date' })

export function emptyConfig() {
  return {
    mode: 'SIMPLE',
    main: { object: '', key: [], keyAttested: false },
    lookups: [],
    lines: [],
    fields: [],
    status: {
      column: '',
      values: { DRAFT: null, IN_PROCESS: null, APPROVED: null, REJECTED: null, RETURNED: null, CANCELLED: null },
    },
    scope: { type: 'NONE' },
  }
}

/** "Requester employee" → "requesterEmployee", unique among `taken`. */
export function localName(label, taken = []) {
  const words = String(label)
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9 ]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  let base = words
    .map((word, index) =>
      index === 0 ? word.toLowerCase() : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
    )
    .join('')
  if (!/^[a-z]/.test(base)) base = `x${base}`
  base = base.slice(0, 36) || 'item'
  const used = new Set(taken)
  if (!used.has(base) && base !== 'main') return base
  for (let n = 2; ; n += 1) if (!used.has(`${base}${n}`)) return `${base}${n}`
}

/** Sources a field can come from: the record, its related records and (Advanced) lines. */
export function sourcesOf(config) {
  return [
    { id: 'main', label: 'Business record', object: config.main.object, kind: 'main' },
    ...config.lookups.map((l) => ({ id: l.id, label: l.label, object: l.object, kind: 'lookup' })),
    ...config.lines.map((l) => ({ id: l.id, label: l.label, object: l.object, kind: 'line' })),
  ]
}

export function objectsOf(config) {
  return [...new Set(sourcesOf(config).map((s) => s.object).filter(Boolean))]
}

/** Ids of a lookup and every lookup linked (directly or through others) from it. */
function dependents(config, id) {
  const out = new Set([id])
  let grew = true
  while (grew) {
    grew = false
    for (const lookup of config.lookups) {
      if (!out.has(lookup.id) && out.has(lookup.parent)) {
        out.add(lookup.id)
        grew = true
      }
    }
  }
  return out
}

function withoutSources(config, ids) {
  const fields = config.fields.filter((f) => !ids.has(f.source))
  const scopeLost = config.scope.type === 'FIELD' && !fields.some((f) => f.key === config.scope.field)
  return { ...config, fields, scope: scopeLost ? { type: 'NONE' } : config.scope }
}

export function removeLookup(config, id) {
  const ids = dependents(config, id)
  return withoutSources({ ...config, lookups: config.lookups.filter((l) => !ids.has(l.id)) }, ids)
}

export function removeLine(config, id) {
  return withoutSources({ ...config, lines: config.lines.filter((l) => l.id !== id) }, new Set([id]))
}

/** Choosing another business record resets what depended on the previous one. */
export function setMainObject(config, object) {
  if (object === config.main.object) return config
  const next = withoutSources(
    { ...config, main: { object, key: [], keyAttested: false } },
    new Set(['main']),
  )
  return { ...next, status: { ...config.status, column: '' } }
}

export function fieldFor(config, source, column) {
  return config.fields.find((f) => f.source === source && f.column === column) ?? null
}

/** Adds a field for a column (default key/label/type) or removes it. */
export function toggleField(config, source, column) {
  const existing = fieldFor(config, source, column.name)
  if (existing) {
    const fields = config.fields.filter((f) => f !== existing)
    const scopeLost = config.scope.type === 'FIELD' && config.scope.field === existing.key
    return { ...config, fields, scope: scopeLost ? { type: 'NONE' } : config.scope }
  }
  const key = localName(column.label, config.fields.map((f) => f.key))
  return {
    ...config,
    fields: [...config.fields, { key, label: column.label.slice(0, 120), source, column: column.name, type: column.type, role: null }],
  }
}

export function updateField(config, key, changes) {
  let fields = config.fields.map((f) => (f.key === key ? { ...f, ...changes } : f))
  // A role belongs to one field: giving it to this field takes it from any other.
  if (changes.role) fields = fields.map((f) => (f.key !== key && f.role === changes.role ? { ...f, role: null } : f))
  return { ...config, fields }
}

/** Which editor step a server finding path belongs to. */
export function stepOf(path) {
  if (path.startsWith('main')) return 'record'
  if (path.startsWith('lookups')) return 'related'
  if (path.startsWith('lines')) return 'lines'
  if (path.startsWith('fields')) return 'fields'
  if (path.startsWith('status') || path.startsWith('scope')) return 'status'
  return 'record'
}

export function findingsByStep(findings) {
  const out = Object.fromEntries(STEPS.map((s) => [s.key, { errors: 0, warnings: 0 }]))
  for (const f of findings) out[stepOf(f.path)][f.severity === 'ERROR' ? 'errors' : 'warnings'] += 1
  return out
}

export const isEditable = (version) => version?.lifecycleState === 'DRAFT'

/** Publication actions offered for a version, given the user's permissions and identity. */
export function publicationActions(version, { can, userId, keys }) {
  if (!version) return []
  // Direct mode (keys.DIRECT, no reviews): an open version is published by whoever may edit it;
  // a version left in review from before is published the same way.
  if (keys.DIRECT) {
    if (['DRAFT', 'REVIEW', 'APPROVED'].includes(version.lifecycleState) && can(keys.DIRECT)) {
      return [{ action: 'publish-now', label: 'Publish', primary: true, confirm: true }]
    }
    if (version.lifecycleState === 'PUBLISHED' && can(keys.CLOSE)) return [{ action: 'retire', label: 'Retire', confirm: true, danger: true }]
    return []
  }
  const independent = version.createdBy !== userId && version.submittedBy !== userId
  const actions = []
  const add = (action, label, permission, extra = {}) => {
    if (can(permission)) actions.push({ action, label, ...extra })
  }
  switch (version.lifecycleState) {
    case 'DRAFT':
      add('submit', 'Submit for review', keys.SUBMIT, { primary: true })
      break
    case 'REVIEW':
      if (version.submittedBy === userId) add('withdraw', 'Withdraw', keys.SUBMIT)
      if (independent) {
        add('approve', 'Approve', keys.APPROVE, { primary: true })
        add('request-changes', 'Request changes', keys.REJECT, { comment: true })
      }
      break
    case 'APPROVED':
      add('publish', 'Publish', keys.RELEASE, { primary: true, confirm: true })
      break
    case 'PUBLISHED':
      add('retire', 'Retire', keys.CLOSE, { confirm: true, danger: true })
      break
    default:
  }
  return actions
}

/** Display of one previewed value. */
export function displayValue(value) {
  if (value === null || value === undefined || value === '') return '—'
  return String(value)
}

// --- matching tables/views to the form ----------------------------------------------------------
const STOP_WORDS = new Set(['FORM', 'FORMS', 'THE', 'AND', 'FOR', 'OF', 'REQUEST', 'REQUESTS', 'NEW', 'ALL'])
const singular = (word) =>
  word.endsWith('IES') ? `${word.slice(0, -3)}Y` : word.endsWith('S') && !word.endsWith('SS') ? word.slice(0, -1) : word

/**
 * Words that identify the form's records, from its code and name ("Personal Requisitions" →
 * ["REQUISITION", "PERSONAL"]), longest first. Used to suggest and rank tables and views.
 */
export function formKeywords(form) {
  const words = `${form?.formCode ?? ''} ${form?.formName ?? ''}`
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word))
    .map(singular)
  return [...new Set(words)].sort((a, b) => b.length - a.length || a.localeCompare(b))
}

/** How well a table/view matches the form: { score, matched } (0 = no match). */
export function scoreObject(object, keywords) {
  const name = object.objectName.toUpperCase()
  const comments = (object.comments ?? '').toUpperCase()
  const matched = keywords.filter((word) => name.includes(word) || comments.includes(word))
  const score = matched.reduce((total, word) => total + (name.includes(word) ? word.length * 2 : word.length), 0)
  return { score, matched }
}

/** Objects with their match, best matches first, then by name. */
export function rankObjects(objects, keywords) {
  return objects
    .map((object) => ({ ...object, match: scoreObject(object, keywords) }))
    .sort((a, b) => b.match.score - a.match.score || a.objectName.localeCompare(b.objectName))
}

/** Columns whose business name, Oracle name or type label contains the text. */
export function filterColumns(columns, text) {
  const q = String(text ?? '').trim().toLowerCase()
  if (!q) return columns
  return columns.filter((c) =>
    [c.label, c.name, TYPE_LABELS[c.type] ?? c.dataType].some((part) => String(part ?? '').toLowerCase().includes(q)),
  )
}

// --- live checklist ------------------------------------------------------------------------------
/**
 * What the mapping still needs, checked in the browser as the user edits (the database checks
 * run again on save). Each item: { id, step, label, ok, hint }. Items that do not apply (no
 * related records, no lines, no scope) are left out.
 */
export function liveChecks(config, details = new Map()) {
  const main = details.get(config.main.object)?.data
  const keySet = new Set(config.main.key)
  const enforced = (main?.uniqueKeys ?? []).some((k) => k.columns.length && k.columns.every((c) => keySet.has(c)))
  const roles = new Set(config.fields.map((f) => f.role).filter(Boolean))
  const checks = [
    { id: 'object', step: 'record', label: 'Choose the business record table or view', ok: Boolean(config.main.object) },
    { id: 'key', step: 'record', label: 'Choose the record key', ok: config.main.key.length > 0 },
    {
      id: 'key-confirmed',
      step: 'record',
      label: 'Key identifies one record',
      hint: 'Use a database key, or tick the owner’s confirmation.',
      ok: config.main.key.length > 0 && (enforced || config.main.keyAttested === true),
    },
  ]
  config.lookups.forEach((lookup, index) =>
    checks.push({
      id: `lookup-${lookup.id}`,
      step: 'related',
      label: `Complete related record ${index + 1}${lookup.label ? ` (${lookup.label})` : ''}`,
      ok: Boolean(lookup.object) && lookup.join.length > 0 && lookup.join.every((j) => j.parentColumn && j.column),
    }),
  )
  config.lines.forEach((line, index) =>
    checks.push({
      id: `line-${line.id}`,
      step: 'lines',
      label: `Complete detail lines ${index + 1}${line.label ? ` (${line.label})` : ''}`,
      ok: Boolean(line.object) && line.join.length > 0 && line.join.every((j) => j.parentColumn && j.column),
    }),
  )
  checks.push(
    { id: 'fields', step: 'fields', label: 'Use at least one value', ok: config.fields.length > 0 },
    {
      id: 'requester',
      step: 'fields',
      label: 'Mark the requester',
      hint: 'Give the requester’s employee number the Requester role.',
      ok: roles.has('REQUESTER'),
    },
    {
      id: 'names',
      step: 'fields',
      label: 'Give every value a business name',
      ok: config.fields.length > 0 && config.fields.every((f) => String(f.label ?? '').trim()),
    },
    { id: 'status', step: 'status', label: 'Choose the status column', ok: Boolean(config.status.column) },
    {
      id: 'outcomes',
      step: 'status',
      label: 'Map the In approval, Approved and Rejected values',
      ok: Boolean(config.status.column) && REQUIRED_OUTCOMES.every((o) => String(config.status.values?.[o] ?? '').trim()),
    },
  )
  if (config.scope?.type === 'FIELD') {
    checks.push({ id: 'scope', step: 'status', label: 'Choose the organization field', ok: Boolean(config.scope.field) })
  }
  return checks
}

const valueAt = (config, path) =>
  path
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean)
    .reduce((value, key) => (value == null ? undefined : value[key]), config)

/** True when the part of the mapping a saved finding points at was edited since the save. */
export function changedSinceSave(path, saved, current) {
  if (!path) return false
  return JSON.stringify(valueAt(saved, path)) !== JSON.stringify(valueAt(current, path))
}

/**
 * Database notes (warnings) in plain words, naming the link they belong to, each shown once.
 * Notes never stop publishing. Returns [{ key, step, text }].
 */
export function explainNotes(findings, config) {
  const linkName = (path) => {
    const match = /^(lookups|lines)\[(\d+)\]/.exec(path ?? '')
    if (!match) return null
    const item = config?.[match[1]]?.[Number(match[2])]
    return item?.label || item?.object || null
  }
  const column = (message, fallback) => /one row per ([A-Z0-9_$#]+)/.exec(message ?? '')?.[1] ?? fallback
  const seen = new Set()
  const out = []
  for (const finding of findings) {
    const link = linkName(finding.path)
    const named = link ? `“${link}”: ` : ''
    let text
    switch (finding.code) {
      case 'KEY_ATTESTED':
        text = 'You confirmed the record key yourself, because the database does not enforce it. Nothing to do.'
        break
      case 'LOOKUP_NOT_ENFORCED_UNIQUE':
        text = `${named}the table does not guarantee one row per ${column(finding.message, 'matching column')}. If a request ever matches two rows, it stops with a clear problem instead of guessing. Nothing to do.`
        break
      case 'JOIN_CONVERTS':
        text = `${named}a number is compared with text. This only matters if numbers are stored with leading zeros (such as 02280). Nothing to do otherwise.`
        break
      default:
        text = `${named}${finding.message}`
    }
    if (seen.has(text)) continue
    seen.add(text)
    out.push({ key: `${finding.path}|${finding.code}`, step: stepOf(finding.path ?? ''), text })
  }
  return out
}
