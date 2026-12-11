// Workflow Manager V2 — M4b email templates: sample parsing, readers, service requests and the
// designer's step mapping for email findings. Mocked transport only (no e-mail is sent).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createApiClient } from '../src/services/api/apiClient.js'
import { createCsrfStore } from '../src/services/api/csrfStore.js'
import {
  readGlobalApplyResult,
  readGlobalTemplatesSummary,
  readTemplateVersionDetail,
  readTemplateVocabulary,
} from '../src/features/workflow-manager-v2/wf2Contract.js'
import { createWf2Service } from '../src/features/workflow-manager-v2/wf2Service.js'
import {
  designStepOf,
  parseSampleFields,
  TEMPLATE_EVENT_LABELS,
} from '../src/features/workflow-manager-v2/wf2DesignModel.js'
import {
  allUnknownPlaceholders,
  buildComponentGroups,
  buildGlobalFormatConfig,
  buildPlaceholderGroups,
  renderLocalEmailPreview,
  replacePlaceholderToken,
  summarizeRecipients,
  usedPlaceholderInfos,
} from '../src/features/workflow-manager-v2/templates/templateBuilderModel.js'
import { TEMPLATE_EVENTS } from '../src/features/workflow-manager-v2/wf2Contract.js'
import { SESSION_TOKEN, recordingFetch, success } from './helpers/http.mjs'

test('sample field values are parsed from name=value lines only', () => {
  assert.deepEqual(parseSampleFields('division = IPP BU\namount=45000\nbad line\nUpper=1\n'), {
    division: 'IPP BU',
    amount: '45000',
  })
})

test('every template event has a business label and email findings open the actions step', () => {
  for (const event of TEMPLATE_EVENTS) assert.ok(TEMPLATE_EVENT_LABELS[event], event)
  assert.equal(designStepOf('emails.TASK_ASSIGNED'), 'emails')
  assert.equal(designStepOf('emails'), 'emails')
})

const versionDetail = (overrides = {}) => ({
  templateVersionId: '21',
  templateId: '4',
  versionNo: 1,
  lifecycleState: 'DRAFT',
  submittedBy: null,
  createdBy: '1',
  updatedAt: '2026-11-25T08:00:00.000Z',
  updatedByName: 'Ava',
  rowVersion: 1,
  eventCode: 'TASK_ASSIGNED',
  config: {
    subject: { en: '{{form.name}}', ar: 'طلب' },
    body: { en: 'Hello', ar: null },
    recipients: { to: [{ type: 'CONTEXT', who: 'TASK_ASSIGNEES' }], cc: [], bcc: [] },
  },
  findings: [],
  ...overrides,
})

test('template readers validate events and vocabulary', () => {
  assert.equal(readTemplateVersionDetail(versionDetail()).config.subject.ar, 'طلب')
  assert.throws(() => readTemplateVersionDetail(versionDetail({ eventCode: 'PARTY' })))
  const vocabulary = readTemplateVocabulary({
    events: ['TASK_ASSIGNED'],
    placeholders: [{ name: 'form.name', label: 'Form name', events: ['TASK_ASSIGNED'] }],
    contextRecipients: [{ who: 'REQUESTER', label: 'The requester', events: ['TASK_ASSIGNED'] }],
  })
  assert.equal(vocabulary.placeholders[0].name, 'form.name')
})

