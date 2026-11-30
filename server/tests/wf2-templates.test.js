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
  fieldPlaceholders,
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
    assert.ok(!html.includes('<img'), 'values are escaped');
    assert.ok(html.includes('&lt;b&gt;bold?&lt;/b&gt;'), 'configured text never becomes markup');
    assert.ok(
      html.includes('<a href="https://app.example.com/workflow-manager-v2">Open the task</a>'),
    );
    assert.ok(html.includes('dir="rtl"') && html.includes('lang="ar"'));
    assert.ok(html.includes('<table'), 'detail lines render as a table');
    assert.ok(html.includes('Zamil Plastics') && html.includes('>ZP<'), 'shared branded header');
    assert.ok(html.includes('background:#0b4a36'), 'consistent brand bar');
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
    assert.ok(html.includes('background:#0b4a36'), 'tables use the shared brand colour');
    assert.ok(
      !html.includes('#e2a214') && !html.includes('#fef0c7'),
      'no yellow in the Zamil theme',
    );
    assert.ok(text.includes('Costs') && text.includes('Basic salary | 5000 | Per month'));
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
