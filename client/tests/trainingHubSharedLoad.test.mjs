import test from 'node:test'
import assert from 'node:assert/strict'
import { sharedLoader } from '../src/features/training-hub/sharedLoad.js'

test('a page that unmounts never cancels the shared Training Hub load the next page waits on', async () => {
  let calls = 0
  let finish
  const loader = sharedLoader(() => {
    calls += 1
    return new Promise((resolve) => {
      finish = resolve
    })
  }, 30_000)
  // StrictMode: the first mount starts the load, then is unmounted (its signal aborts).
  const first = new AbortController()
  const firstWait = loader.load(first.signal)
  first.abort()
  await assert.rejects(firstWait, { code: 'ABORTED' })
  // The second mount reuses the same request, which is still running, and gets the data.
  const second = loader.load(new AbortController().signal)
  finish({ personId: 7 })
  assert.deepEqual(await second, { personId: 7 })
  assert.equal(calls, 1)
})

test('the shared load is cached while fresh, refetched when stale, and a failure is not kept', async () => {
  let time = 0
  let calls = 0
  let fail = true
  const loader = sharedLoader(async () => {
    calls += 1
    if (fail) throw new Error('down')
    return calls
  }, 1000)
  const now = () => time
  await assert.rejects(loader.load(undefined, { now }), /down/)
  fail = false
  assert.equal(await loader.load(undefined, { now }), 2, 'a failed load is retried')
  assert.equal(await loader.load(undefined, { now }), 2, 'fresh: cached')
  time = 1000
  assert.equal(await loader.load(undefined, { now }), 3, 'stale: loaded again')
  loader.invalidate()
  assert.equal(await loader.load(undefined, { now }), 4, 'invalidated: loaded again')
})

test('a shared load made for one user is never served to the next user in the same tab', async () => {
  const { setSharedLoadOwner } = await import('../src/features/training-hub/sharedLoad.js')
  let calls = 0
  const loader = sharedLoader(async () => (calls += 1), 60_000)
  setSharedLoadOwner(1)
  assert.equal(await loader.load(), 1)
  assert.equal(await loader.load(), 1, 'same user: cached')
  setSharedLoadOwner(2)
  assert.equal(await loader.load(), 2, 'another user: loaded again')
  setSharedLoadOwner(null)
})