test('template service calls preview, test-send and publication on the V2 routes', async () => {
  const { fetchImpl, calls } = recordingFetch((url) =>
    url.endsWith('/test-send')
      ? success({ sent: true, redirectedToTestMailbox: true })
      : url.endsWith('/preview')
        ? success({ subject: 'S', text: 'T', html: '<p>T</p>' })
        : success(versionDetail({ rowVersion: 2 })),
  )
  const csrfStore = createCsrfStore()
  csrfStore.setSessionToken(SESSION_TOKEN)
  const service = createWf2Service({
    client: createApiClient({ baseUrl: '/api/v1', fetchImpl, csrfStore, onUnauthorized: () => {} }),
  })
  const email = await service.previewTemplate('4', '21', { division: 'IPP BU' })
  assert.equal(email.subject, 'S')
  assert.match(calls[0].url, /\/workflow-v2\/templates\/4\/versions\/21\/preview$/)
  assert.deepEqual(JSON.parse(calls[0].init.body), { fields: { division: 'IPP BU' } })
  assert.deepEqual(await service.testSendTemplate('4', '21'), {
    sent: true,
    redirectedToTestMailbox: true,
  })
  assert.equal(calls[1].init.headers.get('X-CSRF-Token'), SESSION_TOKEN)
  await service.templateAction('4', '21', 'submit', { rowVersion: 1 })
  assert.match(calls[2].url, /\/versions\/21\/submit$/)
  await assert.rejects(() => service.templateAction('4', '21', 'send-to-all', { rowVersion: 1 }))

  const globalCall = recordingFetch((url) =>
    url.endsWith('/templates/global')
      ? success({
          totalWorkflows: 3,
          customizedWorkflows: 0,
          events: [
            {
              eventCode: 'TASK_ASSIGNED',
              appliedWorkflows: 3,
              customOverrides: 0,
              totalWorkflows: 3,
              globalTemplate: {
                templateId: '9',
                templateCode: 'GLOBAL_TASK_ASSIGNED',
                templateName: 'Task assigned (Global)',
                versionNo: 1,
                isActive: true,
              },
            },
          ],
        })
      : success({
          appliedEvents: 12,
          createdTemplates: 12,
          updatedTemplates: 0,
          updatedVersions: 3,
          updatedWorkflows: 3,
        }),
  )
  const gCsrf = createCsrfStore()
  gCsrf.setSessionToken(SESSION_TOKEN)
  const gService = createWf2Service({
    client: createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: globalCall.fetchImpl,
      csrfStore: gCsrf,
      onUnauthorized: () => {},
    }),
  })
  const summary = await gService.getGlobalTemplates()
  assert.equal(summary.totalWorkflows, 3)
  assert.equal(summary.events[0].globalTemplate.templateCode, 'GLOBAL_TASK_ASSIGNED')
  const applied = await gService.applyGlobalStandard({ resetOverrides: true })
  assert.equal(applied.appliedEvents, 12)
  assert.equal(applied.updatedWorkflows, 3)
  assert.ok(readGlobalTemplatesSummary(summary))
  assert.ok(readGlobalApplyResult(applied))
})

