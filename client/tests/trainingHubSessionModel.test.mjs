import test from 'node:test'
import assert from 'node:assert/strict'
import { bandLabel, inPhase } from '../src/features/training-hub/pages/catalog/sessionModel.js'

const TODAY = '2027-01-10'
const session = (startDate, endDate, status = 'SCHEDULED') => ({ startDate, endDate, status })
const LIST = {
  upcoming: session('2027-01-11', '2027-01-12'),
  running: session('2027-01-09', '2027-01-10'),
  delivered: session('2027-01-05', '2027-01-09'),
  cancelled: session('2027-01-20', '2027-01-20', 'CANCELLED'),
}
const shown = (phase) => Object.keys(LIST).filter((key) => inPhase(LIST[key], phase, TODAY))

test('the sessions list opens on what is still to finish; each status can be picked alone', () => {
  assert.deepEqual(shown('current'), ['upcoming', 'running'])
  assert.deepEqual(shown(''), Object.keys(LIST))
  for (const phase of Object.keys(LIST)) assert.deepEqual(shown(phase), [phase])
})

test('the level band of a session', () => {
  assert.equal(bandLabel({ bandFrom: 1, bandTo: 3 }), 'L1–L3')
  assert.equal(bandLabel({}), 'L0–L0')
})
