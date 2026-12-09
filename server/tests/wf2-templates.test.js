/*
 * Workflow Manager V2 — M4b email templates: placeholder rules and safe bilingual rendering, the
 * template API (versions, maker/checker, preview, test-send only to the signed-in user), the
 * workflow's email choices, and the additive workflow method of the shared SMTP delivery
 * (test mailbox redirection on the verified TEST database).
 */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createSmtpDelivery } from '../src/modules/notifications/smtpDelivery.js';
import {
  TEMPLATE_EVENTS,
  fieldPlaceholders,
  globalTemplateConfigFor,
  placeholdersOf,
  renderTemplate,
  sampleContext,
  validateTemplate,
} from '../src/modules/workflow-manager-v2/templates/templateModel.js';
import { setupWf2 } from './helpers/wf2Setup.js';

const CONFIG = () => ({
  subject: {
    en: '{{form.name}} {{request.reference}} needs your approval',
    ar: 'طلب {{request.reference}}',
  },
  body: {
    en: 'Dear {{task.assignee}},\n\nDivision: {{field.division}}\n\n{{lines}}\n\n{{link.task}}',
    ar: 'السلام عليكم {{task.assignee}}',
  },
  recipients: { to: [{ type: 'CONTEXT', who: 'TASK_ASSIGNEES' }], cc: [], bcc: [] },
});
const codes = (findings, severity) =>
  findings.filter((f) => !severity || f.severity === severity).map((f) => f.code);

