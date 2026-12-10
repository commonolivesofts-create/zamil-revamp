// Pure view-model helpers for the Workflow Email Template Builder.
// Keeps placeholder grouping, component library indexing, search filtering, variable inspection,
// and live Design System preview rendering out of React components.
import {
  DEFAULT_LOGO_URL,
  DESIGN_THEMES,
  designTokens,
  dsActions,
  dsAlert,
  dsAttachment,
  dsBadge,
  dsBlock,
  dsButton,
  dsColumns,
  dsDataTable,
  dsDivider,
  dsGap,
  dsGroup,
  dsKpi,
  dsKv,
  dsList,
  dsMuted,
  dsProgress,
  dsTable,
  dsTd,
  dsText,
  dsTimeline,
  dsTitle,
  dsTr,
  escapeHtml,
  wrapDesignSystemEmail,
} from './emailDesignSystem.js'

const TOKEN_PATTERN = /\{\{\s*([a-zA-Z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)?)\s*\}\}/g
const COMPONENT_PREFIX = /^(?:btn|msg|card|wf|status|ui|table|tx|doc|sec|kpi)\./

const EMPLOYEE_FIELD_HINT =
  /(?:emp|employee|requester|requestedby|dept|department|division|designation|jobtitle|position|title|section)/i

const REQUEST_PLACEHOLDER_PREFIXES = ['form.', 'request.', 'requester.', 'link.form', 'lines']

