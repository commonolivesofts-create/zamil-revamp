/*
 * Workflow Manager V2 email templates (A07) — pure rules (no I/O).
 *
 * A template version (XX_ZRV_WF2_TEMPLATE_VERSIONS.CONFIG_JSON):
 *   subject  { en, ar|null }   plain text with placeholders
 *   body     { en, ar|null }   plain text with placeholders; a blank line starts a paragraph
 *   recipients { to, cc, bcc } each a list of
 *            { type: 'CONTEXT', who }  people of the event (task assignees, requester, ...), or
 *            an approver rule (EMPLOYEE | ROLE | LOOKUP_LIST) for fixed recipients such as a
 *            standing CC.
 *
 * Placeholders are `{{ name }}`: a fixed vocabulary (form, request, requester, level, task,
 * action, rfi, links), `field.<workflowFieldKey>` and `lines` (the form's detail lines as tables).
 * There is no logic, no expressions and no HTML from configuration: every value is escaped and the
 * body is rendered into a fixed, safe layout. Links never grant authority (sign-in required).
 */
import { escapeHtml } from '../../../shared/utils/html.js';
import {
  DEFAULT_LOGO_URL,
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
  wrapDesignSystemEmail,
} from './emailDesignSystem.js';

export { escapeHtml };
export { DESIGN_THEMES, DEFAULT_LOGO_URL } from './emailDesignSystem.js';

export const TEMPLATE_EVENTS = Object.freeze([
  'SUBMITTED',
  'TASK_ASSIGNED',
  'FYI',
  'REMINDER',
  'ESCALATED',
  'TRANSFERRED',
  'RFI_REQUESTED',
  'RFI_ANSWERED',
  'APPROVED',
  'REJECTED',
  'RETURNED',
  'CANCELLED',
]);

const TASK_EVENTS = ['TASK_ASSIGNED', 'REMINDER', 'ESCALATED', 'TRANSFERRED', 'FYI'];
const ACTION_EVENTS = [
  'TRANSFERRED',
  'RFI_REQUESTED',
  'RFI_ANSWERED',
  'APPROVED',
  'REJECTED',
  'RETURNED',
  'CANCELLED',
  'SUBMITTED',
];
const ALL = TEMPLATE_EVENTS;

/** Context recipients and the events in which they exist. */
export const CONTEXT_RECIPIENTS = Object.freeze({
  REQUESTER: { label: 'The requester', events: ALL },
  TASK_ASSIGNEES: {
    label: 'Current approvers of the task',
    events: ['TASK_ASSIGNED', 'REMINDER', 'ESCALATED', 'TRANSFERRED'],
  },
  FYI_RECIPIENTS: { label: 'FYI recipients of the level', events: ['FYI'] },
  ACTOR: { label: 'The person who acted', events: ACTION_EVENTS },
  RFI_RECIPIENT: { label: 'The person asked for information', events: ['RFI_REQUESTED'] },
  RFI_REQUESTER: { label: 'The approver who asked for information', events: ['RFI_ANSWERED'] },
  ESCALATION_TARGET: { label: 'The escalation recipient', events: ['ESCALATED'] },
  PRIOR_APPROVERS: {
    label: 'Everyone who already approved',
    events: ['APPROVED', 'REJECTED', 'RETURNED', 'CANCELLED'],
  },
});

