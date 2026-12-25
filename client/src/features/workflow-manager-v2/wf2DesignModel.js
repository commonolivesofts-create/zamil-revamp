// Workflow designer (M3): pure helpers for the guided designer. The server re-validates every
// save (design rules, bound forms, directory, conflicts); these helpers keep the design
// consistent while editing and describe it in business language.
import { localName } from './wf2MappingModel.js'

export const DESIGN_STEPS = Object.freeze([
  {
    key: 'forms',
    label: 'Form',
    hint: 'Which form uses this workflow.',
    guide: [
      'Check the form is listed. It was added for you if you came from the data mapping.',
      'Only values used by this workflow need to be linked. Add more form values here when you need them for rules or approvers.',
    ],
  },
  {
    key: 'levels',
    label: 'Approval',
    hint: 'Each path: when it applies, who approves, and in what order.',
    guide: [
      'Pick a path, then set its condition (or leave it as the default).',
      'Add approval levels in order — the first level acts first.',
      'Drag a path or a level to change the order.',
    ],
  },
  {
    key: 'actions',
    label: 'Rules',
    optional: true,
    hint: 'What approvers can do, and how long they have.',
    guide: [
      'The defaults are fine for most forms.',
      'Set a due time if approvals must not wait too long.',
    ],
  },
  {
    key: 'emails',
    label: 'Emails',
    optional: true,
    hint: 'Which email people get, and when.',
    guide: [
      'Templates made for this form are picked for you.',
      'Change a moment only if you want a different email, or none.',
    ],
  },
  {
    key: 'review',
    label: 'Test and publish',
    hint: 'Try it on a real request, then publish.',
    guide: [
      'Pick a sample request and check who would approve it.',
      'Save, then select Publish. No approval is needed.',
    ],
  },
])

/** The designer steps. Paths and approvers are one step: each path carries its own levels. */
export const designSteps = () => DESIGN_STEPS

export const MODE_LABELS = Object.freeze({
  ANY: 'Any one approver',
  ALL: 'Everyone must approve',
  QUORUM: 'A set number must approve',
})
export const REJECTION_LABELS = Object.freeze({
  FIRST_REJECTION: 'The first rejection rejects the level',
  WHEN_APPROVAL_IMPOSSIBLE: 'Reject only when approval can no longer be reached',
})
export const ACTION_LABELS = Object.freeze({
  APPROVE: 'Approve',
  REJECT: 'Reject',
  RETURN: 'Return for correction',
  FORWARD: 'Forward',
  REASSIGN: 'Reassign',
  RFI: 'Request information',
})
export const EVENT_LABELS = Object.freeze({ SUBMIT: 'Submit', RESUBMIT: 'Resubmit' })

export const TEMPLATE_EVENT_LABELS = Object.freeze({
  SUBMITTED: 'Request submitted',
  TASK_ASSIGNED: 'Task assigned to approvers',
  FYI: 'FYI (information only)',
  REMINDER: 'Reminder',
  ESCALATED: 'Escalation',
  TRANSFERRED: 'Task forwarded or reassigned',
  RFI_REQUESTED: 'Information requested',
  RFI_ANSWERED: 'Information provided',
  APPROVED: 'Request approved (final)',
  REJECTED: 'Request rejected',
  RETURNED: 'Returned for correction',
  CANCELLED: 'Request cancelled',
})

/** When each workflow email is sent, in plain words (Emails step). */
export const TEMPLATE_EVENT_HINTS = Object.freeze({
  SUBMITTED: 'To the requester, when the request is submitted.',
  TASK_ASSIGNED: 'To each approver, when a request waits for them (or their substitute).',
  FYI: 'To people informed at a level; they do not approve.',
  REMINDER: 'To an approver who has not acted by the reminder time.',
  ESCALATED: 'To the escalation contact when a task is overdue.',
  TRANSFERRED: 'To the new holder when a task is forwarded or reassigned.',
  RFI_REQUESTED: 'To the person asked for more information.',
  RFI_ANSWERED: 'To the approver who asked, when the answer arrives.',
  APPROVED: 'To the requester, when the last level approves.',
  REJECTED: 'To the requester, when the request is rejected.',
  RETURNED: 'To the requester, when it is sent back for correction.',
  CANCELLED: 'To the people involved, when the request is cancelled.',
})

