import test from 'node:test'
import assert from 'node:assert/strict'
import {
  READ_CACHE_MAX_AGE_MS,
  createReadCache,
} from '../src/features/workflow-manager-v2/wf2ReadCache.js'

function setup() {
  let clock = 0
  const cache = createReadCache({ now: () => clock })
  return { cache, advance: (ms) => (clock += ms) }
}

test('callers asking for the same key share one read until it is too old', async () => {
  const { cache, advance } = setup()
  let calls = 0
  const load = async () => ++calls
  const [first, second] = await Promise.all([cache.read('a', load), cache.read('a', load)])
  assert.equal(first, 1)
  assert.equal(second, 1)
  advance(READ_CACHE_MAX_AGE_MS - 1)
  assert.equal(await cache.read('a', load), 1)
  advance(1)
  assert.equal(await cache.read('a', load), 2, 'an old answer is read again')
  assert.equal(await cache.read('b', load), 3, 'other keys are separate')
})

test('a failed read is forgotten at once', async () => {
  const { cache } = setup()
  let calls = 0
  const load = async () => {
    calls += 1
    if (calls === 1) throw new Error('down')
    return 'ok'
  }
  await assert.rejects(cache.read('a', load), /down/)
  assert.equal(await cache.read('a', load), 'ok')
})

test('forget(prefix) and clear() drop answers so the next read asks again', async () => {
  const { cache } = setup()
  let calls = 0
  const load = async () => ++calls
  await cache.read('setup-form:1', load)
  await cache.read('form-fields:1', load)
  cache.forget('setup-')
  assert.equal(await cache.read('setup-form:1', load), 3)
  assert.equal(await cache.read('form-fields:1', load), 2, 'other prefixes are kept')
  cache.clear()
  assert.equal(await cache.read('form-fields:1', load), 4)
})