/** Structured Zamil Email Design System v0.2.0 component groups available inside templates. */
export const DESIGN_COMPONENT_GROUPS = Object.freeze([
  {
    id: 'comp-buttons',
    title: 'Buttons & Actions',
    items: [
      {
        id: 'btn.primary',
        name: 'btn.primary',
        token: '{{btn.primary}}',
        label: 'Primary Button',
        meta: 'Brand CTA',
        category: 'Buttons',
        kind: 'component',
      },
      {
        id: 'btn.secondary',
        name: 'btn.secondary',
        token: '{{btn.secondary}}',
        label: 'Secondary Button',
        meta: 'Outlined CTA',
        category: 'Buttons',
        kind: 'component',
      },
      {
        id: 'btn.approve',
        name: 'btn.approve',
        token: '{{btn.approve}}',
        label: 'Approve Button',
        meta: 'Positive green',
        category: 'Buttons',
        kind: 'component',
        taskOnly: true,
      },
      {
        id: 'btn.reject',
        name: 'btn.reject',
        token: '{{btn.reject}}',
        label: 'Reject Button',
        meta: 'Destructive red',
        category: 'Buttons',
        kind: 'component',
        taskOnly: true,
      },
      {
        id: 'btn.actions',
        name: 'btn.actions',
        token: '{{btn.actions}}',
        label: 'Approve & Reject Group',
        meta: '2-button row',
        category: 'Buttons',
        kind: 'component',
        taskOnly: true,
      },
      {
        id: 'btn.multi',
        name: 'btn.multi',
        token: '{{btn.multi}}',
        label: 'View Request & Open Form',
        meta: '2-button row',
        category: 'Buttons',
        kind: 'component',
      },
      {
        id: 'btn.outline',
        name: 'btn.outline',
        token: '{{btn.outline}}',
        label: 'Outlined Form Link',
        meta: 'Subtle action',
        category: 'Buttons',
        kind: 'component',
      },
      {
        id: 'btn.full',
        name: 'btn.full',
        token: '{{btn.full}}',
        label: 'Full-Width Action Button',
        meta: '100% block',
        category: 'Buttons',
        kind: 'component',
      },
    ],
  },
  {
    id: 'comp-messages',
    title: 'Messages & Alerts',
    items: [
      {
        id: 'msg.info',
        name: 'msg.info',
        token: '{{msg.info}}',
        label: 'Information Notice',
        meta: 'Info box',
        category: 'Messages',
        kind: 'component',
      },
      {
        id: 'msg.success',
        name: 'msg.success',
        token: '{{msg.success}}',
        label: 'Success / Approved Alert',
        meta: 'Green banner',
        category: 'Messages',
        kind: 'component',
      },
      {
        id: 'msg.warning',
        name: 'msg.warning',
        token: '{{msg.warning}}',
        label: 'Warning / Attention Alert',
        meta: 'Amber banner',
        category: 'Messages',
        kind: 'component',
      },
      {
        id: 'msg.error',
        name: 'msg.error',
        token: '{{msg.error}}',
        label: 'Error / Rejection Notice',
        meta: 'Red banner',
        category: 'Messages',
        kind: 'component',
      },
      {
        id: 'msg.reminder',
        name: 'msg.reminder',
        token: '{{msg.reminder}}',
        label: 'Deadline Reminder Box',
        meta: 'Due date alert',
        category: 'Messages',
        kind: 'component',
      },
      {
        id: 'msg.escalation',
        name: 'msg.escalation',
        token: '{{msg.escalation}}',
        label: 'SLA Escalation Alert',
        meta: 'Escalation banner',
        category: 'Messages',
        kind: 'component',
      },
    ],
  },
  {
    id: 'comp-cards',
    title: 'Information & Cards',
    items: [
      {
        id: 'card.request',
        name: 'card.request',
        token: '{{card.request}}',
        label: 'Request Summary Card',
        meta: 'KV table',
        category: 'Cards',
        kind: 'component',
      },
      {
        id: 'card.requester',
        name: 'card.requester',
        token: '{{card.requester}}',
        label: 'Requester Information Card',
        meta: 'Employee KV',
        category: 'Cards',
        kind: 'component',
      },
      {
        id: 'card.stage',
        name: 'card.stage',
        token: '{{card.stage}}',
        label: 'Current Approval Stage',
        meta: 'Stage & badge',
        category: 'Cards',
        kind: 'component',
      },
      {
        id: 'card.remarks',
        name: 'card.remarks',
        token: '{{card.remarks}}',
        label: 'Comments / Remarks Card',
        meta: 'Text panel',
        category: 'Cards',
        kind: 'component',
      },
      {
        id: 'card.highlight',
        name: 'card.highlight',
        token: '{{card.highlight}}',
        label: 'Highlighted Brand Card',
        meta: 'Accent border',
        category: 'Cards',
        kind: 'component',
      },
      {
        id: 'card.quote',
        name: 'card.quote',
        token: '{{card.quote}}',
        label: 'Quoted Instruction Block',
        meta: 'Callout quote',
        category: 'Cards',
        kind: 'component',
      },
    ],
  },
  {
    id: 'comp-workflow',
    title: 'Workflow, Status & Layout',
    items: [
      {
        id: 'wf.timeline',
        name: 'wf.timeline',
        token: '{{wf.timeline}}',
        label: 'Approval Hierarchy Timeline',
        meta: 'Multi-step list',
        category: 'Workflow',
        kind: 'component',
      },
      {
        id: 'wf.progress',
        name: 'wf.progress',
        token: '{{wf.progress}}',
        label: 'Workflow Progress Bar',
        meta: 'Percent indicator',
        category: 'Workflow',
        kind: 'component',
      },
      {
        id: 'wf.kpi',
        name: 'wf.kpi',
        token: '{{wf.kpi}}',
        label: 'Reference & Stage KPIs',
        meta: '2-card metric',
        category: 'Workflow',
        kind: 'component',
      },
      {
        id: 'status.badge',
        name: 'status.badge',
        token: '{{status.badge}}',
        label: 'Semantic Status Badge',
        meta: 'Inline pill',
        category: 'Status',
        kind: 'component',
      },
      {
        id: 'ui.divider',
        name: 'ui.divider',
        token: '{{ui.divider}}',
        label: 'Section Divider Line',
        meta: 'Hairline rule',
        category: 'Layout',
        kind: 'component',
      },
      {
        id: 'ui.signature',
        name: 'ui.signature',
        token: '{{ui.signature}}',
        label: 'Corporate Signature Block',
        meta: 'Closing sign-off',
        category: 'Layout',
        kind: 'component',
      },
    ],
  },
  {
    id: 'comp-tables',
    title: 'Custom Tables',
    items: [
      {
        id: 'table.1',
        name: 'table.1',
        token: '{{table.1}}',
        label: 'Custom Table 1',
        meta: 'Configurable grid',
        category: 'Tables',
        kind: 'component',
      },
      {
        id: 'table.2',
        name: 'table.2',
        token: '{{table.2}}',
        label: 'Custom Table 2',
        meta: 'Configurable grid',
        category: 'Tables',
        kind: 'component',
      },
      {
        id: 'lines',
        name: 'lines',
        token: '{{lines}}',
        label: 'All Tables & Detail Lines',
        meta: 'Renders all tables',
        category: 'Tables',
        kind: 'component',
      },
    ],
  },
  {
    id: 'comp-typography',
    title: 'Typography & Content',
    items: [
      {
        id: 'tx.heading',
        name: 'tx.heading',
        token: '{{tx.heading}}',
        label: 'Section Heading',
        meta: 'Title typography',
        category: 'Typography',
        kind: 'component',
      },
      {
        id: 'tx.subtitle',
        name: 'tx.subtitle',
        token: '{{tx.subtitle}}',
        label: 'Context Subtitle',
        meta: 'Muted subheading',
        category: 'Typography',
        kind: 'component',
      },
      {
        id: 'tx.greeting',
        name: 'tx.greeting',
        token: '{{tx.greeting}}',
        label: 'Personalized Greeting',
        meta: 'Dear Recipient,',
        category: 'Typography',
        kind: 'component',
      },
      {
        id: 'tx.highlight',
        name: 'tx.highlight',
        token: '{{tx.highlight}}',
        label: 'Highlighted Callout Box',
        meta: 'Branded note',
        category: 'Typography',
        kind: 'component',
      },
      {
        id: 'tx.muted',
        name: 'tx.muted',
        token: '{{tx.muted}}',
        label: 'Muted Disclaimer Note',
        meta: 'Subtle footnote',
        category: 'Typography',
        kind: 'component',
      },
      {
        id: 'tx.ordered',
        name: 'tx.ordered',
        token: '{{tx.ordered}}',
        label: 'Ordered Action Checklist',
        meta: 'Numbered steps',
        category: 'Typography',
        kind: 'component',
      },
      {
        id: 'tx.list',
        name: 'tx.list',
        token: '{{tx.list}}',
        label: 'Summary Bullet List',
        meta: 'Unordered list',
        category: 'Typography',
        kind: 'component',
      },
    ],
  },
  {
    id: 'comp-status',
    title: 'Status Indicators',
    items: [
      {
        id: 'status.success',
        name: 'status.success',
        token: '{{status.success}}',
        label: 'Approved / Completed Badge',
        meta: 'Green semantic pill',
        category: 'Status',
        kind: 'component',
      },
      {
        id: 'status.warning',
        name: 'status.warning',
        token: '{{status.warning}}',
        label: 'Pending Review Badge',
        meta: 'Amber semantic pill',
        category: 'Status',
        kind: 'component',
      },
      {
        id: 'status.error',
        name: 'status.error',
        token: '{{status.error}}',
        label: 'Rejected / Overdue Badge',
        meta: 'Red semantic pill',
        category: 'Status',
        kind: 'component',
      },
      {
        id: 'status.info',
        name: 'status.info',
        token: '{{status.info}}',
        label: 'In Review / Info Badge',
        meta: 'Blue semantic pill',
        category: 'Status',
        kind: 'component',
      },
      {
        id: 'status.progress',
        name: 'status.progress',
        token: '{{status.progress}}',
        label: 'In Progress Badge',
        meta: 'Indigo semantic pill',
        category: 'Status',
        kind: 'component',
      },
      {
        id: 'status.neutral',
        name: 'status.neutral',
        token: '{{status.neutral}}',
        label: 'Draft / Closed Badge',
        meta: 'Grey semantic pill',
        category: 'Status',
        kind: 'component',
      },
    ],
  },
  {
    id: 'comp-documents',
    title: 'Documents & Attachments',
    items: [
      {
        id: 'doc.card',
        name: 'doc.card',
        token: '{{doc.card}}',
        label: 'Document Attachment Card',
        meta: 'File card + download',
        category: 'Documents',
        kind: 'component',
      },
      {
        id: 'doc.list',
        name: 'doc.list',
        token: '{{doc.list}}',
        label: 'Attachments List',
        meta: 'Package summary',
        category: 'Documents',
        kind: 'component',
      },
      {
        id: 'doc.reference',
        name: 'doc.reference',
        token: '{{doc.reference}}',
        label: 'Document Reference Summary',
        meta: 'Doc No & ref',
        category: 'Documents',
        kind: 'component',
      },
      {
        id: 'doc.revision',
        name: 'doc.revision',
        token: '{{doc.revision}}',
        label: 'Revision & Update Banner',
        meta: 'Version notice',
        category: 'Documents',
        kind: 'component',
      },
      {
        id: 'doc.meta',
        name: 'doc.meta',
        token: '{{doc.meta}}',
        label: 'File Metadata Table',
        meta: 'Size, version, owner',
        category: 'Documents',
        kind: 'component',
      },
      {
        id: 'doc.link',
        name: 'doc.link',
        token: '{{doc.link}}',
        label: 'Download Document Button',
        meta: 'Quick file CTA',
        category: 'Documents',
        kind: 'component',
      },
    ],
  },
  {
    id: 'comp-security',
    title: 'Security & Verification',
    items: [
      {
        id: 'sec.otp',
        name: 'sec.otp',
        token: '{{sec.otp}}',
        label: 'One-Time Verification Code',
        meta: '6-digit OTP box',
        category: 'Security',
        kind: 'component',
      },
      {
        id: 'sec.verify',
        name: 'sec.verify',
        token: '{{sec.verify}}',
        label: 'Identity Verification Action',
        meta: 'Alert + Verify CTA',
        category: 'Security',
        kind: 'component',
      },
      {
        id: 'sec.reset',
        name: 'sec.reset',
        token: '{{sec.reset}}',
        label: 'Credential Reset Notice',
        meta: 'Expiry warning + CTA',
        category: 'Security',
        kind: 'component',
      },
      {
        id: 'sec.expiry',
        name: 'sec.expiry',
        token: '{{sec.expiry}}',
        label: 'Token / Link Expiry Notice',
        meta: 'Time-sensitive banner',
        category: 'Security',
        kind: 'component',
      },
      {
        id: 'sec.login',
        name: 'sec.login',
        token: '{{sec.login}}',
        label: 'Portal Sign-In Activity',
        meta: 'Device & timestamp',
        category: 'Security',
        kind: 'component',
      },
      {
        id: 'sec.alert',
        name: 'sec.alert',
        token: '{{sec.alert}}',
        label: 'Unrecognized Activity Alert',
        meta: 'Red security banner',
        category: 'Security',
        kind: 'component',
      },
      {
        id: 'sec.activate',
        name: 'sec.activate',
        token: '{{sec.activate}}',
        label: 'Account Activation Prompt',
        meta: 'Success notice + CTA',
        category: 'Security',
        kind: 'component',
      },
      {
        id: 'sec.access',
        name: 'sec.access',
        token: '{{sec.access}}',
        label: 'Workflow Access Grant',
        meta: 'Role & scope table',
        category: 'Security',
        kind: 'component',
      },
    ],
  },
  {
    id: 'comp-kpi',
    title: 'KPI & Reporting',
    items: [
      {
        id: 'kpi.card',
        name: 'kpi.card',
        token: '{{kpi.card}}',
        label: 'SLA Completion Card',
        meta: 'Single KPI metric',
        category: 'KPI',
        kind: 'component',
      },
      {
        id: 'kpi.group',
        name: 'kpi.group',
        token: '{{kpi.group}}',
        label: 'Completed / Pending / Overdue',
        meta: '3-column KPI row',
        category: 'KPI',
        kind: 'component',
      },
      {
        id: 'kpi.percent',
        name: 'kpi.percent',
        token: '{{kpi.percent}}',
        label: 'Completion Rate (%)',
        meta: 'Benchmark metric',
        category: 'KPI',
        kind: 'component',
      },
      {
        id: 'kpi.target',
        name: 'kpi.target',
        token: '{{kpi.target}}',
        label: 'Actual vs. Target Cards',
        meta: '2-column comparison',
        category: 'KPI',
        kind: 'component',
      },
      {
        id: 'kpi.variance',
        name: 'kpi.variance',
        token: '{{kpi.variance}}',
        label: 'SLA Variance Card',
        meta: '+/- delta metric',
        category: 'KPI',
        kind: 'component',
      },
      {
        id: 'kpi.progress',
        name: 'kpi.progress',
        token: '{{kpi.progress}}',
        label: 'SLA Progress Bar',
        meta: 'Percentage track',
        category: 'KPI',
        kind: 'component',
      },
      {
        id: 'kpi.summary',
        name: 'kpi.summary',
        token: '{{kpi.summary}}',
        label: 'Executive KPI Summary',
        meta: 'Narrative digest box',
        category: 'KPI',
        kind: 'component',
      },
      {
        id: 'kpi.comparison',
        name: 'kpi.comparison',
        token: '{{kpi.comparison}}',
        label: 'Current vs. Target Table',
        meta: 'Tabular SLA scorecard',
        category: 'KPI',
        kind: 'component',
      },
      {
        id: 'kpi.breakdown',
        name: 'kpi.breakdown',
        token: '{{kpi.breakdown}}',
        label: 'Status Share Breakdown',
        meta: 'Count & % share table',
        category: 'KPI',
        kind: 'component',
      },
      {
        id: 'kpi.bars',
        name: 'kpi.bars',
        token: '{{kpi.bars}}',
        label: 'Percentage Distribution Bars',
        meta: 'Multi-bar chart block',
        category: 'KPI',
        kind: 'component',
      },
    ],
  },
])