export const OPERATOR_LABELS = Object.freeze({
  EQUALS: 'is',
  NOT_EQUALS: 'is not',
  IN: 'is one of',
  NOT_IN: 'is none of',
  CONTAINS: 'contains',
  GREATER_THAN: 'is more than',
  GREATER_OR_EQUAL: 'is at least',
  LESS_THAN: 'is less than',
  LESS_OR_EQUAL: 'is at most',
  IS_EMPTY: 'is empty',
  IS_NOT_EMPTY: 'is filled in',
})
/** Familiar symbols shown beside the plain-language operator in the condition builder. */
export const OPERATOR_SYMBOLS = Object.freeze({
  EQUALS: '=',
  NOT_EQUALS: '≠',
  IN: '∈',
  NOT_IN: '∉',
  CONTAINS: '⊃',
  GREATER_THAN: '>',
  GREATER_OR_EQUAL: '≥',
  LESS_THAN: '<',
  LESS_OR_EQUAL: '≤',
  IS_EMPTY: '—',
  IS_NOT_EMPTY: '✓',
})

export const OPERATORS_BY_TYPE = Object.freeze({
  STRING: ['EQUALS', 'NOT_EQUALS', 'IN', 'NOT_IN', 'CONTAINS', 'IS_EMPTY', 'IS_NOT_EMPTY'],
  NUMBER: [
    'EQUALS',
    'NOT_EQUALS',
    'IN',
    'NOT_IN',
    'GREATER_THAN',
    'GREATER_OR_EQUAL',
    'LESS_THAN',
    'LESS_OR_EQUAL',
    'IS_EMPTY',
    'IS_NOT_EMPTY',
  ],
  DATE: [
    'EQUALS',
    'NOT_EQUALS',
    'GREATER_THAN',
    'GREATER_OR_EQUAL',
    'LESS_THAN',
    'LESS_OR_EQUAL',
    'IS_EMPTY',
    'IS_NOT_EMPTY',
  ],
})
export const MULTI_VALUE = Object.freeze(['IN', 'NOT_IN'])
export const NO_VALUE = Object.freeze(['IS_EMPTY', 'IS_NOT_EMPTY'])

const ORDINAL = [
  '',
  'Direct supervisor',
  "Supervisor's supervisor",
  'Third-line supervisor',
  'Fourth-line supervisor',
  'Fifth-line supervisor',
]

/** "Direct supervisor of Requester", "Finance Manager (role)", ... */
export function describeApprover(rule, fields = [], roles = []) {
  const label = (key) => fields.find((f) => f.key === key)?.label ?? key
  switch (rule.type) {
    case 'EMPLOYEE':
      return rule.displayName
        ? `${rule.displayName} (${rule.employeeNumber})`
        : `Employee ${rule.employeeNumber}`
    case 'ROLE':
      return `${roles.find((r) => r.roleCode === rule.roleCode)?.roleName ?? rule.roleCode} (role)`
    case 'REQUESTER':
      return 'The requester'
    case 'SUPERVISOR':
      return `${ORDINAL[rule.depth] ?? `Supervisor level ${rule.depth}`} of ${label(rule.field)}${rule.optional ? ', if there is one' : ''}`
    case 'EMPLOYEE_FROM_FIELD':
      return `Employee in ${label(rule.field)}`
    case 'LOOKUP_LIST':
      return `Approver list ${rule.lookupType}${rule.lookupCode ? ` (code ${rule.lookupCode})` : ''}`
    default:
      return rule.type
  }
}

/** One-line description of a condition group. */
export function describeCondition(group, fields = []) {
  if (!group) return 'Every other request'
  const label = (key) => fields.find((f) => f.key === key)?.label ?? key
  const part = (rule) => {
    if (rule.rules) return `(${describeCondition(rule, fields)})`
    const op = OPERATOR_LABELS[rule.operator] ?? rule.operator
    if (NO_VALUE.includes(rule.operator)) return `${label(rule.field)} ${op}`
    if (MULTI_VALUE.includes(rule.operator))
      return `${label(rule.field)} ${op} ${(rule.values ?? []).join(', ')}`
    return `${label(rule.field)} ${op} ${rule.value ?? ''}`.trim()
  }
  return group.rules.map(part).join(group.op === 'OR' ? ' or ' : ' and ')
}

export function newLevel(levels, name = 'New level') {
  return {
    id: localName(
      name,
      levels.map((l) => l.id),
    ),
    name,
    mode: 'ANY',
    quorum: null,
    rejectionPolicy: 'FIRST_REJECTION',
    skipIfSameAsPrevious: true,
    excludeRequester: false,
    approvers: [],
    fyi: [],
    actions: ['APPROVE', 'REJECT', 'RFI', 'FORWARD'],
    commentRequired: ['REJECT', 'RETURN', 'FORWARD', 'REASSIGN'],
    sla: { dueHours: null, reminderEveryHours: null, escalateAfterHours: null, escalateTo: null },
  }
}