/** Placeholder vocabulary: label and the events where the value exists. */
export const PLACEHOLDERS = Object.freeze({
  'form.name': { label: 'Form name', events: ALL },
  'form.code': { label: 'Form code', events: ALL },
  'request.reference': { label: 'Request reference', events: ALL },
  'request.status': { label: 'Request status', events: ALL },
  'request.submittedAt': { label: 'Submitted on', events: ALL },
  'requester.name': { label: 'Requester name', events: ALL },
  'requester.number': { label: 'Requester employee number', events: ALL },
  'level.name': { label: 'Approval level', events: TASK_EVENTS },
  'task.assignee': { label: 'Task holder', events: TASK_EVENTS },
  'task.dueAt': { label: 'Task due', events: TASK_EVENTS },
  'action.name': { label: 'Action taken', events: ACTION_EVENTS },
  'action.actor': { label: 'Acted by', events: ACTION_EVENTS },
  'action.comment': { label: 'Comment of this action', events: ACTION_EVENTS },
  'rfi.question': { label: 'Information requested', events: ['RFI_REQUESTED', 'RFI_ANSWERED'] },
  'rfi.answer': { label: 'Information provided', events: ['RFI_ANSWERED'] },
  'link.task': {
    label: 'Link to the task (sign-in required)',
    events: TASK_EVENTS.concat(['RFI_REQUESTED', 'RFI_ANSWERED']),
  },
  'link.form': { label: 'Link to the form (sign-in required)', events: ALL },
  lines: { label: 'Detail lines (tables)', events: ALL },
  history: { label: 'Approval history (table)', events: ALL },
  // Design System components (v0.2.0): Buttons & Actions, Messages & Alerts, Summary Cards, Workflow & Status
  'btn.primary': { label: 'Button: Primary action', events: ALL },
  'btn.secondary': { label: 'Button: Secondary details', events: ALL },
  'btn.outline': { label: 'Button: Outlined link', events: ALL },
  'btn.approve': { label: 'Button: Approve (green)', events: TASK_EVENTS },
  'btn.reject': { label: 'Button: Reject (red)', events: TASK_EVENTS },
  'btn.actions': { label: 'Buttons: Approve / Reject pair', events: TASK_EVENTS },
  'btn.multi': { label: 'Buttons: View request / Open form', events: ALL },
  'btn.full': { label: 'Button: Full-width action', events: ALL },
  'msg.info': { label: 'Message: Information notice', events: ALL },
  'msg.success': { label: 'Message: Completed / Approved alert', events: ALL },
  'msg.warning': { label: 'Message: Attention / Pending alert', events: ALL },
  'msg.error': { label: 'Message: Error / Rejection alert', events: ALL },
  'msg.reminder': {
    label: 'Message: Pending deadline reminder',
    events: ['TASK_ASSIGNED', 'REMINDER', 'ESCALATED'],
  },
  'msg.escalation': { label: 'Message: SLA escalation notice', events: ['ESCALATED', 'REMINDER'] },
  'card.request': { label: 'Card: Request summary table', events: ALL },
  'card.requester': { label: 'Card: Requester information', events: ALL },
  'card.stage': { label: 'Card: Current approval stage', events: TASK_EVENTS },
  'card.remarks': { label: 'Card: Comments / remarks', events: ALL },
  'card.highlight': { label: 'Card: Highlighted brand box', events: ALL },
  'card.quote': { label: 'Card: Quoted instruction / comment', events: ALL },
  'wf.timeline': { label: 'Workflow: Approval timeline', events: ALL },
  'wf.progress': { label: 'Workflow: Progress bar', events: ALL },
  'wf.kpi': { label: 'Workflow: Reference highlight KPI', events: ALL },
  'status.badge': { label: 'Badge: Current status pill', events: ALL },
  'status.success': { label: 'Badge: Approved / Completed (Green)', events: ALL },
  'status.warning': { label: 'Badge: Pending Review (Amber)', events: ALL },
  'status.error': { label: 'Badge: Rejected / Overdue (Red)', events: ALL },
  'status.info': { label: 'Badge: In Review / Info (Blue)', events: ALL },
  'status.progress': { label: 'Badge: In Progress (Indigo)', events: ALL },
  'status.neutral': { label: 'Badge: Draft / Closed (Grey)', events: ALL },
  'tx.heading': { label: 'Typography: Section heading', events: ALL },
  'tx.subtitle': { label: 'Typography: Context subtitle', events: ALL },
  'tx.greeting': { label: 'Typography: Personalized greeting', events: ALL },
  'tx.highlight': { label: 'Typography: Highlighted callout box', events: ALL },
  'tx.muted': { label: 'Typography: Muted disclaimer note', events: ALL },
  'tx.ordered': { label: 'Typography: Numbered action checklist', events: ALL },
  'tx.list': { label: 'Typography: Summary bullet list', events: ALL },
  'doc.card': { label: 'Document: Attachment card with download', events: ALL },
  'doc.list': { label: 'Document: Package & attachment list', events: ALL },
  'doc.reference': { label: 'Document: Number & reference summary', events: ALL },
  'doc.revision': { label: 'Document: Revision & update alert', events: ALL },
  'doc.meta': { label: 'Document: File metadata table', events: ALL },
  'doc.link': { label: 'Document: Quick download button', events: ALL },
  'sec.otp': { label: 'Security: One-time verification code box', events: ALL },
  'sec.verify': { label: 'Security: Identity verification action', events: ALL },
  'sec.reset': { label: 'Security: Credential reset notice', events: ALL },
  'sec.expiry': { label: 'Security: Link / code expiry warning', events: ALL },
  'sec.login': { label: 'Security: Portal sign-in activity summary', events: ALL },
  'sec.alert': { label: 'Security: Unrecognized activity warning', events: ALL },
  'sec.activate': { label: 'Security: Account activation prompt', events: ALL },
  'sec.access': { label: 'Security: Workflow access grant summary', events: ALL },
  'kpi.card': { label: 'KPI: SLA completion metric card', events: ALL },
  'kpi.group': { label: 'KPI: 3-column Completed / Pending / Overdue', events: ALL },
  'kpi.percent': { label: 'KPI: Completion rate card', events: ALL },
  'kpi.target': { label: 'KPI: Actual vs. Target comparison cards', events: ALL },
  'kpi.variance': { label: 'KPI: SLA variance metric card', events: ALL },
  'kpi.progress': { label: 'KPI: SLA progress bar card', events: ALL },
  'kpi.summary': { label: 'KPI: Executive reporting summary', events: ALL },
  'kpi.comparison': { label: 'KPI: Current vs. Target table', events: ALL },
  'kpi.breakdown': { label: 'KPI: Status distribution breakdown table', events: ALL },
  'kpi.bars': { label: 'KPI: Horizontal percentage bar chart', events: ALL },
  'ui.divider': { label: 'Layout: Section divider line', events: ALL },
  'ui.signature': { label: 'Footer: Corporate closing signature', events: ALL },
  'table.1': { label: 'Table: Custom table 1', events: ALL },
  'table.2': { label: 'Table: Custom table 2', events: ALL },
  'table.3': { label: 'Table: Custom table 3', events: ALL },
  'table.4': { label: 'Table: Custom table 4', events: ALL },
  'table.5': { label: 'Table: Custom table 5', events: ALL },
});

const isComponentToken = (name) =>
  /^(?:btn|msg|card|wf|status|ui|table|tx|doc|sec|kpi)\./.test(name);

const TOKEN = /\{\{\s*([a-zA-Z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)?)\s*\}\}/g;
const STRAY_BRACES = /\{\{|\}\}/;

/** Placeholders used in a text (names, in order of first use). */
export function placeholdersOf(text) {
  const names = [];
  for (const match of String(text ?? '').matchAll(TOKEN))
    if (!names.includes(match[1])) names.push(match[1]);
  return names;
}

const tableTextsOf = (tables = []) =>
  (tables ?? []).flatMap((table) => [
    table?.label,
    ...(table?.columns ?? []),
    ...(table?.rows ?? []).flat(),
  ]);

export const fieldPlaceholders = (config) => [
  ...new Set(
    [
      config.subject.en,
      config.subject.ar,
      config.body.en,
      config.body.ar,
      ...tableTextsOf(config.tables),
    ]
      .flatMap(placeholdersOf)
      .filter((name) => name.startsWith('field.'))
      .map((name) => name.slice('field.'.length)),
  ),
];

const finding = (severity, path, code, message) => ({ severity, path, code, message });

/**
 * @param {object} config structurally valid template version config
 * @param {string} eventCode the template's event
 * @param {object[]} [fields] workflow fields, when checked for one workflow
 */
