// A server-list shaped source over a Training Hub endpoint that returns a whole array, so the HR
// InsightReport can page, sort and count it (like employee-services/shared/localList.js).
// The array loads once per `serverKey(query)` and is shared by every page and count; `reset()`
// makes the next call load it again (Refresh, after a change).

/**
 * @param {(key: string) => Promise<object[]>} fetchAll  loads the rows for a server key
 * @param {{
 *   serverKey?: (query: object) => string,
 *   match?: (row: object, query: object) => boolean,
 *   searchText?: (row: object) => string,
 *   valueFor?: (row: object, key: string) => unknown,
 * }} options  `searchText` filters the `search` query locally; leave it out when the server
 *   searches (the search value then belongs in `serverKey`).
 */
export function reportSource(
  fetchAll,
  { serverKey = () => '', match = () => true, searchText, valueFor = (row, key) => row[key] } = {},
) {
  const cache = new Map()
  const load = (key) => {
    if (!cache.has(key)) {
      // Not tied to one caller's signal: every count and page waits on these rows.
      const rows = Promise.resolve(fetchAll(key)).then(
        (items) => (Array.isArray(items) ? items : []),
        (error) => {
          cache.delete(key)
          throw error
        },
      )
      cache.set(key, rows)
    }
    return cache.get(key)
  }

  const compare = (key, dir) => (a, b) => {
    const x = valueFor(a, key)
    const y = valueFor(b, key)
    if (x === y) return 0
    if (x === null || x === undefined || x === '') return 1
    if (y === null || y === undefined || y === '') return -1
    return (
      (typeof x === 'number' && typeof y === 'number'
        ? x - y
        : String(x).localeCompare(String(y))) * dir
    )
  }

  const filtered = async (query = {}) => {
    const { sortBy, sortDir, ...filters } = query
    const all = await load(serverKey(filters))
    const term = searchText
      ? String(filters.search ?? '')
          .trim()
          .toLocaleLowerCase()
      : ''
    const kept = all.filter(
      (row) => match(row, filters) && (!term || searchText(row).toLocaleLowerCase().includes(term)),
    )
    return sortBy ? kept.sort(compare(sortBy, sortDir === 'asc' ? 1 : -1)) : kept
  }

  const list = async ({ page = 1, limit = 20, ...query } = {}, { signal } = {}) => {
    const kept = await filtered(query)
    signal?.throwIfAborted()
    const totalPages = Math.ceil(kept.length / limit)
    return Object.freeze({
      items: Object.freeze(kept.slice((page - 1) * limit, page * limit)),
      pagination: Object.freeze({
        page,
        limit,
        total: kept.length,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      }),
    })
  }

  return Object.freeze({
    list,
    /** Every row passing the query (no paging): for overview cards that sum or average. */
    rows: filtered,
    reset: () => cache.clear(),
  })
}

/** Inclusive date overlap of a [start, end] row with the report's from/to filter. */
export const overlaps = (start, end, from, to) =>
  (!from || (end ?? start ?? '') >= from) && (!to || (start ?? '') <= to)