export function newRoute(config, name = 'New path') {
  const firstField = config.fields[0]
  return {
    id: localName(
      name,
      config.routes.map((r) => r.id),
    ),
    name,
    condition: firstField
      ? { op: 'AND', rules: [{ field: firstField.key, operator: 'EQUALS', value: '' }] }
      : null,
    levels: [newLevel([], 'Level 1')],
  }
}

/** Moves item `index` one place up (-1) or down (+1). */
export function move(list, index, direction) {
  const target = index + direction
  if (target < 0 || target >= list.length) return list
  const next = [...list]
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}

/** Moves one route or approval level to the position where it was dropped. */
export function reorder(list, from, to) {
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to < 0 ||
    from >= list.length ||
    to >= list.length ||
    from === to
  )
    return list
  const next = [...list]
  next.splice(to, 0, next.splice(from, 1)[0])
  return next
}

const usesField = (node, key) => JSON.stringify(node).includes(`"field":"${key}"`)

/** Where a workflow field is used (it cannot be removed while used). */
export function fieldUsage(config, key) {
  return {
    conditions: config.routes.filter((r) => r.condition && usesField(r.condition, key)).length,
    approvers: config.routes.reduce(
      (n, r) =>
        n +
        r.levels.filter((l) => usesField({ a: l.approvers, f: l.fyi, e: l.sla.escalateTo }, key))
          .length,
      0,
    ),
  }
}

export const typesCompatible = (workflowType, formType) =>
  workflowType === formType || (workflowType === 'STRING' && formType === 'NUMBER')

/** Field map suggestion: same key first, then same business role (compatible types only). */
export function suggestFieldMap(fields, formFields) {
  return Object.fromEntries(
    fields
      .map((field) => {
        const fits = (f) => typesCompatible(field.type, f.type)
        const same = formFields.find((f) => f.key === field.key && fits(f))
        const byRole = field.role && formFields.find((f) => f.role === field.role && fits(f))
        return [field.key, (same ?? byRole)?.key]
      })
      .filter(([, target]) => target),
  )
}

/**
 * Links a form and maps only the values already used by this workflow.
 * Returns the design unchanged when the form is already linked.
 */
export function linkForm(design, form, formFields) {
  if (design.bindings.some((b) => b.formId === form.formId)) return design
  // One binding per event the form starts approval on (submit, and resubmit after rejection),
  // so every submission of the form finds this workflow.
  const events = form.triggerEvents?.length ? form.triggerEvents : ['SUBMIT']
  const fieldMap = suggestFieldMap(design.config.fields, formFields)
  const added = events.map((eventCode) => ({
    formId: form.formId,
    formName: form.formName,
    formCode: form.formCode,
    eventCode,
    scopeKey: '*',
    fieldMap: { ...fieldMap },
  }))
  return { ...design, bindings: [...design.bindings, ...added] }
}

/** The bindings grouped by form, in first-appearance order: [{ formId, indices }]. */
export function bindingGroups(bindings) {
  const groups = []
  bindings.forEach((binding, index) => {
    const group = groups.find((g) => g.formId === binding.formId)
    if (group) group.indices.push(index)
    else groups.push({ formId: binding.formId, indices: [index] })
  })
  return groups
}

/** Applies `changes` (field map, organizations) to every binding of one form, so they stay alike. */
export function updateFormBindings(design, formId, changes) {
  return {
    ...design,
    bindings: design.bindings.map((b) => (b.formId === formId ? { ...b, ...changes } : b)),
  }
}

/**
 * Sets the events a form starts this workflow on. The form's first binding is the pattern for the
 * others (same values and organizations). At least one event stays.
 */
export function setFormEvents(design, formId, events) {
  const mine = design.bindings.filter((b) => b.formId === formId)
  if (!mine.length || !events.length) return design
  const pattern = mine[0]
  const kept = design.bindings.filter((b) => b.formId !== formId)
  const at = design.bindings.findIndex((b) => b.formId === formId)
  const rebuilt = events.map(
    (eventCode) =>
      mine.find((b) => b.eventCode === eventCode) ?? { ...pattern, mappingId: null, eventCode },
  )
  const before = kept.filter((b) => design.bindings.indexOf(b) < at)
  const after = kept.filter((b) => design.bindings.indexOf(b) > at)
  return { ...design, bindings: [...before, ...rebuilt, ...after] }
}