const TASK_EVENTS = ['TASK_ASSIGNED', 'REMINDER', 'ESCALATED', 'TRANSFERRED', 'FYI']

/** Returns searchable groups of Email Design System components for the active event. */
export function buildComponentGroups({ eventCode = '', searchQuery = '' } = {}) {
  const isTaskEvent = !eventCode || TASK_EVENTS.includes(eventCode)
  const q = String(searchQuery ?? '')
    .trim()
    .toLowerCase()

  return DESIGN_COMPONENT_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (item.taskOnly && !isTaskEvent) return false
      if (!q) return true
      return (
        item.label.toLowerCase().includes(q) ||
        item.token.toLowerCase().includes(q) ||
        item.meta.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      )
    }),
  })).filter((group) => group.items.length > 0)
}

/** Maps a published data-mapping field into its template variable descriptor. */
export function mappingVariableOf(field) {
  const actualKey = field.role === 'REQUESTER' ? 'requester' : field.key
  return {
    id: `field.${field.key}`,
    name: `field.${actualKey}`,
    token: `{{field.${actualKey}}}`,
    label: field.label || actualKey,
    meta: field.column || '',
    kind: 'mapped',
  }
}

/**
 * Organizes published mapping fields and event placeholders into logical, searchable groups.
 * Only actual published mapping columns and active event placeholders are included.
 */
export function buildPlaceholderGroups({
  mappedFields = [],
  formName = '',
  vocabularyPlaceholders = [],
  eventCode = '',
  searchQuery = '',
} = {}) {
  const groups = []

  if (mappedFields.length > 0) {
    const employeeItems = []
    const formItems = []

    for (const field of mappedFields) {
      const item = mappingVariableOf(field)
      const haystack = `${item.label} ${item.name} ${item.meta}`
      if (field.role === 'REQUESTER' || EMPLOYEE_FIELD_HINT.test(haystack)) {
        employeeItems.push(item)
      } else {
        formItems.push(item)
      }
    }

    if (employeeItems.length > 0) {
      groups.push({ id: 'mapped-employee', title: 'Employee Information', items: employeeItems })
    }
    if (formItems.length > 0) {
      groups.push({
        id: 'mapped-request',
        title: formName ? `${formName} Fields` : 'Form Data Fields',
        items: formItems,
      })
    }
  }

  const eventItems = vocabularyPlaceholders.filter(
    (item) => !COMPONENT_PREFIX.test(item.name) && (!eventCode || item.events.includes(eventCode)),
  )

  const requestVars = []
  const workflowVars = []
  for (const item of eventItems) {
    const mapped = {
      id: item.name,
      name: item.name,
      token: `{{${item.name}}}`,
      label: item.label || item.name,
      meta: '',
      kind: 'system',
    }
    if (
      REQUEST_PLACEHOLDER_PREFIXES.some(
        (prefix) => item.name === prefix || item.name.startsWith(prefix),
      )
    ) {
      requestVars.push(mapped)
    } else {
      workflowVars.push(mapped)
    }
  }

  if (requestVars.length > 0) {
    groups.push({ id: 'request-info', title: 'Request Information', items: requestVars })
  }
  if (workflowVars.length > 0) {
    groups.push({ id: 'workflow-info', title: 'Workflow Information', items: workflowVars })
  }

  const query = String(searchQuery ?? '')
    .trim()
    .toLowerCase()
  if (!query) return groups

  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          item.label.toLowerCase().includes(query) ||
          item.token.toLowerCase().includes(query) ||
          item.meta.toLowerCase().includes(query),
      ),
    }))
    .filter((group) => group.items.length > 0)
}

function editDistance(a, b) {
  const m = a.length
  const n = b.length
  const dp = Array.from({ length: n + 1 }, (_, i) => i)
  for (let i = 1; i <= m; i += 1) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= n; j += 1) {
      const next = dp[j]
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1])
      prev = next
    }
  }
  return dp[n]
}

/** Suggests the closest valid placeholder name for a mistyped token, or null. */
export function suggestPlaceholder(name, candidates = []) {
  const target = String(name ?? '').toLowerCase()
  let best = null
  let bestDistance = Infinity
  for (const candidate of candidates) {
    const distance = editDistance(target, candidate.toLowerCase())
    if (distance < bestDistance && distance <= Math.max(3, Math.floor(candidate.length / 3))) {
      bestDistance = distance
      best = candidate
    }
  }
  return best
}