export function validateTemplate(config, eventCode, fields = null) {
  const findings = [];
  const texts = [
    ['subject.en', config.subject.en],
    ['subject.ar', config.subject.ar],
    ['body.en', config.body.en],
    ['body.ar', config.body.ar],
    ...(config.tables ?? []).flatMap((table, ti) => [
      ...(table.columns ?? []).map((col, ci) => [`tables[${ti}].columns[${ci}]`, col]),
      ...(table.rows ?? []).flatMap((row, ri) =>
        (row ?? []).map((cell, ci) => [`tables[${ti}].rows[${ri}][${ci}]`, cell]),
      ),
    ]),
  ];
  for (const [path, value] of texts) {
    if (!value) continue;
    const stripped = value.replace(TOKEN, '');
    if (STRAY_BRACES.test(stripped)) {
      findings.push(
        finding(
          'ERROR',
          path,
          'PLACEHOLDER_MALFORMED',
          'A placeholder is not closed or not written as {{ name }}.',
        ),
      );
    }
    for (const name of placeholdersOf(value)) {
      if (name.startsWith('field.')) {
        const key = name.slice('field.'.length);
        if (fields && !fields.some((f) => f.key === key)) {
          findings.push(
            finding(
              'ERROR',
              path,
              'FIELD_PLACEHOLDER_UNKNOWN',
              `{{${name}}} is not a field of this workflow.`,
            ),
          );
        }
        continue;
      }
      const known = PLACEHOLDERS[name];
      if (!known) {
        findings.push(
          finding('ERROR', path, 'PLACEHOLDER_UNKNOWN', `{{${name}}} is not a known placeholder.`),
        );
      } else if (!known.events.includes(eventCode)) {
        findings.push(
          finding(
            'WARNING',
            path,
            'PLACEHOLDER_OUT_OF_CONTEXT',
            `{{${name}}} is empty for ${eventCode.toLowerCase().replace(/_/g, ' ')} emails.`,
          ),
        );
      }
      if (
        (name === 'lines' || name === 'history' || isComponentToken(name)) &&
        path.startsWith('subject')
      ) {
        findings.push(
          finding(
            'ERROR',
            path,
            name === 'lines'
              ? 'LINES_IN_SUBJECT'
              : name === 'history'
                ? 'HISTORY_IN_SUBJECT'
                : 'COMPONENT_IN_SUBJECT',
            `{{${name}}} can only be used in the body.`,
          ),
        );
      }
      if (
        path.startsWith('tables') &&
        (name === 'lines' ||
          name === 'history' ||
          (isComponentToken(name) && !name.startsWith('status.')))
      ) {
        findings.push(
          finding(
            'ERROR',
            path,
            'COMPONENT_IN_TABLE',
            `{{${name}}} cannot be nested inside a custom table cell.`,
          ),
        );
      }
    }
  }
  const { to, cc, bcc } = config.recipients;
  if (!to.length)
    findings.push(
      finding(
        'ERROR',
        'recipients.to',
        'RECIPIENTS_MISSING',
        'Choose at least one "To" recipient.',
      ),
    );
  for (const [list, rules] of [
    ['to', to],
    ['cc', cc],
    ['bcc', bcc],
  ]) {
    rules.forEach((rule, i) => {
      if (rule.type === 'CONTEXT' && !CONTEXT_RECIPIENTS[rule.who].events.includes(eventCode)) {
        findings.push(
          finding(
            'WARNING',
            `recipients.${list}[${i}]`,
            'RECIPIENT_OUT_OF_CONTEXT',
            `${CONTEXT_RECIPIENTS[rule.who].label} does not exist for ${eventCode.toLowerCase().replace(/_/g, ' ')} emails.`,
          ),
        );
      }
    });
  }
  // The same people twice (in To and CC, or twice in one list) get one e-mail but read sloppy.
  const seen = new Map();
  for (const [list, rules] of [
    ['to', to],
    ['cc', cc],
    ['bcc', bcc],
  ]) {
    rules.forEach((rule, i) => {
      const key = JSON.stringify(rule);
      if (seen.has(key)) {
        const label =
          rule.type === 'CONTEXT' ? CONTEXT_RECIPIENTS[rule.who].label : 'This recipient';
        findings.push(
          finding(
            'WARNING',
            `recipients.${list}[${i}]`,
            'RECIPIENT_DUPLICATE',
            `${label} is already in ${seen.get(key).toUpperCase()}. Keep each recipient once.`,
          ),
        );
      } else seen.set(key, list);
    });
  }
  if (!config.subject.ar !== !config.body.ar) {
    findings.push(
      finding(
        'WARNING',
        'body.ar',
        'ARABIC_INCOMPLETE',
        'Give both an Arabic subject and an Arabic body, or neither.',
      ),
    );
  }
  return findings;
}

// --- rendering ------------------------------------------------------------------------------------
// One shared, reusable corporate master email shell powered by Zamil Digitalization Email Design System.
// Table-based, inline CSS only, MSO-aware, responsive, and every dynamic value HTML-escaped.
export const WORKFLOW_EMAIL_META = Object.freeze({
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
});

const statusToneFor = (eventCode, statusText = '') => {
  if (eventCode && WORKFLOW_EMAIL_META[eventCode]) return WORKFLOW_EMAIL_META[eventCode].tone;
  const s = String(statusText ?? '').toLowerCase();
  if (s.includes('auto')) return 'info';
  if (s.includes('approve')) return 'success';
  if (s.includes('reject') || s.includes('cancel') || s.includes('fail')) return 'error';
  if (
    s.includes('pending') ||
    s.includes('approval') ||
    s.includes('review') ||
    s.includes('return')
  ) {
    return 'warning';
  }
  return 'info';
};