/** Adds one published form value and links it in a single-form workflow (all its events). */
export function addFormValue(design, bindingIndex, formField) {
  const { config, bindings } = design
  const formId = bindings[bindingIndex]?.formId
  if (
    !formId ||
    bindings.some((b) => b.formId !== formId) ||
    !['STRING', 'NUMBER', 'DATE'].includes(formField.type)
  )
    return design
  if (Object.values(bindings[bindingIndex].fieldMap).includes(formField.key)) return design
  const key = localName(
    formField.label || formField.key,
    config.fields.map((field) => field.key),
  )
  const role =
    formField.role && !config.fields.some((field) => field.role === formField.role)
      ? formField.role
      : null
  return {
    ...design,
    config: {
      ...config,
      fields: [
        ...config.fields,
        { key, label: formField.label || formField.key, type: formField.type, role },
      ],
    },
    bindings: bindings.map((b) => ({ ...b, fieldMap: { ...b.fieldMap, [key]: formField.key } })),
  }
}

/** The main moments a form usually sends an email for; the others are optional extras. */
export const MAIN_EMAIL_EVENTS = Object.freeze([
  'SUBMITTED',
  'TASK_ASSIGNED',
  'APPROVED',
  'REJECTED',
  'RETURNED',
])

/**
 * Picks an email template for every moment that has none yet: the active template of that moment,
 * a published one first. Moments already chosen (or with no template) are left as they are.
 */
export function autoEmails(config, templates) {
  const emails = { ...(config.emails ?? {}) }
  const ordered = [...templates]
    .filter((x) => x.isActive)
    .sort((x, y) => {
      const pubDiff = Number(Boolean(y.publishedVersionNo)) - Number(Boolean(x.publishedVersionNo))
      if (pubDiff) return pubDiff
      return (
        Number(y.templateCode.startsWith('GLOBAL_')) - Number(x.templateCode.startsWith('GLOBAL_'))
      )
    })
  for (const t of ordered) {
    if (!emails[t.eventCode]) emails[t.eventCode] = t.templateCode
  }
  return { ...config, emails, emailOverrides: config.emailOverrides ?? [] }
}

/** Which designer step a server finding path belongs to. */
export function designStepOf(path) {
  if (path.startsWith('fields') || path.startsWith('bindings')) return 'forms'
  if (/^routes\[\d+\]\.levels\[\d+\]\.(actions|commentRequired|sla)/.test(path)) return 'actions'
  if (path.startsWith('emails')) return 'emails'
  if (/^routes\[\d+\]\.levels/.test(path)) return 'levels'
  if (path.startsWith('routes') || path.startsWith('noMatch')) return 'routes'
  return 'review'
}

/** The route containing a finding, if its server path refers to one. */
export function findingRouteIndex(path) {
  const match = /^routes\[(\d+)\]/.exec(path)
  return match ? Number(match[1]) : null
}

export function designFindingsByStep(findings) {
  // Paths is folded into the Approval step, but its findings still need a bucket so they are
  // counted (and shown merged into Approval) instead of being lost or crashing the caller.
  const keys = [...new Set([...DESIGN_STEPS.map((s) => s.key), 'routes'])]
  const out = Object.fromEntries(keys.map((key) => [key, { errors: 0, warnings: 0 }]))
  for (const f of findings) {
    const bucket = out[designStepOf(f.path)] ?? out.levels
    bucket[f.severity === 'ERROR' ? 'errors' : 'warnings'] += 1
  }
  return out
}

/** Approver rule defaults for a resolver type. */
export function newApprover(type, fields) {
  const requester = fields.find((f) => f.role === 'REQUESTER')?.key ?? fields[0]?.key ?? ''
  switch (type) {
    case 'EMPLOYEE':
      return { type, employeeNumber: '', displayName: '' }
    case 'ROLE':
      return { type, roleCode: '' }
    case 'SUPERVISOR':
      return { type, depth: 1, field: requester }
    case 'EMPLOYEE_FROM_FIELD':
      return { type, field: requester }
    case 'LOOKUP_LIST':
      return { type, lookupType: '', lookupCode: '' }
    default:
      return { type: 'REQUESTER' }
  }
}

/** Parses "key=value" lines into sample field values for preview / test-send. */
export function parseSampleFields(text) {
  return Object.fromEntries(
    String(text)
      .split(/\r?\n/)
      .map((line) => line.match(/^\s*([a-z][a-zA-Z0-9]{0,39})\s*=\s*(.*)$/))
      .filter(Boolean)
      .map(([, key, value]) => [key, value.trim().slice(0, 500)]),
  )
}

/** "AAP BU, 45000" → ['AAP BU', 45000] (numbers only for a NUMBER field); empty parts dropped. */
export const parseValues = (text, numeric) =>
  text
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
    .map((v) => (numeric && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v))