/** Replaces every occurrence of `{{wrongName}}` (allowing inner spacing) with `{{rightName}}`. */
export function replacePlaceholderToken(text, wrongName, rightName) {
  if (!text) return text
  const escaped = String(wrongName ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return String(text).replace(new RegExp(`\\{\\{\\s*${escaped}\\s*\\}\\}`, 'g'), `{{${rightName}}}`)
}

/** Extracts dynamic placeholders present in the active language's subject and message. */
export function usedPlaceholderInfos({
  subject = '',
  body = '',
  mappedFields = [],
  vocabularyPlaceholders = [],
  eventCode = '',
} = {}) {
  const known = new Map()
  for (const field of mappedFields) {
    const item = mappingVariableOf(field)
    known.set(item.name, item.label)
  }
  for (const item of vocabularyPlaceholders) {
    if (!eventCode || item.events.includes(eventCode)) {
      known.set(item.name, item.label || item.name)
    }
  }
  for (const group of DESIGN_COMPONENT_GROUPS) {
    for (const item of group.items) {
      if (!item.taskOnly || !eventCode || TASK_EVENTS.includes(eventCode)) {
        if (!known.has(item.name)) known.set(item.name, item.label)
      }
    }
  }

  const allCandidates = [...known.keys()]
  const seen = new Set()
  const result = []
  for (const text of [subject, body]) {
    for (const match of String(text ?? '').matchAll(TOKEN_PATTERN)) {
      const name = match[1]
      if (seen.has(name)) continue
      seen.add(name)
      const isKnown = known.has(name)
      result.push({
        name,
        token: `{{${name}}}`,
        label: known.get(name) ?? name,
        known: isKnown,
        suggestion: isKnown ? null : suggestPlaceholder(name, allCandidates),
      })
    }
  }
  return result
}

/** Finds all unknown placeholders across both EN and AR (subject and body), with suggestions. */
export function allUnknownPlaceholders({
  config = {},
  mappedFields = [],
  vocabularyPlaceholders = [],
  eventCode = '',
} = {}) {
  const byName = new Map()
  for (const lang of ['en', 'ar']) {
    const items = usedPlaceholderInfos({
      subject: config.subject?.[lang] ?? '',
      body: config.body?.[lang] ?? '',
      mappedFields,
      vocabularyPlaceholders,
      eventCode,
    })
    for (const item of items) {
      if (item.known) continue
      const existing = byName.get(item.name) ?? { ...item, languages: [] }
      if (!existing.languages.includes(lang)) existing.languages.push(lang)
      byName.set(item.name, existing)
    }
  }
  return [...byName.values()]
}

const PREVIEW_EVENT_META = Object.freeze({
  TASK_ASSIGNED: {
    title: 'Approval Request',
    subtitle: 'Your review and decision are required to advance this workflow request.',
    tone: 'warning',
    ctaLabel: 'View request',
    actionRequired: true,
  },
  APPROVED: {
    title: 'Request Approved',
    subtitle: 'All required workflow approvals have been completed.',
    tone: 'success',
    ctaLabel: 'View details',
    actionRequired: false,
  },
  REJECTED: {
    title: 'Request Rejected',
    subtitle: 'This request was declined during the approval review.',
    tone: 'error',
    ctaLabel: 'View details',
    actionRequired: false,
  },
  REMINDER: {
    title: 'Pending Approval Reminder',
    subtitle: 'A workflow approval task assigned to you is awaiting action.',
    tone: 'warning',
    ctaLabel: 'View request',
    actionRequired: true,
  },
  AUTO_APPROVED: {
    title: 'Auto-Approval Notification',
    subtitle: 'This workflow step was automatically approved according to policy rules.',
    tone: 'info',
    ctaLabel: 'View details',
    actionRequired: false,
  },
  SUBMITTED: {
    title: 'Request Submitted Confirmation',
    subtitle: 'Your request has been logged and routed to the approval workflow.',
    tone: 'info',
    ctaLabel: 'View details',
    actionRequired: false,
  },
  TRANSFERRED: {
    title: 'Workflow Forwarded to Next Approver',
    subtitle: 'Responsibility for this approval task has been reassigned for review.',
    tone: 'warning',
    ctaLabel: 'View request',
    actionRequired: true,
  },
  ESCALATED: {
    title: 'Approval Escalation Alert',
    subtitle: 'This request exceeded the response SLA and was escalated for immediate attention.',
    tone: 'warning',
    ctaLabel: 'View request',
    actionRequired: true,
  },
  RETURNED: {
    title: 'Request Returned for Correction',
    subtitle: 'Please update the requested information and resubmit when ready.',
    tone: 'warning',
    ctaLabel: 'View request',
    actionRequired: true,
  },
  CANCELLED: {
    title: 'Request Cancelled',
    subtitle: 'This workflow request has been cancelled and closed.',
    tone: 'error',
    ctaLabel: 'View details',
    actionRequired: false,
  },
  FYI: {
    title: 'Workflow Notification',
    subtitle: 'You have been copied on this workflow update for visibility.',
    tone: 'info',
    ctaLabel: 'View details',
    actionRequired: false,
  },
  RFI_REQUESTED: {
    title: 'Information Request',
    subtitle: 'An approver requested additional clarification before completing review.',
    tone: 'warning',
    ctaLabel: 'View request',
    actionRequired: true,
  },
  RFI_ANSWERED: {
    title: 'Information Response Provided',
    subtitle: 'Requested clarification has been submitted to continue the approval review.',
    tone: 'info',
    ctaLabel: 'View request',
    actionRequired: true,
  },
})

const previewToneFor = (eventCode, statusText = '') => {
  if (eventCode && PREVIEW_EVENT_META[eventCode]) return PREVIEW_EVENT_META[eventCode].tone
  const s = String(statusText ?? '').toLowerCase()
  if (s.includes('auto')) return 'info'
  if (s.includes('approve')) return 'success'
  if (s.includes('reject') || s.includes('cancel') || s.includes('fail')) return 'error'
  if (
    s.includes('pending') ||
    s.includes('approval') ||
    s.includes('review') ||
    s.includes('return')
  ) {
    return 'warning'
  }
  return 'info'
}

export { DESIGN_THEMES }

/** Renders an instant HTML-escaped corporate preview matching the Zamil Email Design System v0.2.0. */
export function renderLocalEmailPreview(
  config = {},
  sampleValues = {},
  fieldValues = {},
  historyRows = [],
  { eventCode = null, logoUrl = DEFAULT_LOGO_URL, blockImages = false } = {},
) {
  const design = config.design ?? {}
  const c = designTokens(design.theme, design.mode)

  const valueOf = (name) => {
    if (name.startsWith('field.')) return String(fieldValues[name.slice(6)] ?? '')
    return String(sampleValues[name] ?? '')
  }
  const resolveText = (text) =>
    String(text ?? '')
      .replace(TOKEN_PATTERN, (_, name) =>
        name === 'lines' || name === 'history' || COMPONENT_PREFIX.test(name) ? '' : valueOf(name),
      )
      .replace(/\s+/g, ' ')
      .trim()

  const meta = (eventCode && PREVIEW_EVENT_META[eventCode]) || {
    title: valueOf('form.name') || 'Workflow Notification',
    subtitle: 'Automated notification from Zamil Digitalization Workflow Manager.',
    tone: previewToneFor(eventCode, valueOf('request.status')),
    ctaLabel: 'View details',
    actionRequired: false,
  }

  const badgeTone = previewToneFor(eventCode, valueOf('request.status'))
  const status = valueOf('request.status') || 'Notification'
  const formName = valueOf('form.name') || 'Workflow Request'
  const reference = valueOf('request.reference') || 'REQ-000123'
  const title = valueOf('request.title') || valueOf('field.jobTitle') || valueOf('field.title')
  const businessUnit =
    valueOf('request.businessUnit') || valueOf('field.division') || valueOf('field.businessUnit')
  const requesterName = valueOf('requester.name')
  const requesterNo = valueOf('requester.number')
  const requesterDisplay =
    requesterName && requesterNo ? `${requesterName} (${requesterNo})` : requesterName
  const level = valueOf('level.name')
  const submittedAt = valueOf('request.submittedAt')
  const remarks =
    valueOf('action.comment') ||
    valueOf('request.remarks') ||
    valueOf('rfi.question') ||
    valueOf('rfi.answer')

  const statusIndicatorSpec = (name) => {
    switch (name) {
      case 'status.success':
        return { tone: 'success', label: 'Approved' }
      case 'status.warning':
        return { tone: 'warning', label: 'Pending Review' }
      case 'status.error':
        return { tone: 'error', label: 'Rejected' }
      case 'status.info':
        return { tone: 'info', label: 'In Review' }
      case 'status.progress':
        return { tone: 'progress', label: 'In Progress' }
      case 'status.neutral':
        return { tone: 'neutral', label: 'Draft / Closed' }
      case 'status.badge':
      default:
        return { tone: badgeTone, label: status }
    }
  }

  const resolveCellText = (raw) =>
    String(raw ?? '').replace(TOKEN_PATTERN, (_, name) =>
      name.startsWith('status.')
        ? statusIndicatorSpec(name).label
        : name === 'lines' || name === 'history' || COMPONENT_PREFIX.test(name)
          ? ''
          : valueOf(name),
    )

  const resolveCellHtml = (raw) => {
    const s = String(raw ?? '')
    let out = ''
    let last = 0
    for (const match of s.matchAll(TOKEN_PATTERN)) {
      out += escapeHtml(s.slice(last, match.index))
      const name = match[1]
      if (name.startsWith('status.')) {
        const spec = statusIndicatorSpec(name)
        out += dsBadge(c, spec.tone, spec.label)
      } else if (name === 'lines' || name === 'history' || COMPONENT_PREFIX.test(name)) {
        out += ''
      } else {
        out += escapeHtml(valueOf(name))
      }
      last = match.index + match[0].length
    }
    out += escapeHtml(s.slice(last))
    return out
  }

  const renderAuthoredTable = (table) =>
    dsDataTable(
      c,
      (table.columns ?? []).map(resolveCellText),
      (table.rows ?? []).map((r) => r.map((v) => resolveCellHtml(v))),
      {
        label: resolveCellText(table.label),
        stripe: table.style?.stripe !== false,
        bordered: table.style?.bordered === true,
        compact: table.style?.compact === true,
      },
    )

  const tableHtml = (label, columns, rows) =>
    dsDataTable(
      c,
      columns,
      rows.map((r) => r.map((v) => escapeHtml(v ?? ''))),
      { label, stripe: true },
    )

  const linesHtml = () => {
    const authored = config.tables ?? []
    if (authored.length > 0) return authored.map(renderAuthoredTable).join('')
    return tableHtml('Detail lines', ['Item', 'Quantity'], [['Sample item', '1']])
  }

  const numberedTableHtml = (index) => {
    const t = config.tables?.[index]
    return t ? renderAuthoredTable(t) : ''
  }

  const summaryRows = [
    ['Request number', escapeHtml(reference)],
    ['Request type', escapeHtml(formName)],
    ['Request title', escapeHtml(title)],
    ['Business unit', escapeHtml(businessUnit)],
    ['Requested by', escapeHtml(requesterDisplay)],
    ['Submitted on', escapeHtml(submittedAt)],
    ['Approval level', escapeHtml(level)],
    ['Status', dsBadge(c, badgeTone, status)],
    ['Remarks', escapeHtml(remarks)],
  ].filter(([, val]) => Boolean(val))

  const renderComponent = (name) => {
    const comment = remarks || `${formName} (${reference})`
    switch (name) {
      case 'btn.primary':
        return dsButton(c, meta.ctaLabel, '#preview', 'primary')
      case 'btn.secondary':
        return dsButton(c, 'View details', '#preview', 'secondary')
      case 'btn.outline':
        return dsButton(c, 'Open form', '#preview', 'outline')
      case 'btn.approve':
        return dsButton(c, 'Approve', '#preview', 'success')
      case 'btn.reject':
        return dsButton(c, 'Reject', '#preview', 'error')
      case 'btn.actions':
        return dsActions(c, [
          ['Approve', '#preview', 'success'],
          ['Reject', '#preview', 'error'],
        ])
      case 'btn.multi':
        return dsActions(c, [
          ['View request', '#preview', 'primary'],
          ['Open form', '#preview', 'secondary'],
        ])
      case 'btn.full':
        return dsButton(c, meta.ctaLabel, '#preview', 'primary', true)
      case 'msg.info':
        return dsAlert(
          c,
          'info',
          'Information',
          `${formName} (${reference}) has an update available in Workflow Manager.`,
        )
      case 'msg.success':
        return dsAlert(
          c,
          'success',
          'Completed',
          `${formName} (${reference}) was approved${valueOf('action.actor') ? ` by ${valueOf('action.actor')}` : ''}.`,
        )
      case 'msg.warning':
        return dsAlert(
          c,
          'warning',
          'Attention required',
          `${formName} (${reference}) is pending action at ${level || 'the current approval stage'}.`,
        )
      case 'msg.error':
        return dsAlert(c, 'error', 'Action / Rejection Notice', comment)
      case 'msg.reminder':
        return dsAlert(
          c,
          'warning',
          `Reminder${valueOf('task.dueAt') ? ` · Due ${valueOf('task.dueAt')}` : ''}`,
          `${formName} (${reference}) is awaiting your decision.`,
        )
      case 'msg.escalation':
        return dsAlert(
          c,
          'warning',
          'Escalation',
          `${formName} (${reference}) exceeded the approval deadline and has been escalated.`,
        )
      case 'card.request':
        return summaryRows.length ? dsGroup(c, 'Request summary', dsKv(c, summaryRows)) : ''
      case 'card.requester':
        return dsGroup(
          c,
          'Requester information',
          dsKv(
            c,
            [
              ['Requested by', escapeHtml(requesterName)],
              ['Employee number', escapeHtml(requesterNo)],
              ['Department / BU', escapeHtml(businessUnit)],
            ].filter(([, v]) => Boolean(v)),
          ),
        )
      case 'card.stage':
        return dsBlock(
          c,
          dsMuted(c, 'Current stage') +
            dsGap(4) +
            dsTitle(c, escapeHtml(level || 'Current approval')) +
            dsGap(8) +
            dsBadge(c, badgeTone, status),
        )
      case 'card.remarks':
        return dsGroup(c, 'Remarks', dsBlock(c, dsText(c, escapeHtml(comment))))
      case 'card.highlight':
        return dsBlock(
          c,
          dsTitle(c, escapeHtml(`${formName} · ${reference}`)) +
            dsGap(6) +
            dsText(c, escapeHtml(meta.subtitle)),
          `border-left:4px solid ${c.primary};background-color:${c.brandLight};`,
        )
      case 'card.quote':
        return dsTable(
          dsTr(
            dsTd(
              dsText(c, escapeHtml(comment), `color:${c.secondaryText};`),
              `border-left:3px solid ${c.strong};padding:10px 16px;background-color:${c.surface2};`,
            ),
          ),
        )
      case 'wf.timeline': {
        const steps = historyRows.length
          ? historyRows.map((row) => [
              String(row[2] || 'Step'),
              `${row[1] ?? ''}${row[0] ? ` · ${row[0]}` : ''}`,
              previewToneFor(null, row[2]),
            ])
          : [
              ['Submitted', requesterDisplay || 'Requester', 'success'],
              [level || 'Approval', valueOf('task.assignee') || 'Approver', badgeTone],
            ]
        return dsTimeline(c, steps)
      }
      case 'wf.progress':
        return dsGroup(
          c,
          'Workflow progress',
          dsProgress(
            c,
            level || formName,
            badgeTone === 'success' ? 100 : badgeTone === 'info' ? 25 : 50,
            badgeTone === 'success' ? 'success' : 'progress',
          ),
        )
      case 'wf.kpi':
        return dsColumns(c, [
          dsKpi(c, 'Reference', reference),
          dsKpi(c, 'Stage', level || 'Workflow', status, badgeTone),
        ])
      case 'status.badge':
      case 'status.success':
      case 'status.warning':
      case 'status.error':
      case 'status.info':
      case 'status.progress':
      case 'status.neutral': {
        const spec = statusIndicatorSpec(name)
        return dsBadge(c, spec.tone, spec.label)
      }
      case 'tx.heading':
        return dsTitle(c, escapeHtml(title || formName || 'Workflow Notification'))
      case 'tx.subtitle':
        return dsMuted(
          c,
          escapeHtml(meta.subtitle || 'Automated workflow notification from Zamil Digitalization.'),
        )
      case 'tx.greeting':
        return dsText(
          c,
          `Dear <strong>${escapeHtml(requesterName || valueOf('level.assignees') || 'Team Member')}</strong>,`,
        )
      case 'tx.highlight':
        return dsBlock(
          c,
          dsText(
            c,
            escapeHtml(
              remarks || 'Please review the workflow details and take any required action.',
            ),
            'margin:0;',
          ),
          `border-left:4px solid ${c.primary};background-color:${c.brandLight};`,
        )
      case 'tx.muted':
        return dsMuted(
          c,
          'This notification was generated automatically by Zamil Digitalization. Please do not reply directly.',
        )
      case 'tx.ordered':
        return dsBlock(
          c,
          dsList(
            c,
            [
              `Review request ${reference} (${formName})`,
              `Verify details submitted by ${requesterDisplay || 'the requester'}`,
              `Complete ${level || 'approval action'} before ${valueOf('task.dueAt') || 'the scheduled due date'}`,
            ],
            true,
          ),
        )
      case 'tx.list':
        return dsBlock(
          c,
          dsList(
            c,
            [
              `Request: ${reference} — ${title || formName}`,
              `Department: ${businessUnit || valueOf('requester.department') || 'Corporate Operations'}`,
              `Status: ${status}`,
            ],
            false,
          ),
        )
      case 'doc.card': {
        const docName =
          valueOf('field.fileName') ||
          valueOf('field.documentName') ||
          `${formName || 'Workflow'}-${reference}.pdf`
        const docNumber = valueOf('field.documentNumber') || `DOC-${reference}`
        const docRevision = valueOf('field.revision') || 'Rev 02'
        const docSize = valueOf('field.fileSize') || '1.4 MB'
        return dsAttachment(c, {
          name: docName,
          meta: `${docNumber} • ${docRevision} • ${docSize}`,
          url: '#preview',
          actionLabel: 'Open document',
        })
      }
      case 'doc.list': {
        const docName =
          valueOf('field.fileName') ||
          valueOf('field.documentName') ||
          `${formName || 'Workflow'}-${reference}.pdf`
        const docSize = valueOf('field.fileSize') || '1.4 MB'
        return dsBlock(
          c,
          dsList(
            c,
            [
              `${docName} (${docSize}) — Primary request package`,
              `Supporting-${reference}.xlsx (420 KB) — Line-item schedule`,
            ],
            false,
          ),
        )
      }
      case 'doc.reference':
        return dsKv(c, [
          ['Document Number', escapeHtml(valueOf('field.documentNumber') || `DOC-${reference}`)],
          ['Reference', escapeHtml(reference)],
          ['Workflow Form', escapeHtml(formName)],
        ])
      case 'doc.revision':
        return dsAlert(
          c,
          'info',
          `Document ${valueOf('field.documentNumber') || `DOC-${reference}`} • ${valueOf('field.revision') || 'Rev 02'}`,
          `Updated on ${submittedAt || valueOf('task.assignedAt') || 'Recently'} by ${requesterName || 'Document Control'}.`,
        )
      case 'doc.meta':
        return dsKv(c, [
          [
            'File Name',
            escapeHtml(
              valueOf('field.fileName') ||
                valueOf('field.documentName') ||
                `${formName || 'Workflow'}-${reference}.pdf`,
            ),
          ],
          ['Version', escapeHtml(valueOf('field.revision') || 'Rev 02')],
          ['File Size', escapeHtml(valueOf('field.fileSize') || '1.4 MB')],
          ['Owner', escapeHtml(requesterName || 'Workflow Owner')],
        ])
      case 'doc.link':
        return dsButton(c, 'Download Document', '#preview', 'secondary')
      case 'sec.otp': {
        const otpCode = valueOf('field.otpCode') || valueOf('field.verificationCode') || '482916'
        const expiryText = valueOf('field.expiryMinutes') || valueOf('task.dueAt') || '15 minutes'
        return dsBlock(
          c,
          `<div style="text-align:center;">
            <div style="font-size:11px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:${c.muted};">One-Time Verification Code</div>
            <div style="margin:10px 0 8px 0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:28px;font-weight:700;letter-spacing:6px;color:${c.heading};">${escapeHtml(otpCode)}</div>
            <div style="font-size:12px;color:${c.muted};">Valid for ${escapeHtml(expiryText)}. Never share this code with anyone.</div>
          </div>`,
          `background-color:${c.surface};border-left:4px solid ${c.primary};`,
        )
      }
      case 'sec.verify':
        return (
          dsAlert(
            c,
            'info',
            'Email & Identity Verification Required',
            'Confirm your corporate account to proceed with protected workflow actions.',
          ) +
          dsGap(12) +
          dsButton(c, 'Verify Account', '#preview', 'primary')
        )
      case 'sec.reset':
        return (
          dsAlert(
            c,
            'warning',
            'Password & Credential Reset',
            `A credential reset was requested for ${requesterName || valueOf('level.assignees') || 'your account'}. Expires in ${valueOf('field.expiryMinutes') || '15 minutes'}.`,
          ) +
          dsGap(12) +
          dsButton(c, 'Reset Credentials', '#preview', 'primary')
        )
      case 'sec.expiry':
        return dsAlert(
          c,
          'warning',
          'Time-Sensitive Authorization Notice',
          `For your security, this verification link or token expires in ${valueOf('field.expiryMinutes') || valueOf('task.dueAt') || '15 minutes'}.`,
        )
      case 'sec.login':
        return dsKv(c, [
          ['Account', escapeHtml(requesterName || valueOf('level.assignees') || 'Corporate User')],
          ['Activity', 'Workflow Portal Sign-In'],
          [
            'Device / Location',
            escapeHtml(valueOf('field.deviceInfo') || 'Corporate Browser • Riyadh, SA'),
          ],
          ['Timestamp', escapeHtml(valueOf('task.assignedAt') || submittedAt || 'Just now')],
        ])
      case 'sec.alert':
        return dsAlert(
          c,
          'error',
          'Security Alert — Unrecognized Activity',
          `If you did not initiate this request on ${valueOf('field.deviceInfo') || 'this device'}, contact Zamil IT Security immediately.`,
        )
      case 'sec.activate':
        return (
          dsAlert(
            c,
            'success',
            'Activate Your Workflow Access',
            'Complete activation to begin reviewing and approving requests in Workflow Manager.',
          ) +
          dsGap(12) +
          dsButton(c, 'Activate Account', '#preview', 'primary')
        )
      case 'sec.access':
        return dsKv(c, [
          ['Access Grant', escapeHtml(level || 'Workflow Reviewer')],
          ['Scope', escapeHtml(businessUnit || 'Zamil Digitalization')],
          ['Granted By', escapeHtml(valueOf('action.actorName') || 'System Administrator')],
        ])
      case 'kpi.card': {
        const targetVal = valueOf('field.targetValue') || '95%'
        const actualVal =
          valueOf('field.actualValue') ||
          valueOf('field.completionRate') ||
          (badgeTone === 'success' ? '100%' : '82%')
        return dsKpi(
          c,
          'SLA Completion Rate',
          actualVal,
          `Target ${targetVal}`,
          badgeTone === 'error' ? 'error' : 'success',
        )
      }
      case 'kpi.group': {
        const completedCount = valueOf('field.completedCount') || '48'
        const pendingCount = valueOf('field.pendingCount') || '12'
        const overdueCount = valueOf('field.overdueCount') || '3'
        return dsColumns(c, [
          dsKpi(c, 'Completed', completedCount, 'On time', 'success'),
          dsKpi(c, 'Pending', pendingCount, 'In queue', 'warning'),
          dsKpi(c, 'Overdue', overdueCount, 'Attention', 'error'),
        ])
      }
      case 'kpi.percent': {
        const ratePercent =
          valueOf('field.completionRate') || (badgeTone === 'success' ? '100%' : '82%')
        const targetVal = valueOf('field.targetValue') || '95%'
        const rateNum = Number(String(ratePercent).replace(/[^0-9.]/g, '')) || 82
        return dsKpi(
          c,
          'Completion Rate',
          ratePercent,
          `SLA benchmark ${targetVal}`,
          rateNum >= 80 ? 'success' : 'warning',
        )
      }
      case 'kpi.target': {
        const targetVal = valueOf('field.targetValue') || '95%'
        const actualVal =
          valueOf('field.actualValue') ||
          valueOf('field.completionRate') ||
          (badgeTone === 'success' ? '100%' : '82%')
        return dsColumns(c, [
          dsKpi(c, 'Actual Performance', actualVal, status, 'info'),
          dsKpi(c, 'Target Threshold', targetVal, 'Policy SLA', 'neutral'),
        ])
      }
      case 'kpi.variance': {
        const targetVal = valueOf('field.targetValue') || '95%'
        const varianceVal = valueOf('field.varianceValue') || '+4.2%'
        return dsKpi(
          c,
          'SLA Variance',
          varianceVal,
          `vs ${targetVal} target`,
          String(varianceVal).startsWith('-') ? 'error' : 'success',
        )
      }
      case 'kpi.progress': {
        const ratePercent =
          valueOf('field.completionRate') || (badgeTone === 'success' ? '100%' : '82%')
        const rateNum = Number(String(ratePercent).replace(/[^0-9.]/g, '')) || 82
        return dsBlock(
          c,
          dsProgress(
            c,
            `Workflow SLA Progress (${rateNum}%)`,
            rateNum,
            rateNum >= 80 ? 'success' : 'progress',
          ),
        )
      }
      case 'kpi.summary': {
        const completedCount = valueOf('field.completedCount') || '48'
        const pendingCount = valueOf('field.pendingCount') || '12'
        const overdueCount = valueOf('field.overdueCount') || '3'
        return dsBlock(
          c,
          dsTitle(c, 'Executive KPI Summary', 15) +
            dsGap(6) +
            dsText(
              c,
              `<strong>${escapeHtml(completedCount)}</strong> requests completed, <strong>${escapeHtml(pendingCount)}</strong> pending review, and <strong>${escapeHtml(overdueCount)}</strong> overdue across ${escapeHtml(businessUnit || 'all business units')}.`,
              'margin:0;',
            ),
        )
      }
      case 'kpi.comparison': {
        const targetVal = valueOf('field.targetValue') || '95%'
        const actualVal = valueOf('field.actualValue') || valueOf('field.completionRate') || '82%'
        const pendingCount = valueOf('field.pendingCount') || '12'
        const overdueCount = valueOf('field.overdueCount') || '3'
        return dsDataTable(
          c,
          ['Metric', 'Current', 'Target', 'Status'],
          [
            [
              'On-Time Approval',
              escapeHtml(actualVal),
              escapeHtml(targetVal),
              dsBadge(c, 'success', 'On Track'),
            ],
            [
              'Pending Queue',
              escapeHtml(pendingCount),
              '&lt; 15',
              dsBadge(c, 'warning', 'Monitor'),
            ],
            [
              'Overdue Escalations',
              escapeHtml(overdueCount),
              '0',
              dsBadge(c, 'error', 'Action Needed'),
            ],
          ],
          { stripe: true },
        )
      }
      case 'kpi.breakdown': {
        const completedCount = valueOf('field.completedCount') || '48'
        const pendingCount = valueOf('field.pendingCount') || '12'
        const overdueCount = valueOf('field.overdueCount') || '3'
        return dsDataTable(
          c,
          ['Category', 'Count', 'Share'],
          [
            ['Approved / Completed', escapeHtml(completedCount), '76%'],
            ['Pending Review', escapeHtml(pendingCount), '19%'],
            ['Overdue / Returned', escapeHtml(overdueCount), '5%'],
          ],
          { stripe: true },
        )
      }
      case 'kpi.bars':
        return dsBlock(
          c,
          dsTitle(c, 'Workflow Distribution (%)', 14) +
            dsGap(10) +
            dsProgress(c, 'Approved / Completed — 76%', 76, 'success') +
            dsGap(10) +
            dsProgress(c, 'Pending Review — 19%', 19, 'warning') +
            dsGap(10) +
            dsProgress(c, 'Overdue / Returned — 5%', 5, 'error'),
        )
      case 'ui.divider':
        return dsDivider(c)
      case 'ui.signature':
        return (
          dsText(c, 'Regards,') +
          dsGap(6) +
          dsText(c, escapeHtml(requesterName || 'Workflow Manager'), 'font-weight:700;') +
          dsMuted(c, escapeHtml(businessUnit || 'Zamil Digitalization'))
        )
      default:
        return ''
    }
  }

  const renderBody = (text) =>
    String(text ?? '')
      .split(/\n\s*\n/)
      .map((paragraph) => {
        const trimmed = paragraph.trim()
        const solo = trimmed.match(/^\{\{\s*([a-zA-Z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)?)\s*\}\}$/)
        if (
          solo &&
          (COMPONENT_PREFIX.test(solo[1]) || solo[1] === 'lines' || solo[1] === 'history')
        ) {
          const blockOut =
            solo[1] === 'lines'
              ? linesHtml()
              : solo[1] === 'history'
                ? tableHtml(
                    'Approval history',
                    ['When', 'Who', 'Action', 'Comment'],
                    historyRows.length
                      ? historyRows
                      : [['2026-11-25 09:30', 'Sample Requester', 'SUBMITTED', 'Submitted']],
                  )
                : solo[1].startsWith('table.')
                  ? numberedTableHtml(Number(solo[1].slice(6)) - 1)
                  : renderComponent(solo[1])
          return `<div style="margin:0 0 14px;">${blockOut}</div>`
        }
        let html = ''
        let last = 0
        for (const match of paragraph.matchAll(TOKEN_PATTERN)) {
          html += escapeHtml(paragraph.slice(last, match.index)).replace(/\n/g, '<br>')
          const name = match[1]
          if (name === 'lines') {
            html += linesHtml()
          } else if (name === 'history') {
            html += tableHtml(
              'Approval history',
              ['When', 'Who', 'Action', 'Comment'],
              historyRows.length
                ? historyRows
                : [['2026-11-25 09:30', 'Sample Requester', 'SUBMITTED', 'Submitted']],
            )
          } else if (name.startsWith('table.')) {
            html += numberedTableHtml(Number(name.slice(6)) - 1)
          } else if (COMPONENT_PREFIX.test(name)) {
            html += renderComponent(name)
          } else if (name === 'link.task' || name === 'link.form') {
            const label = name === 'link.task' ? 'Open the task' : 'Open the form'
            html += dsButton(c, label, '#preview', name === 'link.task' ? 'primary' : 'secondary')
          } else {
            html += escapeHtml(valueOf(name))
          }
          last = match.index + match[0].length
        }
        html += escapeHtml(paragraph.slice(last)).replace(/\n/g, '<br>')
        return dsText(
          c,
          html || `<span style="color:${c.muted}">(Empty message)</span>`,
          'margin:0 0 12px;',
        )
      })
      .join('')

  const hasCard = ['en', 'ar'].some((lang) =>
    /\{\{\s*card\.request\s*\}\}/.test(config.body?.[lang] ?? ''),
  )
  const hasCta = ['en', 'ar'].some((lang) =>
    /\{\{\s*(?:link\.(?:task|form)|btn\.[a-zA-Z0-9]+)\s*\}\}/.test(config.body?.[lang] ?? ''),
  )

  const heroBand =
    dsTitle(c, escapeHtml(meta.title), 22) +
    dsGap(4) +
    dsText(
      c,
      escapeHtml(meta.subtitle),
      `color:${c.secondaryText};font-size:15px;line-height:22px;`,
    ) +
    dsGap(10) +
    dsBadge(c, badgeTone, status) +
    dsGap(14) +
    dsDivider(c) +
    dsGap(14)

  const sections = [
    `<div dir="ltr" lang="en" style="margin-bottom:14px;">${renderBody(config.body?.en)}</div>`,
    ...(config.body?.ar
      ? [`<div dir="rtl" lang="ar" style="margin-bottom:14px;">${renderBody(config.body.ar)}</div>`]
      : []),
  ].join(dsDivider(c) + dsGap(12))

  const autoSummary =
    !hasCard && summaryRows.length
      ? dsGap(8) + dsGroup(c, 'Request summary', dsKv(c, summaryRows))
      : ''

  const autoAction = !hasCta
    ? dsGap(14) +
      dsGroup(
        c,
        meta.actionRequired ? 'Required action' : 'Request details',
        dsButton(c, meta.ctaLabel, '#preview', meta.actionRequired ? 'primary' : 'secondary'),
      )
    : ''

  const html = wrapDesignSystemEmail(heroBand + sections + autoSummary + autoAction, design, {
    preheader: design.preheader || `${meta.title}: ${formName} ${reference}`.trim(),
    logoUrl: design.logoUrl || logoUrl || DEFAULT_LOGO_URL,
    blockImages,
  })

  const subject = [resolveText(config.subject?.en), resolveText(config.subject?.ar)]
    .filter(Boolean)
    .join(' | ')
  return { subject, html }
}

/** Summarizes configured To / CC / BCC recipients for the live email envelope header. */
export function summarizeRecipients(recipients = {}, contextVocabulary = []) {
  const labels = new Map(contextVocabulary.map((item) => [item.who, item.label]))
  const describe = (list = []) => {
    const parts = []
    let fixedCount = 0
    for (const rule of list) {
      if (rule.type === 'CONTEXT') parts.push(labels.get(rule.who) ?? rule.who)
      else fixedCount += 1
    }
    if (fixedCount > 0) parts.push(`${fixedCount} fixed`)
    return parts.join(', ')
  }

  const to = describe(recipients.to)
  const cc = describe(recipients.cc)
  const bcc = describe(recipients.bcc)
  return {
    to: to || 'No To recipients configured',
    cc,
    bcc,
    totalCount:
      (recipients.to?.length ?? 0) + (recipients.cc?.length ?? 0) + (recipients.bcc?.length ?? 0),
  }
}

const GLOBAL_DEFAULT_COPY = Object.freeze({
  SUBMITTED: {
    subject: 'Request Submitted: {{form.name}} ({{request.reference}})',
    body: '{{msg.info}}\n\nDear {{requester.name}},\n\nYour {{form.name}} request ({{request.reference}}) has been submitted and routed for approval.\n\n{{card.request}}\n\n{{btn.primary}}\n\n{{wf.timeline}}\n\n{{ui.signature}}',
  },
  TASK_ASSIGNED: {
    subject: 'Approval Required: {{form.name}} ({{request.reference}})',
    body: '{{msg.info}}\n\nDear {{task.assignee}},\n\n{{form.name}} ({{request.reference}}) submitted by {{requester.name}} is awaiting your review at {{level.name}}.\n\n{{card.stage}}\n\n{{card.request}}\n\n{{btn.actions}}\n\n{{wf.timeline}}\n\n{{ui.signature}}',
  },
  REMINDER: {
    subject: 'Reminder — Approval Pending: {{form.name}} ({{request.reference}})',
    body: '{{msg.reminder}}\n\nDear {{task.assignee}},\n\nThis is a reminder that {{form.name}} ({{request.reference}}) from {{requester.name}} is awaiting your action at {{level.name}} (due {{task.dueAt}}).\n\n{{card.stage}}\n\n{{card.request}}\n\n{{btn.primary}}\n\n{{ui.signature}}',
  },
  ESCALATED: {
    subject: 'Escalation Notice: {{form.name}} ({{request.reference}})',
    body: '{{msg.escalation}}\n\nDear colleague,\n\n{{form.name}} ({{request.reference}}) from {{requester.name}} has been escalated at {{level.name}} for priority review.\n\n{{card.stage}}\n\n{{card.request}}\n\n{{btn.primary}}\n\n{{ui.signature}}',
  },
  TRANSFERRED: {
    subject: 'Workflow Forwarded: {{form.name}} ({{request.reference}})',
    body: '{{msg.info}}\n\nDear {{task.assignee}},\n\n{{form.name}} ({{request.reference}}) has been forwarded to you by {{action.actor}} at {{level.name}}.\n\n{{card.remarks}}\n\n{{card.request}}\n\n{{btn.primary}}\n\n{{ui.signature}}',
  },
  FYI: {
    subject: 'For Your Information: {{form.name}} ({{request.reference}})',
    body: '{{msg.info}}\n\nDear colleague,\n\nYou are copied for awareness on {{form.name}} ({{request.reference}}) at {{level.name}}.\n\n{{card.request}}\n\n{{btn.secondary}}\n\n{{ui.signature}}',
  },
  RFI_REQUESTED: {
    subject: 'Information Requested: {{form.name}} ({{request.reference}})',
    body: '{{msg.warning}}\n\nDear colleague,\n\nAdditional information is requested regarding {{form.name}} ({{request.reference}}): {{rfi.question}}\n\n{{card.request}}\n\n{{btn.primary}}\n\n{{ui.signature}}',
  },
  RFI_ANSWERED: {
    subject: 'Information Provided: {{form.name}} ({{request.reference}})',
    body: '{{msg.info}}\n\nDear colleague,\n\nRequested information was provided for {{form.name}} ({{request.reference}}): {{rfi.answer}}\n\n{{card.request}}\n\n{{btn.primary}}\n\n{{ui.signature}}',
  },
  APPROVED: {
    subject: 'Request Approved: {{form.name}} ({{request.reference}})',
    body: '{{msg.success}}\n\nDear {{requester.name}},\n\nYour {{form.name}} request ({{request.reference}}) has been approved by {{action.actor}}.\n\n{{card.remarks}}\n\n{{card.request}}\n\n{{wf.timeline}}\n\n{{btn.secondary}}\n\n{{ui.signature}}',
  },
  REJECTED: {
    subject: 'Request Rejected: {{form.name}} ({{request.reference}})',
    body: '{{msg.error}}\n\nDear {{requester.name}},\n\nYour {{form.name}} request ({{request.reference}}) was declined by {{action.actor}}.\n\n{{card.remarks}}\n\n{{card.request}}\n\n{{wf.timeline}}\n\n{{btn.secondary}}\n\n{{ui.signature}}',
  },
  RETURNED: {
    subject: 'Returned for Correction: {{form.name}} ({{request.reference}})',
    body: '{{msg.warning}}\n\nDear {{requester.name}},\n\nYour {{form.name}} request ({{request.reference}}) was returned for correction by {{action.actor}}.\n\n{{card.remarks}}\n\n{{card.request}}\n\n{{btn.primary}}\n\n{{ui.signature}}',
  },
  CANCELLED: {
    subject: 'Request Cancelled: {{form.name}} ({{request.reference}})',
    body: '{{msg.warning}}\n\nDear {{requester.name}},\n\nYour {{form.name}} request ({{request.reference}}) has been cancelled.\n\n{{card.request}}\n\n{{btn.secondary}}\n\n{{ui.signature}}',
  },
})

/** Applies the unified Zamil Corporate Design System global layout to a template config. */
export function buildGlobalFormatConfig(eventCode, existingConfig = {}) {
  const copy = GLOBAL_DEFAULT_COPY[eventCode] ?? GLOBAL_DEFAULT_COPY.SUBMITTED
  return {
    ...existingConfig,
    subject: { ...(existingConfig.subject ?? {}), en: copy.subject },
    body: { ...(existingConfig.body ?? {}), en: copy.body },
    design: { theme: 'zamil-corporate', mode: 'light', width: '680' },
  }
}
