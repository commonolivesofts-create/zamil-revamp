import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { approvalSummary } from '../src/features/workflow-manager-v2/recordWorkflow/recordWorkflowModel.js'

test('the approval block says where a record stands', () => {
  const inApproval = approvalSummary({
    phase: 'IN_PROCESS',
    latest: { levelName: 'Direct supervisor', waitingOn: ['Mahmood User'] },
  })
  assert.equal(inApproval.title, 'In approval')
  assert.equal(inApproval.text, 'Submitted for approval at Direct supervisor, waiting on Mahmood User.')
  assert.equal(approvalSummary({ phase: 'APPROVED', latest: {} }).tone, 'done')
  assert.equal(approvalSummary({ phase: 'RESUBMIT', latest: {} }).title, 'Rejected')
  assert.equal(approvalSummary({ phase: 'SUBMIT', latest: null }).title, 'Not submitted')
  assert.equal(approvalSummary({ phase: 'SUBMIT', latest: { status: 'RETURNED' } }).title, 'Returned for correction')
  assert.equal(approvalSummary({ phase: 'OTHER', statusValue: 'Closed', latest: null }).title, 'Closed')
})

test('approval confirmation closes and clears pending state after either outcome', async () => {
  const source = await readFile(
    new URL('../src/features/workflow-manager-v2/recordWorkflow/RecordApproval.jsx', import.meta.url),
    'utf8',
  )
  assert.match(source, /Array\.isArray\(error\?\.details\)/)
  assert.match(source, /finally\s*\{\s*setConfirmingPath\(null\)\s*setSending\(false\)/)
})
