// Workflow Manager V2 — M4b email templates: sample parsing, readers, service requests and the
// designer's step mapping for email findings. Mocked transport only (no e-mail is sent).
import test from 'node:test'
import assert from 'node:assert/strict'
import { createApiClient } from '../src/services/api/apiClient.js'
import { createCsrfStore } from '../src/services/api/csrfStore.js'
import { readTemplateVersionDetail, readTemplateVocabulary } from '../src/features/workflow-manager-v2/wf2Contract.js'
import { createWf2Service } from '../src/features/workflow-manager-v2/wf2Service.js'
import { designStepOf, parseSampleFields, TEMPLATE_EVENT_LABELS } from '../src/features/workflow-manager-v2/wf2DesignModel.js'
import { TEMPLATE_EVENTS } from '../src/features/workflow-manager-v2/wf2Contract.js'
import { SESSION_TOKEN, recordingFetch, success } from './helpers/http.mjs'

test('sample field values are parsed from name=value lines only', () => {
  assert.deepEqual(parseSampleFields('division = IPP BU\namount=45000\nbad line\nUpper=1\n'), { division: 'IPP BU', amount: '45000' })
})

test('every template event has a business label and email findings open the actions step', () => {
  for (const event of TEMPLATE_EVENTS) assert.ok(TEMPLATE_EVENT_LABELS[event], event)
  assert.equal(designStepOf('emails.TASK_ASSIGNED'), 'actions')
  assert.equal(designStepOf('emails'), 'actions')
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
  const service = createWf2Service({ client: createApiClient({ baseUrl: '/api/v1', fetchImpl, csrfStore, onUnauthorized: () => {} }) })
  const email = await service.previewTemplate('4', '21', { division: 'IPP BU' })
  assert.equal(email.subject, 'S')
  assert.match(calls[0].url, /\/workflow-v2\/templates\/4\/versions\/21\/preview$/)
  assert.deepEqual(JSON.parse(calls[0].init.body), { fields: { division: 'IPP BU' } })
  assert.deepEqual(await service.testSendTemplate('4', '21'), { sent: true, redirectedToTestMailbox: true })
  assert.equal(calls[1].init.headers.get('X-CSRF-Token'), SESSION_TOKEN)
  await service.templateAction('4', '21', 'submit', { rowVersion: 1 })
  assert.match(calls[2].url, /\/versions\/21\/submit$/)
  await assert.rejects(() => service.templateAction('4', '21', 'send-to-all', { rowVersion: 1 }))
})
