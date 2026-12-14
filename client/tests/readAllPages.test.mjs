import test from 'node:test'
import assert from 'node:assert/strict'
import { readAllPages } from '../src/services/api/readAllPages.js'

const pageOf = (page, totalPages, size = 2) => ({
  items: Array.from({ length: size }, (_, index) => `p${page}-${index}`),
  pagination: { totalPages, hasNextPage: page < totalPages },
})

test('reads every page in page order, a few at a time after the first', async () => {
  let inFlight = 0
  let peak = 0
  const requested = []
  const rows = await readAllPages(
    async (page) => {
      requested.push(page)
      inFlight += 1
      peak = Math.max(peak, inFlight)
      // Later pages answer first, so order must come from the page number.
      await new Promise((resolve) => setTimeout(resolve, (10 - page) * 2))
      inFlight -= 1
      return pageOf(page, 9)
    },
    { concurrency: 3 },
  )
  assert.equal(requested[0], 1, 'page 1 is read first: it tells the page count')
  assert.equal(peak, 3)
  assert.deepEqual(
    rows,
    Array.from({ length: 9 }, (_, page) => [`p${page + 1}-0`, `p${page + 1}-1`]).flat(),
  )
})

test('refuses a result larger than maxPages after reading only the first page', async () => {
  const requested = []
  await assert.rejects(
    readAllPages(
      async (page) => {
        requested.push(page)
        return pageOf(page, 201)
      },
      { maxPages: 200, tooLarge: () => new Error('too large') },
    ),
    /too large/,
  )
  assert.deepEqual(requested, [1])
})

test('without a page count, pages are read one after another until there is no next page', async () => {
  const requested = []
  const rows = await readAllPages(
    async (page) => {
      requested.push(page)
      return { items: [page], pagination: { hasNextPage: page < 3 } }
    },
    { pageCountOf: () => null },
  )
  assert.deepEqual(requested, [1, 2, 3])
  assert.deepEqual(rows, [1, 2, 3])
})

test('an empty or single-page result reads one page', async () => {
  for (const totalPages of [0, 1]) {
    const requested = []
    const rows = await readAllPages(async (page) => {
      requested.push(page)
      return { items: totalPages ? ['only'] : [], pagination: { totalPages, hasNextPage: false } }
    })
    assert.deepEqual(requested, [1])
    assert.deepEqual(rows, totalPages ? ['only'] : [])
  }
})

test('a failed page fails the whole read', async () => {
  await assert.rejects(
    readAllPages(async (page) => {
      if (page === 3) throw new Error('page 3 failed')
      return pageOf(page, 4)
    }),
    /page 3 failed/,
  )
})