describe('V2 template rules and rendering', () => {
  it('lists placeholders and field placeholders', () => {
    assert.deepEqual(placeholdersOf('{{ form.name }} {{field.amount}} {{form.name}}'), [
      'form.name',
      'field.amount',
    ]);
    assert.deepEqual(fieldPlaceholders(CONFIG()), ['division']);
  });

  it('validates placeholders, context and recipients', () => {
    assert.deepEqual(codes(validateTemplate(CONFIG(), 'TASK_ASSIGNED')), []);
    const bad = CONFIG();
    bad.subject.en = '{{lines}} {{unknown.thing}} {{form.name';
    bad.body.en = '{{rfi.answer}} {{field.nope}}';
    bad.recipients = { to: [], cc: [{ type: 'CONTEXT', who: 'RFI_REQUESTER' }], bcc: [] };
    const findings = validateTemplate(bad, 'TASK_ASSIGNED', [{ key: 'division' }]);
    assert.deepEqual(codes(findings, 'ERROR').sort(), [
      'FIELD_PLACEHOLDER_UNKNOWN',
      'LINES_IN_SUBJECT',
      'PLACEHOLDER_MALFORMED',
      'PLACEHOLDER_UNKNOWN',
      'RECIPIENTS_MISSING',
    ]);
    assert.deepEqual(codes(findings, 'WARNING').sort(), [
      'PLACEHOLDER_OUT_OF_CONTEXT',
      'RECIPIENT_OUT_OF_CONTEXT',
    ]);
  });

  it('warns when the same recipient is listed twice', () => {
    const config = CONFIG();
    config.recipients = {
      to: [{ type: 'CONTEXT', who: 'REQUESTER' }],
      cc: [
        { type: 'CONTEXT', who: 'REQUESTER' },
        { type: 'CONTEXT', who: 'PRIOR_APPROVERS' },
      ],
      bcc: [],
    };
    const duplicate = validateTemplate(config, 'APPROVED').filter(
      (f) => f.code === 'RECIPIENT_DUPLICATE',
    );
    assert.deepEqual(
      duplicate.map((f) => [f.path, f.message]),
      [['recipients.cc[0]', 'The requester is already in TO. Keep each recipient once.']],
    );
  });

  it('renders bilingual, escaped messages in a fixed layout', () => {
    const context = sampleContext({
      fields: { division: '<img src=x onerror=alert(1)>' },
      linkBase: 'https://app.example.com/',
    });
    const config = CONFIG();
    config.body.en = '<b>bold?</b> {{field.division}}\n\n{{link.task}}\n\n{{lines}}';
    const { subject, text, html } = renderTemplate(config, context, { test: true });
    assert.equal(
      subject,
      '[TEST] Personnel Requisition REQ-000123 needs your approval | طلب REQ-000123',
    );
    assert.ok(!html.includes('<img src=x'), 'field HTML is escaped');
    assert.ok(html.includes('&lt;b&gt;bold?&lt;/b&gt;'), 'configured text never becomes markup');
    assert.ok(
      html.includes('&lt;img src=x onerror=alert(1)&gt;'),
      'field markup is escaped in body and metadata',
    );
    assert.ok(
      html.includes('href="https://app.example.com/workflow-manager-v2"') &&
        html.includes('>Open the task</a>'),
      'task action button link rendered',
    );
    assert.ok(html.includes('dir="rtl"') && html.includes('lang="ar"'));
    assert.ok(html.includes('<table'), 'detail lines render as a table');
    assert.ok(
      html.includes('Zamil Digitalization') &&
        html.includes('Workflow Manager v1.1.0') &&
        html.includes('https://app.example.com/zamil-logo.png'),
      'design system header with accessible company logo',
    );
    assert.ok(html.includes('background-color:#146B36'), 'Zamil Corporate primary bar');
    assert.ok(html.includes('background-color:#F1F3F5'), 'Design System neutral outer canvas');
    assert.ok(html.includes('Request summary'), 'standard request summary block');
    assert.ok(html.includes('Zamil Plastic Industries Co.'), 'Design System corporate footer');
    assert.ok(html.includes('class="zrv-mail-btn"'), 'styled action button wrapper');
    assert.ok(text.includes('Sample item | 1'));
    assert.ok(text.includes('Links require sign-in'));
  });

  it('renders authored detail tables and the approval history table', () => {
    const config = CONFIG();
    config.body.en = 'Details\n\n{{lines}}\n\nHistory\n\n{{history}}';
    config.tables = [
      {
        label: 'Costs',
        columns: ['Item', 'Value', 'Note'],
        rows: [
          ['Basic salary', '5000', 'Per month'],
          ['Housing', '1500', ''],
        ],
      },
    ];
    const { html, text } = renderTemplate(config, sampleContext(), { test: true });
    assert.ok(html.includes('Basic salary') && html.includes('5000'), 'authored table rendered');
    assert.ok(
      html.includes('Approval history') && html.includes('SUBMITTED'),
      'history table rendered',
    );
    assert.ok(html.includes('background-color:#F1F3F5'), 'tables use Design System table header');
    assert.ok(text.includes('Costs') && text.includes('Basic salary | 5000 | Per month'));
  });

  it('renders Email Design System themes, modes, widths, and components (buttons, messages, cards, timeline)', () => {
    const events = [
      ['TASK_ASSIGNED', 'Approval Request', '#80510F', 'View request'],
      ['APPROVED', 'Request Approved', '#236344', 'View details'],
      ['REJECTED', 'Request Rejected', '#9B343B', 'View details'],
      ['REMINDER', 'Pending Approval Reminder', '#80510F', 'View request'],
      ['AUTO_APPROVED', 'Auto-Approval Notification', '#275A83', 'View details'],
      ['SUBMITTED', 'Request Submitted Confirmation', '#275A83', 'View details'],
      ['TRANSFERRED', 'Workflow Forwarded to Next Approver', '#80510F', 'View request'],
    ];

    for (const [eventCode, expectedHeading, expectedSemanticColor, expectedCta] of events) {
      const ctx = sampleContext({ linkBase: 'https://portal.zamil.test', eventCode });
      const { html, text } = renderTemplate(
        {
          subject: { en: `${expectedHeading}: {{request.reference}}`, ar: null },
          body: {
            en: 'Dear {{requester.name}},\n\nPlease note update for {{form.name}} ({{request.reference}}).',
            ar: null,
          },
        },
        ctx,
        { eventCode },
      );

      assert.ok(html.includes('https://portal.zamil.test/zamil-logo.png'), `${eventCode} logo url`);
      assert.ok(html.includes(expectedHeading), `${eventCode} header title`);
      assert.ok(html.includes(expectedSemanticColor), `${eventCode} semantic token color`);
      assert.ok(html.includes('Request summary'), `${eventCode} request summary card`);
      assert.ok(html.includes('Request number'), `${eventCode} request number label`);
      assert.ok(html.includes('Request type'), `${eventCode} request type label`);
      assert.ok(html.includes(expectedCta), `${eventCode} CTA label`);
      assert.ok(
        html.includes('automated email from Workflow Manager'),
        `${eventCode} footer notice`,
      );
      assert.ok(text.includes('Links require sign-in'), `${eventCode} text footer`);
    }

    const componentConfig = {
      subject: { en: 'Action: {{form.name}} {{btn.primary}}', ar: null },
      body: {
        en: '{{msg.warning}}\n\n{{card.stage}}\n\n{{btn.actions}}\n\n{{wf.timeline}}\n\n{{ui.divider}}\n\n{{ui.signature}}',
        ar: null,
      },
      recipients: { to: [{ type: 'CONTEXT', who: 'TASK_ASSIGNEES' }], cc: [], bcc: [] },
      design: { theme: 'imperial-navy', mode: 'dark', width: '800' },
    };
    const findings = validateTemplate(componentConfig, 'TASK_ASSIGNED');
    assert.ok(
      findings.some((f) => f.code === 'COMPONENT_IN_SUBJECT'),
      'rejects component tokens inside subject',
    );
    const rendered = renderTemplate(
      { ...componentConfig, subject: { en: 'Action: {{form.name}}', ar: null } },
      sampleContext({ linkBase: 'https://portal.zamil.test', eventCode: 'TASK_ASSIGNED' }),
      { eventCode: 'TASK_ASSIGNED' },
    );
    assert.ok(rendered.html.includes('#A9C4E2'), 'Imperial Navy dark mode primary token applied');
    assert.ok(rendered.html.includes('max-width:800px'), '800px email width applied');
    assert.ok(rendered.html.includes('Attention required'), 'msg.warning alert rendered');
    assert.ok(rendered.html.includes('Current stage'), 'card.stage rendered');
    assert.ok(
      rendered.html.includes('>Approve</a>') && rendered.html.includes('>Reject</a>'),
      'btn.actions rendered both buttons',
    );
    assert.ok(rendered.html.includes('SUBMITTED'), 'wf.timeline rendered workflow steps');
  });

  it('validates and interpolates dynamic fields inside custom table cells and {{table.N}} tokens', () => {
    const tableConfig = {
      subject: { en: 'Approval: {{form.name}}', ar: null },
      body: { en: 'Summary:\n\n{{table.1}}', ar: null },
      recipients: { to: [{ type: 'CONTEXT', who: 'TASK_ASSIGNEES' }], cc: [], bcc: [] },
      tables: [
        {
          label: 'Custom Allocation',
          columns: ['Field', 'Value'],
          rows: [
            ['Requested By', '{{requester.name}}'],
            ['Division', '{{field.division}}'],
            ['Budget', '{{field.missingKey}}'],
          ],
          style: { stripe: true, bordered: true, compact: true },
        },
      ],
    };

    assert.deepEqual(fieldPlaceholders(tableConfig), ['division', 'missingKey']);
    const tableFindings = validateTemplate(tableConfig, 'TASK_ASSIGNED', [{ key: 'division' }]);
    assert.ok(
      tableFindings.some(
        (f) => f.path === 'tables[0].rows[2][1]' && f.code === 'FIELD_PLACEHOLDER_UNKNOWN',
      ),
      'reports unknown field inside custom table cell',
    );

    const validConfig = {
      ...tableConfig,
      tables: [
        {
          ...tableConfig.tables[0],
          rows: [
            ['Requested By', '{{requester.name}}'],
            ['Division', '{{field.division}}'],
            ['Status', '{{status.badge}}'],
          ],
        },
      ],
    };
    const { html, text } = renderTemplate(
      validConfig,
      sampleContext({ fields: { division: 'FPP BU' }, eventCode: 'TASK_ASSIGNED' }),
      { eventCode: 'TASK_ASSIGNED' },
    );
    assert.ok(html.includes('Custom Allocation'), 'custom table heading rendered');
    assert.ok(html.includes('Sample Requester'), 'requester.name resolved inside table cell');
    assert.ok(html.includes('FPP BU'), 'field.division resolved inside table cell');
    assert.ok(html.includes('Pending approval'), 'status.badge rendered inside table cell');
    assert.ok(text.includes('Division | FPP BU'), 'plain text table resolved cell placeholder');
  });

  it('validates and renders typography, status indicators, document, security, and KPI components', () => {
    const config = {
      subject: { en: 'Security & KPI digest for {{request.reference}}', ar: null },
      body: {
        en: [
          '{{tx.heading}}',
          '{{tx.greeting}}',
          '{{tx.ordered}}',
          '{{tx.list}}',
          '{{status.success}}',
          '{{status.warning}}',
          '{{status.error}}',
          '{{status.info}}',
          '{{status.progress}}',
          '{{status.neutral}}',
          '{{doc.card}}',
          '{{doc.revision}}',
          '{{sec.otp}}',
          '{{sec.alert}}',
          '{{kpi.group}}',
          '{{kpi.comparison}}',
          '{{kpi.breakdown}}',
          '{{kpi.bars}}',
          '{{table.1}}',
        ].join('\n\n'),
        ar: null,
      },
      recipients: { to: [{ type: 'CONTEXT', who: 'REQUESTER' }], cc: [], bcc: [] },
      tables: [
        {
          label: 'Matrix',
          columns: ['Status', 'Stage'],
          rows: [
            ['{{status.success}}', 'Finance'],
            ['{{status.error}}', 'Compliance'],
          ],
        },
      ],
    };
    assert.deepEqual(validateTemplate(config, 'SUBMITTED'), []);

    const subjectBlock = {
      ...config,
      subject: { en: '{{kpi.bars}}', ar: null },
      body: { en: 'Body', ar: null },
    };
    assert.ok(
      validateTemplate(subjectBlock, 'SUBMITTED').some((f) => f.code === 'COMPONENT_IN_SUBJECT'),
    );

    const nestedDoc = {
      ...config,
      body: { en: '{{table.1}}', ar: null },
      tables: [{ label: 'Bad', columns: ['Col'], rows: [['{{sec.otp}}']] }],
    };
    assert.ok(
      validateTemplate(nestedDoc, 'SUBMITTED').some((f) => f.code === 'COMPONENT_IN_TABLE'),
    );

    const { html } = renderTemplate(
      config,
      sampleContext({
        fields: {
          fileName: '<script>xss</script>Policy.pdf',
          otpCode: '918273',
          completedCount: '64',
          pendingCount: '11',
          overdueCount: '2',
        },
        eventCode: 'SUBMITTED',
      }),
      { eventCode: 'SUBMITTED' },
    );
    assert.ok(!html.includes('<script>xss</script>'), 'dynamic document field is escaped');
    assert.ok(html.includes('&lt;script&gt;xss&lt;/script&gt;Policy.pdf'));
    assert.ok(html.includes('918273'), 'OTP rendered');
    assert.ok(html.includes('Approved'), 'semantic success badge rendered');
    assert.ok(html.includes('Rejected'), 'semantic error badge rendered');
    assert.ok(html.includes('Workflow Distribution (%)'), 'kpi.bars rendered');
    assert.ok(html.includes('Approved / Completed — 76%'), 'percentage bars rendered');
    assert.ok(html.includes('Completed'), 'kpi.group rendered');
    assert.ok(html.includes('One-Time Verification Code'), 'sec.otp title rendered');
  });

  it('produces valid unified Zamil Design System configs across all 12 workflow events', () => {
    for (const eventCode of TEMPLATE_EVENTS) {
      const cfg = globalTemplateConfigFor(eventCode, { isGlobal: true });
      assert.equal(cfg.isGlobal, true);
      assert.equal(cfg.design.theme, 'zamil-corporate');
      assert.deepEqual(
        validateTemplate(cfg, eventCode),
        [],
        `global config valid for ${eventCode}`,
      );
      const { html } = renderTemplate(cfg, sampleContext({ eventCode }), { eventCode });
      assert.ok(html.includes('Zamil'), `renders corporate header for ${eventCode}`);
    }
  });
});

