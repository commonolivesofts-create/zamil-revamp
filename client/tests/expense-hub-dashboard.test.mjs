import test from 'node:test'
import assert from 'node:assert/strict'
import {
  attentionItems,
  greeting,
  greetingName,
  monthColumns,
  shortSar,
  topCategories,
} from '../src/features/expense-hub/pages/home/homeModel.js'
import { EH_PATHS } from '../src/features/expense-hub/expenseHubPaths.js'

const NONE = { reports: [], employee: null, approver: null, finance: null }

test('the to-do list waits for its figures and is empty when nothing waits', () => {
  assert.equal(attentionItems({ ...NONE, employee: undefined }), undefined)
  assert.deepEqual(attentionItems(NONE), [])
})

test('the to-do list names what waits, most urgent first, and links straight to it', () => {
  const items = attentionItems({
    reports: [
      { reportId: 5, purpose: 'Trade fair', status: 'PENDING_APPROVAL', infoRequested: true },
      { reportId: 6, purpose: 'Dinner', status: 'REJECTED', infoRequested: false },
      { reportId: 7, purpose: 'Trip', status: 'REJECTED', infoRequested: false },
    ],
    employee: { drafts: { count: 1 }, unreported: { count: 3 } },
    approver: { pending: { count: 2 }, flagged: 1, audit: { count: 0 } },
    finance: { sendErrors: 4 },
    payables: true,
  })
  assert.deepEqual(
    items.map(({ key, count, to }) => [key, count, to]),
    [
      ['info', 1, EH_PATHS.report(5)],
      ['rejected', 2, EH_PATHS.status],
      ['approvals', 2, EH_PATHS.approvals],
      ['send-errors', 4, EH_PATHS.payablesTab('ERROR')],
      ['drafts', 1, EH_PATHS.reports],
      ['unreported', 3, EH_PATHS.expenses],
    ],
  )
  assert.equal(items[0].label, 'report needs your reply')
  assert.equal(items[1].label, 'rejected reports')
})

test('Payables problems are only listed for people who can open Payables', () => {
  assert.deepEqual(attentionItems({ ...NONE, finance: { sendErrors: 4 } }), [])
})

test('small categories are added up as Other, exactly', () => {
  const categories = ['10.10', '20.20', '30.30', '1.01', '2.02', '3.03', '4.04'].map(
    (amountSar, index) => ({ typeName: `T${index}`, amountSar }),
  )
  const top = topCategories(categories, 3)
  assert.deepEqual(
    top.map(({ name, amount }) => [name, amount]),
    [
      ['T2', 3030],
      ['T1', 2020],
      ['T0', 1010],
      ['Other', 1010],
    ],
  )
  assert.equal(top[0].share, 100)
  assert.deepEqual(topCategories([]), [])
})

test('month columns scale to the largest month, and a year without spend has no height', () => {
  const [sep, oct] = monthColumns([
    { month: '2026-09', amountSar: '50.00' },
    { month: '2026-10', amountSar: '200.00' },
  ])
  assert.deepEqual([sep.height, oct.height, oct.label], [25, 100, 'Oct'])
  assert.equal(monthColumns([{ month: '2026-10', amountSar: '0.00' }])[0].height, 0)
  assert.deepEqual(['0.00', '95.40', '1240.50', '11010.00'].map(shortSar), [
    '',
    '95',
    '1.2k',
    '11k',
  ])
})

test('the greeting reads Oracle names both ways', () => {
  assert.equal(greetingName('AL-HARBI, KHALID SAAD'), 'KHALID')
  assert.equal(greetingName('Ahmed Al-Subaie'), 'Ahmed')
  assert.equal(greetingName(''), 'there')
  assert.deepEqual([6, 12, 17].map(greeting), ['morning', 'afternoon', 'evening'])
})