const resolveLogoUrl = (context = {}, design = {}) => {
  if (design.logoUrl && /^https:\/\//i.test(design.logoUrl)) return design.logoUrl;
  if (context.logoUrl && /^(https?:\/\/|\/)/i.test(context.logoUrl)) return context.logoUrl;
  const base = context.linkBase ? String(context.linkBase).replace(/\/+$/, '') : '';
  if (base && !/\.invalid(?:$|\/)/i.test(base)) return `${base}/zamil-logo.png`;
  return DEFAULT_LOGO_URL;
};

const plainValue = (value) =>
  value === null || value === undefined || value === '' ? '' : String(value);

/**
 * Renders one template for one event context:
 *   context = { values: { 'form.name': ..., ... }, fields: { key: value }, fieldLabels,
 *               links: { task, form }, lines: [{ label, columns: [label], rows: [[value]] }] }
 * Returns { subject, text, html }. Every value is escaped; unknown or empty values render empty.
 */
export function renderTemplate(config, context, { test = false, eventCode = null } = {}) {
  const effectiveEvent = eventCode || context.eventCode || null;
  const design = config.design ?? {};
  const c = designTokens(design.theme, design.mode);

  const valueOf = (name) => {
    if (name.startsWith('field.')) return plainValue(context.fields?.[name.slice('field.'.length)]);
    if (name === 'link.task') return plainValue(context.links?.task);
    if (name === 'link.form') return plainValue(context.links?.form);
    return plainValue(context.values?.[name]);
  };

  const subjectOf = (text) =>
    (text ?? '')
      .replace(TOKEN, (_, name) =>
        name === 'lines' || name === 'history' || isComponentToken(name) ? '' : valueOf(name),
      )
      .replace(/\s+/g, ' ')
      .trim();

  const meta = (effectiveEvent && WORKFLOW_EMAIL_META[effectiveEvent]) || {
    title: valueOf('form.name') || 'Workflow Notification',
    subtitle: 'Automated notification from Zamil Digitalization Workflow Manager.',
    tone: statusToneFor(effectiveEvent, valueOf('request.status')),
    ctaLabel: 'View details',
    actionRequired: false,
  };
  const badgeTone = statusToneFor(effectiveEvent, valueOf('request.status'));
  const statusText = valueOf('request.status') || 'Notification';
  const taskUrl = valueOf('link.task') || valueOf('link.form') || '#';
  const formUrl = valueOf('link.form') || valueOf('link.task') || '#';
  const requesterName = valueOf('requester.name');
  const requesterNo = valueOf('requester.number');
  const requesterDisplay =
    requesterName && requesterNo ? `${requesterName} (${requesterNo})` : requesterName;
  const remarksValue =
    valueOf('action.comment') ||
    valueOf('request.remarks') ||
    valueOf('rfi.question') ||
    valueOf('rfi.answer');
  const titleValue =
    valueOf('request.title') || valueOf('field.jobTitle') || valueOf('field.title');
  const buValue =
    valueOf('request.businessUnit') || valueOf('field.division') || valueOf('field.businessUnit');

  const statusIndicatorSpec = (name) => {
    switch (name) {
      case 'status.success':
        return { tone: 'success', label: 'Approved' };
      case 'status.warning':
        return { tone: 'warning', label: 'Pending Review' };
      case 'status.error':
        return { tone: 'error', label: 'Rejected' };
      case 'status.info':
        return { tone: 'info', label: 'In Review' };
      case 'status.progress':
        return { tone: 'progress', label: 'In Progress' };
      case 'status.neutral':
        return { tone: 'neutral', label: 'Draft / Closed' };
      case 'status.badge':
      default:
        return { tone: badgeTone, label: statusText };
    }
  };

  // Authored tables (config.tables) and mapped detail lines resolve cell placeholders dynamically.
  const resolveCellText = (raw) =>
    plainValue(raw).replace(TOKEN, (_, name) => {
      if (name.startsWith('status.')) return statusIndicatorSpec(name).label;
      if (name === 'lines' || name === 'history' || isComponentToken(name)) return '';
      return valueOf(name);
    });
  const resolveCellHtml = (raw) => {
    const s = plainValue(raw);
    let out = '';
    let last = 0;
    for (const match of s.matchAll(TOKEN)) {
      out += escapeHtml(s.slice(last, match.index));
      const name = match[1];
      if (name.startsWith('status.')) {
        const spec = statusIndicatorSpec(name);
        out += dsBadge(c, spec.tone, spec.label);
      } else if (name === 'lines' || name === 'history' || isComponentToken(name)) {
        out += '';
      } else {
        out += escapeHtml(valueOf(name));
      }
      last = match.index + match[0].length;
    }
    out += escapeHtml(s.slice(last));
    return out;
  };
  const allTables = () => [...(config.tables ?? []), ...(context.lines ?? [])];
  const tablesText = (tables) =>
    tables
      .map(
        (table) =>
          `${resolveCellText(table.label)}\n${[table.columns, ...table.rows].map((row) => row.map(resolveCellText).join(' | ')).join('\n')}`,
      )
      .join('\n\n');
  const tableHtml = (table) =>
    dsDataTable(
      c,
      (table.columns ?? []).map(resolveCellText),
      (table.rows ?? []).map((row) => row.map((v) => resolveCellHtml(v))),
      {
        label: resolveCellText(table.label),
        stripe: table.style?.stripe !== false,
        bordered: table.style?.bordered === true,
        compact: table.style?.compact === true,
      },
    );
  const numberedTableText = (index) => {
    const t = config.tables?.[index];
    return t ? tablesText([t]) : '';
  };
  const numberedTableHtml = (index) => {
    const t = config.tables?.[index];
    return t ? tableHtml(t) : '';
  };
  const linesText = () => tablesText(allTables());
  const linesHtml = () => allTables().map(tableHtml).join('');
  const historyText = () => tablesText(context.history ?? []);
  const historyHtml = () => (context.history ?? []).map(tableHtml).join('');

  const linkHtml = (name) => {
    const url = valueOf(name);
    if (!/^https?:\/\//i.test(url)) return escapeHtml(url);
    const label = name === 'link.task' ? 'Open the task' : 'Open the form';
    return dsButton(c, label, url, name === 'link.task' ? 'primary' : 'secondary');
  };

  const summaryRows = [
    ['Request number', escapeHtml(valueOf('request.reference'))],
    ['Request type', escapeHtml(valueOf('form.name'))],
    ['Request title', escapeHtml(titleValue)],
    ['Business unit', escapeHtml(buValue)],
    ['Requested by', escapeHtml(requesterDisplay)],
    ['Submitted on', escapeHtml(valueOf('request.submittedAt'))],
    ['Approval level', escapeHtml(valueOf('level.name'))],
    ['Status', dsBadge(c, badgeTone, statusText)],
    ['Remarks', escapeHtml(remarksValue)],
  ].filter(([, val]) => Boolean(val));

  const componentHtml = (name) => {
    const ref = valueOf('request.reference') || 'REQ';
    const formName = valueOf('form.name') || 'Workflow Request';
    const comment = remarksValue || `${formName} (${ref})`;
    switch (name) {
      case 'btn.primary':
        return dsButton(c, meta.ctaLabel, taskUrl, 'primary');
      case 'btn.secondary':
        return dsButton(c, 'View details', formUrl, 'secondary');
      case 'btn.outline':
        return dsButton(c, 'Open form', formUrl, 'outline');
      case 'btn.approve':
        return dsButton(c, 'Approve', taskUrl, 'success');
      case 'btn.reject':
        return dsButton(c, 'Reject', taskUrl, 'error');
      case 'btn.actions':
        return dsActions(c, [
          ['Approve', taskUrl, 'success'],
          ['Reject', taskUrl, 'error'],
        ]);
      case 'btn.multi':
        return dsActions(c, [
          ['View request', taskUrl, 'primary'],
          ['Open form', formUrl, 'secondary'],
        ]);
      case 'btn.full':
        return dsButton(c, meta.ctaLabel, taskUrl, 'primary', true);
      case 'msg.info':
        return dsAlert(
          c,
          'info',
          'Information',
          `${formName} (${ref}) has an update available in Workflow Manager.`,
        );
      case 'msg.success':
        return dsAlert(
          c,
          'success',
          'Completed',
          `${formName} (${ref}) was approved${valueOf('action.actor') ? ` by ${valueOf('action.actor')}` : ''}.`,
        );
      case 'msg.warning':
        return dsAlert(
          c,
          'warning',
          'Attention required',
          `${formName} (${ref}) is pending action at ${valueOf('level.name') || 'the current approval stage'}.`,
        );
      case 'msg.error':
        return dsAlert(c, 'error', 'Action / Rejection Notice', comment);
      case 'msg.reminder':
        return dsAlert(
          c,
          'warning',
          `Reminder${valueOf('task.dueAt') ? ` · Due ${valueOf('task.dueAt')}` : ''}`,
          `${formName} (${ref}) is awaiting your decision.`,
        );
      case 'msg.escalation':
        return dsAlert(
          c,
          'warning',
          'Escalation',
          `${formName} (${ref}) exceeded the approval deadline and has been escalated.`,
        );
      case 'card.request':
        return summaryRows.length ? dsGroup(c, 'Request summary', dsKv(c, summaryRows)) : '';
      case 'card.requester':
        return dsGroup(
          c,
          'Requester information',
          dsKv(
            c,
            [
              ['Requested by', escapeHtml(requesterName)],
              ['Employee number', escapeHtml(requesterNo)],
              ['Department / BU', escapeHtml(buValue)],
            ].filter(([, v]) => Boolean(v)),
          ),
        );
      case 'card.stage':
        return dsBlock(
          c,
          dsMuted(c, 'Current stage') +
            dsGap(4) +
            dsTitle(c, escapeHtml(valueOf('level.name') || 'Current approval')) +
            dsGap(8) +
            dsBadge(c, badgeTone, statusText),
        );
      case 'card.remarks':
        return dsGroup(c, 'Remarks', dsBlock(c, dsText(c, escapeHtml(comment))));
      case 'card.highlight':
        return dsBlock(
          c,
          dsTitle(c, escapeHtml(`${formName} · ${ref}`)) +
            dsGap(6) +
            dsText(c, escapeHtml(meta.subtitle)),
          `border-left:4px solid ${c.primary};background-color:${c.brandLight};`,
        );
      case 'card.quote':
        return dsTable(
          dsTr(
            dsTd(
              dsText(c, escapeHtml(comment), `color:${c.secondaryText};`),
              `border-left:3px solid ${c.strong};padding:10px 16px;background-color:${c.surface2};`,
            ),
          ),
        );
      case 'wf.timeline': {
        const hist = context.history?.[0]?.rows ?? [];
        const steps = hist.length
          ? hist.map((row) => [
              plainValue(row[2] || 'Step'),
              `${plainValue(row[1])}${row[0] ? ` · ${plainValue(row[0])}` : ''}`,
              statusToneFor(null, row[2]),
            ])
          : [
              ['Submitted', requesterDisplay || 'Requester', 'success'],
              [
                valueOf('level.name') || 'Approval',
                valueOf('task.assignee') || 'Approver',
                badgeTone,
              ],
            ];
        return dsTimeline(c, steps);
      }
      case 'wf.progress':
        return dsGroup(
          c,
          'Workflow progress',
          dsProgress(
            c,
            valueOf('level.name') || formName,
            badgeTone === 'success' ? 100 : badgeTone === 'info' ? 25 : 50,
            badgeTone === 'success' ? 'success' : 'progress',
          ),
        );
      case 'wf.kpi':
        return dsColumns(c, [
          dsKpi(c, 'Reference', ref),
          dsKpi(c, 'Stage', valueOf('level.name') || 'Workflow', statusText, badgeTone),
        ]);
      case 'status.badge':
      case 'status.success':
      case 'status.warning':
      case 'status.error':
      case 'status.info':
      case 'status.progress':
      case 'status.neutral': {
        const spec = statusIndicatorSpec(name);
        return dsBadge(c, spec.tone, spec.label);
      }
      case 'tx.heading':
        return dsTitle(c, escapeHtml(titleValue || formName || 'Workflow Notification'));
      case 'tx.subtitle':
        return dsMuted(
          c,
          escapeHtml(meta.subtitle || 'Automated workflow notification from Zamil Digitalization.'),
        );
      case 'tx.greeting':
        return dsText(
          c,
          `Dear <strong>${escapeHtml(requesterName || valueOf('level.assignees') || 'Team Member')}</strong>,`,
        );
      case 'tx.highlight':
        return dsBlock(
          c,
          dsText(
            c,
            escapeHtml(
              remarksValue || 'Please review the workflow details and take any required action.',
            ),
            'margin:0;',
          ),
          `border-left:4px solid ${c.primary};background-color:${c.brandLight};`,
        );
      case 'tx.muted':
        return dsMuted(
          c,
          'This notification was generated automatically by Zamil Digitalization. Please do not reply directly.',
        );
      case 'tx.ordered':
        return dsBlock(
          c,
          dsList(
            c,
            [
              `Review request ${ref} (${formName})`,
              `Verify details submitted by ${requesterDisplay || 'the requester'}`,
              `Complete ${valueOf('level.name') || 'approval action'} before ${valueOf('task.dueAt') || 'the scheduled due date'}`,
            ],
            true,
          ),
        );
      case 'tx.list':
        return dsBlock(
          c,
          dsList(
            c,
            [
              `Request: ${ref} — ${titleValue || formName}`,
              `Department: ${buValue || valueOf('requester.department') || 'Corporate Operations'}`,
              `Status: ${statusText}`,
            ],
            false,
          ),
        );
      case 'doc.card': {
        const docName =
          valueOf('field.fileName') ||
          valueOf('field.documentName') ||
          `${formName || 'Workflow'}-${ref}.pdf`;
        const docNumber = valueOf('field.documentNumber') || `DOC-${ref}`;
        const docRevision = valueOf('field.revision') || 'Rev 02';
        const docSize = valueOf('field.fileSize') || '1.4 MB';
        const docUrl = valueOf('field.documentUrl') || formUrl || '#';
        return dsAttachment(c, {
          name: docName,
          meta: `${docNumber} • ${docRevision} • ${docSize}`,
          url: docUrl,
          actionLabel: 'Open document',
        });
      }
      case 'doc.list': {
        const docName =
          valueOf('field.fileName') ||
          valueOf('field.documentName') ||
          `${formName || 'Workflow'}-${ref}.pdf`;
        const docSize = valueOf('field.fileSize') || '1.4 MB';
        return dsBlock(
          c,
          dsList(
            c,
            [
              `${docName} (${docSize}) — Primary request package`,
              `Supporting-${ref}.xlsx (420 KB) — Line-item schedule`,
            ],
            false,
          ),
        );
      }
      case 'doc.reference':
        return dsKv(c, [
          ['Document Number', escapeHtml(valueOf('field.documentNumber') || `DOC-${ref}`)],
          ['Reference', escapeHtml(ref)],
          ['Workflow Form', escapeHtml(formName)],
        ]);
      case 'doc.revision':
        return dsAlert(
          c,
          'info',
          `Document ${valueOf('field.documentNumber') || `DOC-${ref}`} • ${valueOf('field.revision') || 'Rev 02'}`,
          `Updated on ${valueOf('request.submittedAt') || valueOf('task.assignedAt') || 'Recently'} by ${requesterName || 'Document Control'}.`,
        );
      case 'doc.meta':
        return dsKv(c, [
          [
            'File Name',
            escapeHtml(
              valueOf('field.fileName') ||
                valueOf('field.documentName') ||
                `${formName || 'Workflow'}-${ref}.pdf`,
            ),
          ],
          ['Version', escapeHtml(valueOf('field.revision') || 'Rev 02')],
          ['File Size', escapeHtml(valueOf('field.fileSize') || '1.4 MB')],
          ['Owner', escapeHtml(requesterName || 'Workflow Owner')],
        ]);
      case 'doc.link':
        return dsButton(
          c,
          'Download Document',
          valueOf('field.documentUrl') || formUrl || '#',
          'secondary',
        );
      case 'sec.otp': {
        const otpCode = valueOf('field.otpCode') || valueOf('field.verificationCode') || '482916';
        const expiryText = valueOf('field.expiryMinutes') || valueOf('task.dueAt') || '15 minutes';
        return dsBlock(
          c,
          `<div style="text-align:center;">
            <div style="font-size:11px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:${c.muted};">One-Time Verification Code</div>
            <div style="margin:10px 0 8px 0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:28px;font-weight:700;letter-spacing:6px;color:${c.heading};">${escapeHtml(otpCode)}</div>
            <div style="font-size:12px;color:${c.muted};">Valid for ${escapeHtml(expiryText)}. Never share this code with anyone.</div>
          </div>`,
          `background-color:${c.surface};border-left:4px solid ${c.primary};`,
        );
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
          dsButton(c, 'Verify Account', taskUrl, 'primary')
        );
      case 'sec.reset':
        return (
          dsAlert(
            c,
            'warning',
            'Password & Credential Reset',
            `A credential reset was requested for ${requesterName || valueOf('level.assignees') || 'your account'}. Expires in ${valueOf('field.expiryMinutes') || '15 minutes'}.`,
          ) +
          dsGap(12) +
          dsButton(c, 'Reset Credentials', taskUrl, 'primary')
        );
      case 'sec.expiry':
        return dsAlert(
          c,
          'warning',
          'Time-Sensitive Authorization Notice',
          `For your security, this verification link or token expires in ${valueOf('field.expiryMinutes') || valueOf('task.dueAt') || '15 minutes'}.`,
        );
      case 'sec.login':
        return dsKv(c, [
          ['Account', escapeHtml(requesterName || valueOf('level.assignees') || 'Corporate User')],
          ['Activity', 'Workflow Portal Sign-In'],
          [
            'Device / Location',
            escapeHtml(valueOf('field.deviceInfo') || 'Corporate Browser • Riyadh, SA'),
          ],
          [
            'Timestamp',
            escapeHtml(valueOf('task.assignedAt') || valueOf('request.submittedAt') || 'Just now'),
          ],
        ]);
      case 'sec.alert':
        return dsAlert(
          c,
          'error',
          'Security Alert — Unrecognized Activity',
          `If you did not initiate this request on ${valueOf('field.deviceInfo') || 'this device'}, contact Zamil IT Security immediately.`,
        );
      case 'sec.activate':
        return (
          dsAlert(
            c,
            'success',
            'Activate Your Workflow Access',
            'Complete activation to begin reviewing and approving requests in Workflow Manager.',
          ) +
          dsGap(12) +
          dsButton(c, 'Activate Account', taskUrl, 'primary')
        );
      case 'sec.access':
        return dsKv(c, [
          ['Access Grant', escapeHtml(valueOf('level.name') || 'Workflow Reviewer')],
          ['Scope', escapeHtml(buValue || 'Zamil Digitalization')],
          ['Granted By', escapeHtml(valueOf('action.actorName') || 'System Administrator')],
        ]);
      case 'kpi.card': {
        const targetVal = valueOf('field.targetValue') || '95%';
        const actualVal =
          valueOf('field.actualValue') ||
          valueOf('field.completionRate') ||
          (badgeTone === 'success' ? '100%' : '82%');
        return dsKpi(
          c,
          'SLA Completion Rate',
          actualVal,
          `Target ${targetVal}`,
          badgeTone === 'error' ? 'error' : 'success',
        );
      }
      case 'kpi.group': {
        const completedCount = valueOf('field.completedCount') || '48';
        const pendingCount = valueOf('field.pendingCount') || '12';
        const overdueCount = valueOf('field.overdueCount') || '3';
        return dsColumns(c, [
          dsKpi(c, 'Completed', completedCount, 'On time', 'success'),
          dsKpi(c, 'Pending', pendingCount, 'In queue', 'warning'),
          dsKpi(c, 'Overdue', overdueCount, 'Attention', 'error'),
        ]);
      }
      case 'kpi.percent': {
        const ratePercent =
          valueOf('field.completionRate') || (badgeTone === 'success' ? '100%' : '82%');
        const targetVal = valueOf('field.targetValue') || '95%';
        const rateNum = Number(String(ratePercent).replace(/[^0-9.]/g, '')) || 82;
        return dsKpi(
          c,
          'Completion Rate',
          ratePercent,
          `SLA benchmark ${targetVal}`,
          rateNum >= 80 ? 'success' : 'warning',
        );
      }
      case 'kpi.target': {
        const targetVal = valueOf('field.targetValue') || '95%';
        const actualVal =
          valueOf('field.actualValue') ||
          valueOf('field.completionRate') ||
          (badgeTone === 'success' ? '100%' : '82%');
        return dsColumns(c, [
          dsKpi(c, 'Actual Performance', actualVal, statusText, 'info'),
          dsKpi(c, 'Target Threshold', targetVal, 'Policy SLA', 'neutral'),
        ]);
      }
      case 'kpi.variance': {
        const targetVal = valueOf('field.targetValue') || '95%';
        const varianceVal = valueOf('field.varianceValue') || '+4.2%';
        return dsKpi(
          c,
          'SLA Variance',
          varianceVal,
          `vs ${targetVal} target`,
          String(varianceVal).startsWith('-') ? 'error' : 'success',
        );
      }
      case 'kpi.progress': {
        const ratePercent =
          valueOf('field.completionRate') || (badgeTone === 'success' ? '100%' : '82%');
        const rateNum = Number(String(ratePercent).replace(/[^0-9.]/g, '')) || 82;
        return dsBlock(
          c,
          dsProgress(
            c,
            `Workflow SLA Progress (${rateNum}%)`,
            rateNum,
            rateNum >= 80 ? 'success' : 'progress',
          ),
        );
      }
      case 'kpi.summary': {
        const completedCount = valueOf('field.completedCount') || '48';
        const pendingCount = valueOf('field.pendingCount') || '12';
        const overdueCount = valueOf('field.overdueCount') || '3';
        return dsBlock(
          c,
          dsTitle(c, 'Executive KPI Summary', 15) +
            dsGap(6) +
            dsText(
              c,
              `<strong>${escapeHtml(completedCount)}</strong> requests completed, <strong>${escapeHtml(pendingCount)}</strong> pending review, and <strong>${escapeHtml(overdueCount)}</strong> overdue across ${escapeHtml(buValue || 'all business units')}.`,
              'margin:0;',
            ),
        );
      }
      case 'kpi.comparison': {
        const targetVal = valueOf('field.targetValue') || '95%';
        const actualVal = valueOf('field.actualValue') || valueOf('field.completionRate') || '82%';
        const pendingCount = valueOf('field.pendingCount') || '12';
        const overdueCount = valueOf('field.overdueCount') || '3';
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
        );
      }
      case 'kpi.breakdown': {
        const completedCount = valueOf('field.completedCount') || '48';
        const pendingCount = valueOf('field.pendingCount') || '12';
        const overdueCount = valueOf('field.overdueCount') || '3';
        return dsDataTable(
          c,
          ['Category', 'Count', 'Share'],
          [
            ['Approved / Completed', escapeHtml(completedCount), '76%'],
            ['Pending Review', escapeHtml(pendingCount), '19%'],
            ['Overdue / Returned', escapeHtml(overdueCount), '5%'],
          ],
          { stripe: true },
        );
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
        );
      case 'ui.divider':
        return dsDivider(c);
      case 'ui.signature':
        return (
          dsText(c, 'Regards,') +
          dsGap(6) +
          dsText(c, escapeHtml(requesterName || 'Workflow Manager'), 'font-weight:700;') +
          dsMuted(c, escapeHtml(buValue || 'Zamil Digitalization'))
        );
      default:
        return '';
    }
  };

  const bodyText = (text) =>
    (text ?? '').replace(TOKEN, (_, name) => {
      if (name === 'lines') return linesText();
      if (name === 'history') return historyText();
      if (name.startsWith('table.')) return numberedTableText(Number(name.slice(6)) - 1);
      if (isComponentToken(name)) return `[${name}]`;
      return valueOf(name);
    });

  const bodyHtml = (text) =>
    (text ?? '')
      .split(/\n\s*\n/)
      .map((paragraph) => {
        const trimmed = paragraph.trim();
        const solo = trimmed.match(/^\{\{\s*([a-zA-Z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)?)\s*\}\}$/);
        if (solo && (isComponentToken(solo[1]) || solo[1] === 'lines' || solo[1] === 'history')) {
          const rendered =
            solo[1] === 'lines'
              ? linesHtml()
              : solo[1] === 'history'
                ? historyHtml()
                : solo[1].startsWith('table.')
                  ? numberedTableHtml(Number(solo[1].slice(6)) - 1)
                  : componentHtml(solo[1]);
          return `<div style="margin:0 0 14px;">${rendered}</div>`;
        }
        let html = '';
        let last = 0;
        for (const match of paragraph.matchAll(TOKEN)) {
          html += escapeHtml(paragraph.slice(last, match.index)).replace(/\n/g, '<br>');
          const name = match[1];
          html +=
            name === 'lines'
              ? linesHtml()
              : name === 'history'
                ? historyHtml()
                : name.startsWith('table.')
                  ? numberedTableHtml(Number(name.slice(6)) - 1)
                  : isComponentToken(name)
                    ? componentHtml(name)
                    : name.startsWith('link.')
                      ? linkHtml(name)
                      : escapeHtml(valueOf(name));
          last = match.index + match[0].length;
        }
        html += escapeHtml(paragraph.slice(last)).replace(/\n/g, '<br>');
        return dsText(c, html, 'margin:0 0 12px;');
      })
      .join('');

  const prefix = test ? '[TEST] ' : '';
  const subject =
    prefix +
    [subjectOf(config.subject.en), subjectOf(config.subject.ar)].filter(Boolean).join(' | ');
  const sections = [
    { dir: 'ltr', lang: 'en', body: config.body.en },
    ...(config.body.ar ? [{ dir: 'rtl', lang: 'ar', body: config.body.ar }] : []),
  ];
  const text =
    sections.map((s) => bodyText(s.body)).join('\n\n— — —\n\n') +
    '\n\nThis is an automated email from Workflow Manager. Links require sign-in.';

  const hasCard = sections.some((s) => /\{\{\s*card\.request\s*\}\}/.test(s.body ?? ''));
  const hasCta = sections.some((s) =>
    /\{\{\s*(?:link\.(?:task|form)|btn\.[a-zA-Z0-9]+)\s*\}\}/.test(s.body ?? ''),
  );

  const heroBand =
    dsTitle(c, escapeHtml(meta.title), 22) +
    dsGap(4) +
    dsText(
      c,
      escapeHtml(meta.subtitle),
      `color:${c.secondaryText};font-size:15px;line-height:22px;`,
    ) +
    dsGap(10) +
    dsBadge(c, badgeTone, statusText) +
    dsGap(14) +
    dsDivider(c) +
    dsGap(14);

  const autoSummary =
    !hasCard && summaryRows.length
      ? dsGap(8) + dsGroup(c, 'Request summary', dsKv(c, summaryRows))
      : '';

  const autoAction =
    !hasCta && /^https?:\/\//i.test(taskUrl)
      ? dsGap(14) +
        dsGroup(
          c,
          meta.actionRequired ? 'Required action' : 'Request details',
          dsButton(c, meta.ctaLabel, taskUrl, meta.actionRequired ? 'primary' : 'secondary'),
        )
      : '';

  const content =
    (test
      ? dsAlert(c, 'info', 'Test preview', 'Test message — not a real request.') + dsGap(14)
      : '') +
    heroBand +
    sections
      .map(
        (s) =>
          `<div dir="${s.dir}" lang="${s.lang}" style="margin-bottom:14px;">${bodyHtml(s.body)}</div>`,
      )
      .join(dsDivider(c) + dsGap(12)) +
    autoSummary +
    autoAction;

  const html = wrapDesignSystemEmail(content, design, {
    preheader:
      design.preheader ||
      `${meta.title}: ${valueOf('form.name')} ${valueOf('request.reference')}`.trim(),
    logoUrl: resolveLogoUrl(context, design),
    blockImages: Boolean(context.blockImages),
  });

  return { subject, text, html };
}

/** Example context for previews and test-sends (clearly fictional values). */
export function sampleContext({
  formName = 'Personnel Requisition',
  formCode = 'PERSONNEL_REQUISITION',
  fields = {},
  linkBase = null,
  lines,
  history,
  eventCode = null,
} = {}) {
  const base = linkBase ? linkBase.replace(/\/+$/, '') : 'https://app.example.invalid';
  const defaultStatus =
    eventCode === 'APPROVED'
      ? 'Approved'
      : eventCode === 'REJECTED'
        ? 'Rejected'
        : eventCode === 'AUTO_APPROVED'
          ? 'Auto Approved'
          : eventCode === 'SUBMITTED'
            ? 'Submitted'
            : 'Pending approval';
  return {
    eventCode,
    linkBase: base,
    values: {
      'form.name': formName,
      'form.code': formCode,
      'request.reference': 'REQ-000123',
      'request.status': defaultStatus,
      'request.submittedAt': '03 Dec 2026, 09:15 AST',
      'request.title': fields?.jobTitle || 'Senior Production Engineer',
      'request.businessUnit': fields?.division || 'IPP BU',
      'request.remarks': 'Budget confirmed under Q4 operations allocation.',
      'requester.name': 'Sample Requester',
      'requester.number': 'EMP-1042',
      'level.name': 'Department approval',
      'task.assignee': 'Khalid Ali',
      'task.dueAt': '05 Dec 2026',
      'action.name': eventCode === 'REJECTED' ? 'Rejected' : 'Approved',
      'action.actor': 'Khalid Ali',
      'action.comment': 'Verified against approved department budget.',
      'rfi.question': 'Please confirm the budget line.',
      'rfi.answer': 'Budget line 4410 confirmed.',
    },
    fields,
    links: { task: `${base}/workflow-manager-v2`, form: `${base}/workflow-manager-v2` },
    lines: lines ?? [
      { label: 'Detail lines', columns: ['Item', 'Quantity'], rows: [['Sample item', 1]] },
    ],
    history: history ?? [
      {
        label: 'Approval history',
        columns: ['When', 'Who', 'Action', 'Comment'],
        rows: [
          ['2026-11-25 09:30', 'Sample Requester', 'SUBMITTED', 'Request submitted'],
          ['2026-11-25 10:05', 'Sample Approver', 'APPROVED', 'Looks good'],
        ],
      },
    ],
  };
}

const GLOBAL_DEFAULT_WHO = Object.freeze({
  SUBMITTED: 'REQUESTER',
  TASK_ASSIGNED: 'TASK_ASSIGNEES',
  REMINDER: 'TASK_ASSIGNEES',
  ESCALATED: 'ESCALATION_TARGET',
  TRANSFERRED: 'TASK_ASSIGNEES',
  FYI: 'FYI_RECIPIENTS',
  RFI_REQUESTED: 'RFI_RECIPIENT',
  RFI_ANSWERED: 'RFI_REQUESTER',
  APPROVED: 'REQUESTER',
  REJECTED: 'REQUESTER',
  RETURNED: 'REQUESTER',
  CANCELLED: 'REQUESTER',
});

const GLOBAL_STARTER_COPY = Object.freeze({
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
});

/**
 * Unified Zamil Corporate Design System configuration usable by any form across all workflow events.
 * Uses only closed-vocabulary and Design System tokens (zero form-specific {{field.*}} placeholders).
 */
export function globalTemplateConfigFor(eventCode, { isGlobal = true, recipients = null } = {}) {
  const who = GLOBAL_DEFAULT_WHO[eventCode] ?? 'REQUESTER';
  const copy = GLOBAL_STARTER_COPY[eventCode] ?? GLOBAL_STARTER_COPY.SUBMITTED;
  return {
    subject: { en: copy.subject, ar: null },
    body: { en: copy.body, ar: null },
    recipients: recipients ?? { to: [{ type: 'CONTEXT', who }], cc: [], bcc: [] },
    tables: [],
    design: { theme: 'zamil-corporate', mode: 'light', width: '680' },
    isGlobal: Boolean(isGlobal),
  };
}
