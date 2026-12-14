import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ACCOUNT_TOTALS_MAX_AGE_MS,
  ACCOUNT_TOTAL_QUERIES,
  createAccountTotals,
} from '../src/features/security-administration/accountTotals.js'

function setup({ fail = () => false } = {}) {
  let clock = 0
  const calls = []
  const load = createAccountTotals({
    listUsers: async (query) => {
      calls.push(query)
      if (fail(query, calls.length)) throw new Error('down')
      return { pagination: { total: calls.length } }
    },
    now: () => clock,
  })
  return { load, calls, advance: (ms) => (clock += ms) }
}

test('the account pages share one set of four one-row counts', async () => {
  const ctx = setup()
  const [first, second] = await Promise.all([ctx.load(), ctx.load()])
  assert.equal(first, second)
  assert.equal(ctx.calls.length, ACCOUNT_TOTAL_QUERIES.length)
  assert.deepEqual(
    ctx.calls,
    ACCOUNT_TOTAL_QUERIES.map((extra) => ({ page: 1, limit: 1, ...extra })),
  )
  assert.ok(first.every((result) => result.status === 'fulfilled'))
})

test('a later visit within the max age reuses the totals; Refresh and expiry ask again', async () => {
  const ctx = setup()
  await ctx.load()
  ctx.advance(ACCOUNT_TOTALS_MAX_AGE_MS - 1)
  await ctx.load()
  assert.equal(ctx.calls.length, 4)
  await ctx.load({ fresh: true })
  assert.equal(ctx.calls.length, 8)
  ctx.advance(ACCOUNT_TOTALS_MAX_AGE_MS)
  await ctx.load()
  assert.equal(ctx.calls.length, 12)
})

test('a partly failed set is reported per query and asked again next time', async () => {
  const ctx = setup({ fail: (query) => query.locked === 'true' })
  const results = await ctx.load()
  assert.deepEqual(
    results.map((result) => result.status),
    ['fulfilled', 'fulfilled', 'fulfilled', 'rejected'],
  )
  await ctx.load()
  assert.equal(ctx.calls.length, 8, 'the failed set is not reused')
})