test('template builder groups published mapping fields, searches placeholders, and inspects inserted tokens', async () => {
  const mappedFields = [
    { key: 'requestedBy', label: 'Employee Name', column: 'EMP_NAME', role: 'REQUESTER' },
    { key: 'department', label: 'Department', column: 'DEPT_NAME', role: null },
    { key: 'budgetCode', label: 'Budget Code', column: 'BUDGET_NO', role: null },
  ]
  const vocabulary = [
    { name: 'form.name', label: 'Form name', events: ['TASK_ASSIGNED'] },
    { name: 'request.reference', label: 'Request reference', events: ['TASK_ASSIGNED'] },
    { name: 'task.assignee', label: 'Task holder', events: ['TASK_ASSIGNED'] },
    { name: 'rfi.question', label: 'RFI question', events: ['RFI_REQUESTED'] },
  ]
  const groups = buildPlaceholderGroups({
    mappedFields,
    formName: 'Personnel Requisition',
    vocabularyPlaceholders: vocabulary,
    eventCode: 'TASK_ASSIGNED',
  })
  assert.deepEqual(
    groups.map((g) => g.title),
    [
      'Employee Information',
      'Personnel Requisition Fields',
      'Request Information',
      'Workflow Information',
    ],
  )
  assert.equal(groups[0].items[0].token, '{{field.requester}}')
  const filtered = buildPlaceholderGroups({
    mappedFields,
    vocabularyPlaceholders: vocabulary,
    eventCode: 'TASK_ASSIGNED',
    searchQuery: 'budget',
  })
  assert.equal(filtered.length, 1)
  assert.equal(filtered[0].items[0].token, '{{field.budgetCode}}')

  const used = usedPlaceholderInfos({
    subject: 'Review {{form.name}}',
    body: 'For {{requestr.name}} and {{field.requester}} — unknown {{field.missing}}',
    mappedFields,
    vocabularyPlaceholders: [
      ...vocabulary,
      { name: 'requester.name', label: 'Requester name', events: ['TASK_ASSIGNED'] },
    ],
    eventCode: 'TASK_ASSIGNED',
  })
  assert.deepEqual(
    used.map((u) => [u.name, u.known, u.suggestion]),
    [
      ['form.name', true, null],
      ['requestr.name', false, 'requester.name'],
      ['field.requester', true, null],
      ['field.missing', false, null],
    ],
  )
  assert.equal(
    replacePlaceholderToken('Hello {{requestr.name}}!', 'requestr.name', 'requester.name'),
    'Hello {{requester.name}}!',
  )

  const crossLang = allUnknownPlaceholders({
    config: {
      subject: { en: 'Ok {{form.name}}', ar: null },
      body: { en: 'Valid', ar: 'مرحبا {{requestr.name}}' },
    },
    mappedFields,
    vocabularyPlaceholders: [
      ...vocabulary,
      { name: 'requester.name', label: 'Requester name', events: ['TASK_ASSIGNED'] },
    ],
    eventCode: 'TASK_ASSIGNED',
  })
  assert.deepEqual(
    crossLang.map((u) => [u.name, u.suggestion, u.languages]),
    [['requestr.name', 'requester.name', ['ar']]],
  )

  const localPreview = renderLocalEmailPreview(
    {
      subject: { en: 'Review {{form.name}}', ar: null },
      body: { en: 'Hi <script>alert(1)</script>\n\n{{link.task}}', ar: null },
    },
    {
      'form.name': 'Personnel Requisition',
      'request.reference': 'PR-10',
      'requester.name': 'Ava',
      'request.status': 'In review',
    },
    {},
    [],
  )
  assert.equal(localPreview.subject, 'Review Personnel Requisition')
  assert.ok(localPreview.html.includes('Zamil Digitalization'))
  assert.ok(localPreview.html.includes('Workflow Manager v1.1.0'))
  assert.ok(localPreview.html.includes('Zamil Plastic Industries Co.'))
  assert.ok(localPreview.html.includes('background-color:#F1F3F5'))
  assert.ok(localPreview.html.includes('Request summary'))
  assert.ok(localPreview.html.includes('class="zrv-mail-btn"'))
  assert.ok(!localPreview.html.includes('<script>'))

  const autoApprovedPreview = renderLocalEmailPreview(
    {
      subject: { en: 'Auto-approved {{request.reference}}', ar: null },
      body: {
        en: 'Dear {{requester.name}},\n\n{{msg.info}}\n\n{{btn.actions}}',
        ar: null,
      },
      design: { theme: 'imperial-navy', mode: 'light', width: '800' },
    },
    {
      'form.name': 'Leave Request',
      'request.reference': 'LR-88',
      'request.title': 'Annual Leave',
      'request.businessUnit': 'IPP BU',
      'requester.name': 'Omar',
      'request.submittedAt': '2026-12-08',
      'request.status': 'Auto Approved',
    },
    {},
    [],
    { eventCode: 'AUTO_APPROVED', logoUrl: '/zamil-logo.png' },
  )
  assert.ok(autoApprovedPreview.html.includes('/zamil-logo.png'))
  assert.ok(autoApprovedPreview.html.includes('Auto-Approval Notification'))
  assert.ok(autoApprovedPreview.html.includes('#233C59'))
  assert.ok(autoApprovedPreview.html.includes('max-width:800px'))
  assert.ok(autoApprovedPreview.html.includes('>Approve</a>'))
  assert.ok(autoApprovedPreview.html.includes('automated email from Workflow Manager'))

  const dynamicTablePreview = renderLocalEmailPreview(
    {
      subject: { en: 'Dynamic Table {{request.reference}}', ar: null },
      body: { en: 'Review below:\n\n{{table.1}}', ar: null },
      tables: [
        {
          label: 'Dynamic Matrix',
          columns: ['Field', 'Value'],
          rows: [
            ['Department', '{{field.division}}'],
            ['Requester', '{{requester.name}}'],
            ['Badge', '{{status.badge}}'],
          ],
          style: { stripe: true, bordered: true, compact: true },
        },
      ],
    },
    {
      'request.reference': 'REQ-90',
      'requester.name': 'Sarah',
      'request.status': 'Pending approval',
    },
    { division: 'IPP BU' },
    [],
    { eventCode: 'TASK_ASSIGNED' },
  )
  assert.ok(dynamicTablePreview.html.includes('Dynamic Matrix'))
  assert.ok(dynamicTablePreview.html.includes('IPP BU'))
  assert.ok(dynamicTablePreview.html.includes('Sarah'))
  assert.ok(dynamicTablePreview.html.includes('Pending approval'))

  const summary = summarizeRecipients(
    {
      to: [{ type: 'CONTEXT', who: 'TASK_ASSIGNEES' }],
      cc: [{ type: 'EMPLOYEE', empNo: '100' }],
      bcc: [],
    },
    [{ who: 'TASK_ASSIGNEES', label: 'Current approvers' }],
  )
  assert.equal(summary.to, 'Current approvers')
  assert.equal(summary.cc, '1 fixed')
  assert.equal(summary.totalCount, 2)

  const editorSource = await readFile(
    new URL('../src/features/workflow-manager-v2/templates/TemplateEditor.jsx', import.meta.url),
    'utf8',
  )
  assert.match(editorSource, /Email Configuration/)
  assert.match(editorSource, /Message Content/)
  assert.match(editorSource, /Live Preview/)
  assert.match(editorSource, /Search placeholders/)

  const kpiSearch = buildComponentGroups({ eventCode: 'TASK_ASSIGNED', searchQuery: 'kpi.bars' })
  assert.equal(kpiSearch.length, 1)
  assert.equal(kpiSearch[0].items[0].token, '{{kpi.bars}}')

  const otpSearch = buildComponentGroups({ eventCode: 'TASK_ASSIGNED', searchQuery: 'sec.otp' })
  assert.equal(otpSearch[0].items[0].token, '{{sec.otp}}')

  const enterprisePreview = renderLocalEmailPreview(
    {
      subject: { en: 'KPI & Security digest', ar: null },
      body: {
        en: [
          '{{tx.heading}}',
          '{{tx.ordered}}',
          '{{doc.card}}',
          '{{sec.otp}}',
          '{{kpi.group}}',
          '{{kpi.bars}}',
          '{{table.1}}',
        ].join('\n\n'),
        ar: null,
      },
      tables: [
        {
          label: 'SLA Status Grid',
          columns: ['Area', 'Status'],
          rows: [
            ['Finance', '{{status.success}}'],
            ['Ops', '{{status.warning}}'],
            ['Legal', '{{status.error}}'],
          ],
          style: { stripe: true },
        },
      ],
    },
    { 'request.reference': 'REQ-77', 'requester.name': 'Ali' },
    { fileName: '<img src=x>Audit.pdf', otpCode: '654321' },
    [],
    { eventCode: 'TASK_ASSIGNED' },
  )
  assert.ok(enterprisePreview.html.includes('654321'))
  assert.ok(!enterprisePreview.html.includes('<img src=x>'))
  assert.ok(enterprisePreview.html.includes('&lt;img src=x&gt;Audit.pdf'))
  assert.ok(enterprisePreview.html.includes('Workflow Distribution (%)'))
  assert.ok(enterprisePreview.html.includes('Pending Review'))

  const unified = buildGlobalFormatConfig('APPROVED', {
    subject: { en: 'Old', ar: null },
    body: { en: 'Old', ar: null },
    recipients: { to: [{ type: 'CONTEXT', who: 'REQUESTER' }], cc: [], bcc: [] },
  })
  assert.equal(unified.design.theme, 'zamil-corporate')
  assert.ok(unified.body.en.includes('{{msg.success}}'))
  assert.ok(unified.body.en.includes('{{wf.timeline}}'))
})
