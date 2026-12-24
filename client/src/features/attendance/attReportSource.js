// Adapter between the HR InsightReport and an Attendance list endpoint: InsightReport calls
// `list({ ...filters, page, limit, sortBy, sortDir }, { signal })`; the server takes the
// standalone app's body `{ page, limit, search, filters }` (alerts: no `search`) and pages,
// filters and counts in SQL. The lists have no server sort (CI3 order), so sortBy is dropped.
import { attendanceService, compactFilters } from './attendanceService.js'

/**
 * @param {string} path  one of ATT_REPORTS
 * @param {{ filterKeys: string[], search?: boolean, service?: object }} options
 *   `filterKeys`: the query keys sent as `filters`; `search: false` leaves `search` out.
 */
export function attReportSource(
  path,
  { filterKeys, search = true, service = attendanceService } = {},
) {
  const keys = new Set(filterKeys)
  let applied = {}

  const filtersOf = (query) =>
    compactFilters(Object.fromEntries(Object.entries(query).filter(([key]) => keys.has(key))))

  const list = async ({ page = 1, limit = 15, ...query } = {}, { signal } = {}) => {
    const filters = filtersOf(query)
    // The table's own load (count requests ask for one row): the filters Export uses.
    if (limit > 1) applied = filters
    const body = { page, limit, ...(search && { search: '' }), filters }
    const data = (await service.list(path, body, signal)) ?? {}
    const pagination = data.pagination ?? {}
    const total = Number(pagination.total) || 0
    const size = Number(pagination.limit) || limit
    const current = Number(pagination.page) || page
    const totalPages = Number(pagination.totalPages) || Math.max(1, Math.ceil(total / size))
    return Object.freeze({
      ...data,
      items: Object.freeze(Array.isArray(data.items) ? data.items : []),
      pagination: Object.freeze({
        page: current,
        limit: size,
        total,
        totalPages,
        hasNextPage: current < totalPages,
        hasPreviousPage: current > 1,
      }),
    })
  }

  return Object.freeze({
    list,
    /** The CSV of the filters the table shows (CI3 exported the applied filters, every row). */
    exportCsv: () => service.exportCsv(path, { ...(search && { search: '' }), filters: applied }),
    filtersOf,
  })
}
