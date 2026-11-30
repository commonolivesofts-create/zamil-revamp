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
});

const TOKEN = /\{\{\s*([a-zA-Z][a-zA-Z0-9]*(?:\.[a-zA-Z][a-zA-Z0-9]*)?)\s*\}\}/g;
const STRAY_BRACES = /\{\{|\}\}/;

/** Placeholders used in a text (names, in order of first use). */
export function placeholdersOf(text) {
  const names = [];
  for (const match of String(text ?? '').matchAll(TOKEN))
    if (!names.includes(match[1])) names.push(match[1]);
  return names;
}

export const fieldPlaceholders = (config) =>
  [config.subject.en, config.subject.ar, config.body.en, config.body.ar]
    .flatMap(placeholdersOf)
    .filter((name) => name.startsWith('field.'))
    .map((name) => name.slice('field.'.length));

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
      if ((name === 'lines' || name === 'history') && path.startsWith('subject')) {
        findings.push(
          finding(
            'ERROR',
            path,
            name === 'lines' ? 'LINES_IN_SUBJECT' : 'HISTORY_IN_SUBJECT',
            `{{${name}}} can only be used in the body.`,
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
// One shared, self-contained shell for every workflow email. Only constant brand markup goes here;
// template content is rendered separately and is always escaped before it is placed inside.
// White + light green Zamil palette; dark green is used sparingly for the logotype and tables.
const BRAND = Object.freeze({
  green: '#0b4a36',
  light: '#63ad7b',
  pale: '#e9f5ee',
  bg: '#f4f7f5',
  ink: '#18231d',
  muted: '#5c6b63',
  line: '#e3ece7',
});
const wrapEmailHtml = (content) =>
  '<div style="background:' +
  BRAND.bg +
  ';padding:24px 12px;font-family:Segoe UI,Arial,sans-serif">' +
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid ' +
  BRAND.line +
  ';border-radius:12px">' +
  '<tr><td style="padding:18px 20px;background:#ffffff;border-bottom:3px solid ' +
  BRAND.light +
  '">' +
  '<table role="presentation" cellpadding="0" cellspacing="0"><tr>' +
  '<td style="width:36px;height:36px;background:' +
  BRAND.pale +
  ';border:1px solid ' +
  BRAND.light +
  ';border-radius:10px;color:' +
  BRAND.green +
  ';font-size:14px;font-weight:800;text-align:center;vertical-align:middle">ZP</td>' +
  '<td style="padding-left:10px;color:' +
  BRAND.green +
  ';font-size:15px;font-weight:700;vertical-align:middle">Zamil Plastics' +
  '<span style="font-weight:400;color:' +
  BRAND.muted +
  '"> · Zamil Digitalization</span></td>' +
  '</tr></table></td></tr>' +
  '<tr><td style="padding:20px;color:' +
  BRAND.ink +
  ';font-size:14px;line-height:1.5">' +
  content +
  '</td></tr>' +
  '<tr><td style="padding:12px 20px;background:' +
  BRAND.bg +
  ';border-top:1px solid ' +
  BRAND.line +
  ';color:' +
  BRAND.muted +
  ';font-size:12px">This message was sent by the Zamil Digitalization workflow. Links require sign-in.</td></tr>' +
  '</table></div>';

export const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

const plainValue = (value) =>
  value === null || value === undefined || value === '' ? '' : String(value);

/**
 * Renders one template for one event context:
 *   context = { values: { 'form.name': ..., ... }, fields: { key: value }, fieldLabels,
 *               links: { task, form }, lines: [{ label, columns: [label], rows: [[value]] }] }
 * Returns { subject, text, html }. Every value is escaped; unknown or empty values render empty.
 */
export function renderTemplate(config, context, { test = false } = {}) {
  const valueOf = (name) => {
    if (name.startsWith('field.')) return plainValue(context.fields?.[name.slice('field.'.length)]);
    if (name === 'link.task') return plainValue(context.links?.task);
    if (name === 'link.form') return plainValue(context.links?.form);
    return plainValue(context.values?.[name]);
  };
  const subjectOf = (text) =>
    (text ?? '')
      .replace(TOKEN, (_, name) => (name === 'lines' || name === 'history' ? '' : valueOf(name)))
      .replace(/\s+/g, ' ')
      .trim();
  // Authored tables (config.tables) and the request's mapped detail lines share one renderer.
  const allTables = () => [...(config.tables ?? []), ...(context.lines ?? [])];
  const tablesText = (tables) =>
    tables
      .map(
        (table) =>
          `${table.label}\n${[table.columns, ...table.rows].map((row) => row.map(plainValue).join(' | ')).join('\n')}`,
      )
      .join('\n\n');
  const tableHtml = (table) =>
    `<table style="border-collapse:collapse;width:100%;margin:10px 0 14px;font-size:12.5px;border:1px solid #d0d5dd"><caption style="text-align:start;font-weight:700;color:#0b4a36;padding:4px 0">${escapeHtml(table.label)}</caption>` +
    `<thead><tr>${table.columns.map((c) => `<th style="background:#0b4a36;color:#ffffff;border:1px solid #0b4a36;padding:6px 8px;text-align:start">${escapeHtml(c)}</th>`).join('')}</tr></thead>` +
    `<tbody>${table.rows.map((row, index) => `<tr style="background:${index % 2 ? '#f4f7f5' : '#ffffff'}">${row.map((v) => `<td style="border:1px solid #e3ece7;padding:6px 8px">${escapeHtml(plainValue(v))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const linesText = () => tablesText(allTables());
  const linesHtml = () => allTables().map(tableHtml).join('');
  const historyText = () => tablesText(context.history ?? []);
  const historyHtml = () => (context.history ?? []).map(tableHtml).join('');
  const linkHtml = (name) => {
    const url = valueOf(name);
    if (!/^https?:\/\//i.test(url)) return escapeHtml(url);
    const label = name === 'link.task' ? 'Open the task' : 'Open the form';
    return `<a href="${escapeHtml(url)}">${label}</a>`;
  };
  const bodyText = (text) =>
    (text ?? '').replace(TOKEN, (_, name) => {
      if (name === 'lines') return linesText();
      if (name === 'history') return historyText();
      return valueOf(name);
    });
  const bodyHtml = (text) =>
    (text ?? '')
      .split(/\n\s*\n/)
      .map((paragraph) => {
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
                : name.startsWith('link.')
                  ? linkHtml(name)
                  : escapeHtml(valueOf(name));
          last = match.index + match[0].length;
        }
        html += escapeHtml(paragraph.slice(last)).replace(/\n/g, '<br>');
        return `<p style="margin:0 0 12px">${html}</p>`;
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
    '\n\nThis message was sent by the Zamil Digitalization workflow. Links require sign-in.';
  const content =
    (test
      ? '<p style="padding:8px 12px;background:#e9f5ee;border-left:3px solid #63ad7b;border-radius:6px;color:#0b4a36">Test message — not a real request.</p>'
      : '') +
    sections
      .map(
        (s) =>
          `<div dir="${s.dir}" lang="${s.lang}" style="margin-bottom:16px">${bodyHtml(s.body)}</div>`,
      )
      .join('<hr style="border:0;border-top:1px solid #eaecf0">');
  // The same branded shell is used by previews, test sends and delivered requests.
  const html = wrapEmailHtml(content);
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
} = {}) {
  const base = linkBase ? linkBase.replace(/\/+$/, '') : 'https://app.example.invalid';
  return {
    values: {
      'form.name': formName,
      'form.code': formCode,
      'request.reference': 'REQ-000123',
      'request.status': 'In approval',
      'request.submittedAt': '2026-11-25 09:30',
      'requester.name': 'Sample Requester',
      'requester.number': '0000',
      'level.name': 'Direct supervisor',
      'task.assignee': 'Sample Approver',
      'task.dueAt': '2026-11-27 09:30',
      'action.name': 'Approved',
      'action.actor': 'Sample Approver',
      'action.comment': 'Sample comment for this action.',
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
