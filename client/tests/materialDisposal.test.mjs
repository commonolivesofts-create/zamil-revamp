import { test } from 'node:test'
import assert from 'node:assert/strict'
import { draftIssues, quantityProblem } from '../src/features/production-planning/disposalDraft.js'

test('disposal requires positive quantities within known inventory', () => {
  for (const value of ['', 0, -1, 'NaN', Infinity, 2.01]) assert.ok(quantityProblem(value, 2))
  assert.ok(quantityProblem(1, null))
  assert.ok(quantityProblem(1, 0))
  assert.equal(quantityProblem('1.5', 1.5), '')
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