describe('V2 template API (M4b)', () => {
  let f;
  let sent;
  beforeEach(async () => {
    sent = [];
    const delivery = {
      configured: true,
      resolveRecipient: () => null,
      deliver: async () => {},
      async deliverWorkflowMessage(message) {
        sent.push(message);
        return { address: message.to, redirected: false };
      },
    };
    f = await setupWf2({
      delivery,
      roles: {
        reviewer: [
          'TEMPLATES:VIEW',
          'WORKFLOWS:VIEW',
          'PUBLICATION:APPROVE',
          'PUBLICATION:RELEASE',
        ],
        reader: ['TEMPLATES:VIEW'],
      },
    });
  });
  const ok = (res, status = 200) => {
    assert.equal(res.status, status, JSON.stringify(res.body));
    return res.body.data;
  };
  const vpath = (t, v) => `/templates/${t}/versions/${v}`;

  it('creates a template with a starter draft, saves, previews and publishes it', async () => {
    const template = ok(
      await f.send('post', '/templates', {
        templateCode: 'TASK_ASSIGNED_STANDARD',
        templateName: 'Task assigned',
        eventCode: 'TASK_ASSIGNED',
      }),
      201,
    );
    let version = template.versions[0];
    let detail = ok(await f.get(vpath(template.templateId, version.templateVersionId)));
    assert.deepEqual(codes(detail.findings, 'ERROR'), []);
    detail = ok(
      await f.send('put', vpath(template.templateId, version.templateVersionId), {
        config: CONFIG(),
        rowVersion: version.rowVersion,
      }),
    );
    assert.equal(detail.config.subject.ar, 'طلب {{request.reference}}');

    const preview = ok(
      await f.send(
        'post',
        `${vpath(template.templateId, version.templateVersionId)}/preview`,
        { fields: { division: 'IPP BU' } },
        'reader',
      ),
    );
    assert.ok(preview.html.includes('IPP BU'));
    assert.ok(!preview.subject.startsWith('[TEST]'));

    for (const [action, as] of [
      ['submit', 'admin'],
      ['approve', 'reviewer'],
      ['publish', 'reviewer'],
    ]) {
      detail = ok(
        await f.send(
          'post',
          `${vpath(template.templateId, version.templateVersionId)}/${action}`,
          { rowVersion: detail.rowVersion },
          as,
        ),
      );
    }
    assert.equal(detail.lifecycleState, 'PUBLISHED');
    const list = ok(await f.get('/templates?eventCode=TASK_ASSIGNED'));
    assert.equal(list[0].publishedVersionNo, 1);
    version = ok(
      await f.send('post', `/templates/${template.templateId}/versions`, {
        cloneFromVersionId: detail.templateVersionId,
      }),
      201,
    );
    assert.equal(version.versionNo, 2);
  });

  it('persists Email Design System settings and components through save, draft preview, publish, and delivery', async () => {
    const vocab = ok(await f.get('/lookups/template-vocabulary'));
    for (const token of [
      'btn.primary',
      'btn.actions',
      'msg.warning',
      'card.request',
      'wf.timeline',
    ]) {
      assert.ok(
        vocab.placeholders.some((p) => p.name === token),
        `${token} exposed in production vocabulary`,
      );
    }

    const template = ok(
      await f.send('post', '/templates', {
        templateCode: 'DESIGN_SYSTEM_PROD',
        templateName: 'Design System Template',
        eventCode: 'TASK_ASSIGNED',
      }),
      201,
    );
    const v = template.versions[0];
    const prodConfig = {
      subject: { en: 'Review {{form.name}} {{request.reference}}', ar: null },
      body: {
        en: 'Dear approver,\n\n{{msg.warning}}\n\n{{card.request}}\n\n{{btn.actions}}\n\n{{wf.timeline}}\n\n{{ui.divider}}\n\n{{ui.signature}}',
        ar: null,
      },
      recipients: { to: [{ type: 'CONTEXT', who: 'TASK_ASSIGNEES' }], cc: [], bcc: [] },
      tables: [],
      design: { theme: 'imperial-navy', mode: 'dark', width: '800' },
    };

    let detail = ok(
      await f.send('put', vpath(template.templateId, v.templateVersionId), {
        config: prodConfig,
        rowVersion: v.rowVersion,
      }),
    );
    assert.deepEqual(detail.config.design, prodConfig.design);
    assert.deepEqual(codes(detail.findings, 'ERROR'), []);

    const draftPreview = ok(
      await f.send('post', '/templates/preview-draft', {
        config: prodConfig,
        fields: {},
        eventCode: 'TASK_ASSIGNED',
      }),
    );
    assert.ok(draftPreview.html.includes('#A9C4E2'));
    assert.ok(draftPreview.html.includes('max-width:800px'));

    detail = ok(
      await f.send('post', `${vpath(template.templateId, v.templateVersionId)}/publish-now`, {
        rowVersion: detail.rowVersion,
      }),
    );
    assert.equal(detail.lifecycleState, 'PUBLISHED');

    const testResult = ok(
      await f.send('post', `${vpath(template.templateId, v.templateVersionId)}/test-send`, {
        fields: {},
      }),
    );
    assert.equal(testResult.sent, true);
    assert.equal(sent.length, 1);
    assert.ok(sent[0].html.includes('#A9C4E2'), 'delivered SMTP HTML keeps dark theme palette');
    assert.ok(sent[0].html.includes('max-width:800px'), 'delivered SMTP HTML keeps 800px width');
    assert.ok(sent[0].html.includes('Attention required'), 'delivered HTML renders msg.warning');
    assert.ok(sent[0].html.includes('Request summary'), 'delivered HTML renders card.request');
    assert.ok(
      sent[0].html.includes('>Approve</a>') && sent[0].html.includes('>Reject</a>'),
      'delivered HTML renders btn.actions',
    );
    assert.ok(!/\{\{(?:btn|msg|card|wf|ui)\./.test(sent[0].html), 'no unrendered component tokens');
  });

  it('publishes a template directly, without a review', async () => {
    const template = ok(
      await f.send('post', '/templates', {
        templateCode: 'REQUEST_APPROVED',
        templateName: 'Request approved',
        eventCode: 'APPROVED',
      }),
      201,
    );
    const version = template.versions[0];
    const published = ok(
      await f.send('post', `${vpath(template.templateId, version.templateVersionId)}/publish-now`, {
        rowVersion: version.rowVersion,
      }),
    );
    assert.equal(published.lifecycleState, 'PUBLISHED');
    const list = ok(await f.get('/templates?eventCode=APPROVED'));
    assert.equal(list[0].publishedVersionNo, 1);

    const draftPreview = ok(
      await f.send(
        'post',
        '/templates/preview-draft',
        {
          config: {
            subject: { en: '', ar: '' },
            body: { en: '', ar: '' },
            recipients: { to: [], cc: [], bcc: [] },
            tables: [],
          },
          fields: { division: '', emp_name: 'Ava' },
          history: [],
        },
        'reader',
      ),
    );
    assert.ok(draftPreview.html.includes('Zamil Plastics'));
  });

  it('sends a test only to the signed-in user and only with TEMPLATES:RUN', async () => {
    const template = ok(
      await f.send('post', '/templates', {
        templateCode: 'T1',
        templateName: 'T1',
        eventCode: 'TASK_ASSIGNED',
      }),
      201,
    );
    const version = template.versions[0];
    const path = `${vpath(template.templateId, version.templateVersionId)}/test-send`;
    assert.equal((await f.send('post', path, {}, 'reader')).status, 403);
    const result = ok(await f.send('post', path, { fields: {} }));
    assert.equal(result.sent, true);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, `user.${f.users.admin.employeeNumber}@example.com`);
    assert.ok(sent[0].subject.startsWith('[TEST]'));
    assert.ok(sent[0].html.includes('Test message'));
  });

  it('refuses invalid content, unknown recipients and edits after review', async () => {
    const template = ok(
      await f.send('post', '/templates', {
        templateCode: 'T2',
        templateName: 'T2',
        eventCode: 'REJECTED',
      }),
      201,
    );
    const version = template.versions[0];
    const badShape = await f.send('put', vpath(template.templateId, version.templateVersionId), {
      config: { ...CONFIG(), recipients: { to: [{ type: 'CONTEXT', who: 'EVERYONE' }] } },
      rowVersion: version.rowVersion,
    });
    assert.equal(badShape.status, 400);
    const unknownPerson = ok(
      await f.send('put', vpath(template.templateId, version.templateVersionId), {
        config: {
          ...CONFIG(),
          recipients: { to: [{ type: 'EMPLOYEE', employeeNumber: '9999' }], cc: [], bcc: [] },
        },
        rowVersion: version.rowVersion,
      }),
    );
    assert.ok(codes(unknownPerson.findings, 'ERROR').includes('EMPLOYEE_NOT_CURRENT'));
    const submit = await f.send(
      'post',
      `${vpath(template.templateId, version.templateVersionId)}/submit`,
      { rowVersion: unknownPerson.rowVersion },
    );
    assert.equal(submit.body.error.code, 'VERSION_NOT_VALID');
    const testSend = await f.send(
      'post',
      `${vpath(template.templateId, version.templateVersionId)}/test-send`,
      {},
    );
    assert.equal(testSend.body.error.code, 'TEMPLATE_NOT_VALID');
    assert.equal(
      (
        await f.send('post', '/templates', {
          templateCode: 'T2',
          templateName: 'Dup',
          eventCode: 'REJECTED',
        })
      ).status,
      409,
    );
  });

  it('deletes only a deactivated template and frees its code for reuse', async () => {
    const template = ok(
      await f.send('post', '/templates', {
        templateCode: 'IV_SUBMITTED',
        templateName: 'Interview - submitted',
        eventCode: 'SUBMITTED',
      }),
      201,
    );
    const path = `/templates/${template.templateId}`;
    const del = (as = 'admin', rowVersion = template.rowVersion) =>
      f.send('delete', `${path}?rowVersion=${rowVersion}`, undefined, as);

    // Active templates are still in use; deletion is refused, even for someone with DELETE.
    assert.equal((await del('reader')).status, 403);
    const active = await del();
    assert.equal(active.status, 409);
    assert.equal(active.body.error.code, 'TEMPLATE_ACTIVE');
    assert.equal(
      (
        await f.send('post', '/templates', {
          templateCode: 'IV_SUBMITTED',
          templateName: 'Dup',
          eventCode: 'SUBMITTED',
        })
      ).status,
      409,
    );

    let current = ok(await f.get(path));
    current = ok(await f.send('post', `${path}/deactivate`, { rowVersion: current.rowVersion }));
    assert.equal(current.isActive, false);
    const removed = ok(await del('admin', current.rowVersion));
    assert.deepEqual(removed, { templateId: template.templateId, deleted: true });
    assert.equal((await f.get(path)).status, 404);
    assert.equal(
      (
        await f.send('post', '/templates', {
          templateCode: 'IV_SUBMITTED',
          templateName: 'Interview - submitted',
          eventCode: 'SUBMITTED',
        })
      ).status,
      201,
    );
  });

  it('reports unknown {{field.*}} in the template editor when opened from a form', async () => {
    const form = ok(
      await f.send('post', '/forms', {
        formCode: 'INTERVIEW_ASSESSMENT',
        formName: 'Interview assessment',
        moduleCode: 'HR_FORMS',
        triggerEvents: ['SUBMIT'],
      }),
      201,
    );
    const workflow = ok(
      await f.send('post', '/workflows', { workflowCode: 'IV', workflowName: 'IV workflow' }),
      201,
    );
    const draft = workflow.versions[0];
    const wpath = `/workflows/${workflow.workflowId}/versions/${draft.workflowVersionId}`;
    const current = ok(await f.get(wpath));
    ok(
      await f.send('put', wpath, {
        designMode: current.designMode,
        config: {
          ...current.config,
          fields: [{ key: 'candidate', label: 'Candidate', type: 'STRING', role: null }],
        },
        bindings: [{ formId: form.formId, eventCode: 'SUBMIT', fieldMap: {} }],
        effectiveFrom: null,
        effectiveTo: null,
        rowVersion: current.rowVersion,
      }),
    );

    const template = ok(
      await f.send('post', '/templates', {
        templateCode: 'IV_SUBMITTED',
        templateName: 'Interview - submitted',
        eventCode: 'SUBMITTED',
      }),
      201,
    );
    const version = template.versions[0];
    const bad = CONFIG();
    bad.body.en = 'Hello {{field.candidateName}}';
    bad.subject.en = '{{field.candidateName}}';
    ok(
      await f.send('put', vpath(template.templateId, version.templateVersionId), {
        config: bad,
        rowVersion: version.rowVersion,
      }),
    );
    const checked = ok(
      await f.get(`${vpath(template.templateId, version.templateVersionId)}?formId=${form.formId}`),
    );
    assert.ok(codes(checked.findings, 'ERROR').includes('TEMPLATE_FIELD_UNKNOWN'));
    assert.ok(
      checked.findings.some((f) => f.message.includes('field.candidateName')),
      'names the offending placeholder',
    );

    const good = CONFIG();
    good.body.en = 'Hello {{field.candidate}}';
    good.subject.en = '{{field.candidate}}';
    ok(
      await f.send('put', vpath(template.templateId, version.templateVersionId), {
        config: good,
        rowVersion: checked.rowVersion,
      }),
    );
    const clean = ok(
      await f.get(`${vpath(template.templateId, version.templateVersionId)}?formId=${form.formId}`),
    );
    assert.ok(!codes(clean.findings, 'ERROR').includes('TEMPLATE_FIELD_UNKNOWN'));
  });

  it('checks the email templates a workflow chooses', async () => {
    const template = ok(
      await f.send('post', '/templates', {
        templateCode: 'ASSIGNED',
        templateName: 'Assigned',
        eventCode: 'TASK_ASSIGNED',
      }),
      201,
    );
    let detail = ok(
      await f.send('put', vpath(template.templateId, template.versions[0].templateVersionId), {
        config: CONFIG(),
        rowVersion: 1,
      }),
    );
    const workflow = ok(
      await f.send('post', '/workflows', { workflowCode: 'WF', workflowName: 'WF' }),
      201,
    );
    const draft = workflow.versions[0];
    const wpath = `/workflows/${workflow.workflowId}/versions/${draft.workflowVersionId}`;
    const current = ok(await f.get(wpath));
    let saved = ok(
      await f.send('put', wpath, {
        designMode: 'STANDARD',
        config: { ...current.config, emails: { TASK_ASSIGNED: 'ASSIGNED', REJECTED: 'MISSING' } },
        bindings: [],
        rowVersion: current.rowVersion,
      }),
    );
    assert.deepEqual(codes(saved.findings, 'ERROR').sort(), [
      'TEMPLATE_NOT_PUBLISHED',
      'TEMPLATE_NOT_PUBLISHED',
    ]);
    assert.ok(
      codes(saved.findings, 'WARNING').includes('NO_EMAIL_FOR_EVENT'),
      'no RFI email chosen',
    );

    for (const [action, as] of [
      ['submit', 'admin'],
      ['approve', 'reviewer'],
      ['publish', 'reviewer'],
    ]) {
      detail = ok(
        await f.send(
          'post',
          `${vpath(template.templateId, detail.templateVersionId)}/${action}`,
          { rowVersion: detail.rowVersion },
          as,
        ),
      );
    }
    saved = ok(await f.get(wpath));
    const errors = codes(saved.findings, 'ERROR');
    assert.ok(
      errors.includes('TEMPLATE_FIELD_UNKNOWN'),
      '{{field.division}} is not a field of this workflow',
    );
    assert.ok(errors.includes('TEMPLATE_NOT_PUBLISHED'), 'MISSING still unknown');
  });

  it('applies unified global email standard across all workflows and supports per-form override reset', async () => {
    const wf1 = ok(
      await f.send('post', '/workflows', { workflowCode: 'WF_G1', workflowName: 'WF Global 1' }),
      201,
    );
    const wf2 = ok(
      await f.send('post', '/workflows', { workflowCode: 'WF_G2', workflowName: 'WF Global 2' }),
      201,
    );
    const v2path = `/workflows/${wf2.workflowId}/versions/${wf2.versions[0].workflowVersionId}`;
    const v2cur = ok(await f.get(v2path));
    const customTpl = ok(
      await f.send('post', '/templates', {
        templateCode: 'CUSTOM_ASSIGN',
        templateName: 'Custom Task Assigned',
        eventCode: 'TASK_ASSIGNED',
      }),
      201,
    );
    const cvid = customTpl.versions[0].templateVersionId;
    ok(await f.send('post', `${vpath(customTpl.templateId, cvid)}/publish-now`, { rowVersion: 1 }));
    ok(
      await f.send('put', v2path, {
        designMode: v2cur.designMode,
        config: {
          ...v2cur.config,
          emails: { TASK_ASSIGNED: 'CUSTOM_ASSIGN' },
          emailOverrides: ['TASK_ASSIGNED'],
        },
        bindings: [],
        rowVersion: v2cur.rowVersion,
      }),
    );

    // Apply Global Standard while preserving explicit per-form override first.
    const preserve = ok(
      await f.send('post', '/templates/global-standard', {
        resetOverrides: false,
        overwriteCustom: false,
      }),
    );
    assert.equal(preserve.appliedEvents, TEMPLATE_EVENTS.length);
    assert.equal(preserve.createdTemplates, TEMPLATE_EVENTS.length);
    assert.equal(preserve.updatedWorkflows, 2);

    const v1After = ok(
      await f.get(`/workflows/${wf1.workflowId}/versions/${wf1.versions[0].workflowVersionId}`),
    );
    assert.equal(v1After.config.emails.TASK_ASSIGNED, 'GLOBAL_TASK_ASSIGNED');
    assert.equal(v1After.config.emails.APPROVED, 'GLOBAL_APPROVED');

    const v2Preserved = ok(await f.get(v2path));
    assert.equal(
      v2Preserved.config.emails.TASK_ASSIGNED,
      'CUSTOM_ASSIGN',
      'explicit per-form override kept when resetOverrides=false',
    );
    assert.equal(
      v2Preserved.config.emails.APPROVED,
      'GLOBAL_APPROVED',
      'non-overridden events still receive Global format',
    );

    // Switching custom template globally with resetOverrides=true updates every workflow right away.
    const pushed = ok(
      await f.send('post', `/templates/${customTpl.templateId}/apply-global`, {
        resetOverrides: true,
      }),
    );
    assert.equal(pushed.templateCode, 'CUSTOM_ASSIGN');
    assert.equal(pushed.updatedWorkflows, 2);

    const v1Synced = ok(
      await f.get(`/workflows/${wf1.workflowId}/versions/${wf1.versions[0].workflowVersionId}`),
    );
    const v2Synced = ok(await f.get(v2path));
    assert.equal(v1Synced.config.emails.TASK_ASSIGNED, 'CUSTOM_ASSIGN');
    assert.equal(v2Synced.config.emails.TASK_ASSIGNED, 'CUSTOM_ASSIGN');
    assert.deepEqual(v2Synced.config.emailOverrides, []);

    const summary = ok(await f.get('/templates/global'));
    const assignedSummary = summary.events.find((e) => e.eventCode === 'TASK_ASSIGNED');
    assert.equal(assignedSummary.globalTemplate.templateCode, 'CUSTOM_ASSIGN');
    assert.equal(assignedSummary.customOverrides, 0);
  });
});

describe('shared SMTP delivery — workflow messages', () => {
  const smtp = (override) => ({
    host: 'smtp.example.com',
    port: 587,
    secure: false,
    authMethod: 'PASSWORD',
    user: 'u',
    password: 'p',
    from: { name: 'Workflow', address: 'workflow@example.com' },
    testRecipientOverride: override,
    userCreationTestRecipientOverride: null,
    testDatabaseName: 'TESTDB',
    privilegedDeliveryEnabled: false,
  });
  const transportFor = (sentMail) => () => ({
    sendMail: async (mail) => {
      sentMail.push(mail);
      return { accepted: [mail.to], rejected: [] };
    },
    verify: async () => true,
  });

  it('redirects to the test mailbox only on the verified TEST database', async () => {
    const sentMail = [];
    const delivery = createSmtpDelivery({
      smtp: smtp('test.box@example.com'),
      links: {},
      readDatabaseName: async () => 'TESTDB',
      createTransport: transportFor(sentMail),
    });
    const result = await delivery.deliverWorkflowMessage({
      to: 'real.person@example.com',
      subject: 'Hello',
      text: 't',
      html: '<p>t</p>',
    });
    assert.deepEqual(result, { address: 'test.box@example.com', redirected: true });
    assert.equal(sentMail[0].to, 'test.box@example.com');
    assert.equal(sentMail[0].subject, '[TEST] Hello');

    const wrongDb = createSmtpDelivery({
      smtp: smtp('test.box@example.com'),
      links: {},
      readDatabaseName: async () => 'PRODDB',
      createTransport: transportFor([]),
    });
    await assert.rejects(
      () =>
        wrongDb.deliverWorkflowMessage({ to: 'a@example.com', subject: 's', text: 't', html: 'h' }),
      (e) => e.reason === 'DATABASE_IDENTITY_UNVERIFIED',
    );
  });

  it('sends to the employee address without an override and refuses bad addresses', async () => {
    const sentMail = [];
    const delivery = createSmtpDelivery({
      smtp: smtp(null),
      links: {},
      readDatabaseName: async () => 'X',
      createTransport: transportFor(sentMail),
    });
    const result = await delivery.deliverWorkflowMessage({
      to: 'Real.Person@Example.com',
      subject: 'Hello',
      text: 't',
      html: 'h',
    });
    assert.deepEqual(result, { address: 'real.person@example.com', redirected: false });
    assert.equal(sentMail[0].subject, 'Hello');
    await assert.rejects(
      () =>
        delivery.deliverWorkflowMessage({
          to: 'not-an-address',
          subject: 's',
          text: 't',
          html: 'h',
        }),
      (e) => e.reason === 'RECIPIENT_NOT_PERMITTED',
    );
  });
});
