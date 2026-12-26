import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  draftIssues,
  quantityProblem,
  statusLabel,
} from '../src/features/operations/disposalDraft.js'

test('stored statuses are shown in the same words everywhere', () => {
  const words = ['Draft', 'Inprocess', 'Accepted', 'Approved', 'Rejected'].map(statusLabel)
  assert.deepEqual(words, ['Draft', 'In process', 'Approved', 'Approved', 'Rejected'])
  assert.equal(statusLabel(undefined), '—')
})

test('disposal requires positive quantities within known inventory', () => {
  for (const value of ['', 0, -1, 'NaN', Infinity, 2.01]) assert.ok(quantityProblem(value, 2))
  // Like CI3, no subinventory (unknown stock) only requires a positive quantity.
  assert.equal(quantityProblem(1, null), '')
  assert.ok(quantityProblem(1, 0))
  assert.equal(quantityProblem('1.5', 1.5), '')
})

test('a line needs only an item code and a quantity; the subinventory is optional', () => {
  assert.deepEqual(draftIssues([{ code: 'ABC', subinventory: '', quantity: 3, available: null }]), [
    '',
  ])
  assert.ok(draftIssues([{ code: '', subinventory: '', quantity: 3 }])[0])
})

test('multiple lines cannot reuse the same stock pool', () => {
  const line = { code: 'ABC', subinventory: 'A', quantity: 1, available: 1 }
  const issues = draftIssues([
    line,
    { ...line },
    { ...line, subinventory: 'B' },
    { ...line, code: 'DEF' },
  ])
  assert.equal(issues[0], '')
  assert.ok(issues[1])
  assert.deepEqual(issues.slice(2), ['', ''])
})

test('the recycle form has its own path, resource and CI3 sof types, and never skips QHSE', async () => {
  const { MATERIAL_FORMS, TYPE_LABEL } = await import('../src/features/operations/disposalDraft.js')
  const { disposal, recycle } = MATERIAL_FORMS
  assert.equal(recycle.base, '/operations/material-recycle')
  assert.equal(recycle.resource, 'OPERATIONS.MATERIAL_RECYCLE')
  assert.deepEqual([...recycle.types], ['crf-return', 'reject-material', 'npi', 'expired'])
  assert.deepEqual([...recycle.skipsQhse], [])
  assert.deepEqual([...disposal.skipsQhse], ['sell', 'dispose'])
  assert.equal(
    recycle.types.some((type) => disposal.types.includes(type)),
    false,
  )
  for (const type of [...disposal.types, ...recycle.types]) assert.ok(TYPE_LABEL[type], type)
})
