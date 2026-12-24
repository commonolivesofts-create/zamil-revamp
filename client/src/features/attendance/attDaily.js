// Daily Attendance helpers (CI3 daily-attendance/list.js and the standalone DailyAttendancePage):
// the Apply checks, the Work Hours cell and the export file name. Kept apart from the page so the
// CI3 wording and formats are tested without rendering.
import { toIsoDate } from './attFormat.js'

/** CI3 opens (and resets) the page on today, both dates. */
export function dailyAttendanceToday(date = new Date()) {
  const day = toIsoDate(date)
  return { fromDate: day, toDate: day, search: '' }
}

/** CI3 checks before Apply, in the same order and wording: { field: message } (empty = valid). */
export function validateDailyAttendance(draft) {
  if (!draft.fromDate) return { fromDate: 'Please select From Date.' }
  if (!draft.toDate) return { toDate: 'Please select To Date.' }
  if (draft.fromDate > draft.toDate)
    return { fromDate: 'From Date must be less than or equal to To Date.' }
  return {}
}

/** Device duty hours as CI3 showed them: "9.00 hrs" (blank or unreadable = 0.00). */
export const workHours = (value) => `${(parseFloat(value ?? '0') || 0).toFixed(2)} hrs`

const compact = (iso) => String(iso).replace(/-/g, '')

/**
 * CI3 export file name, daily_attendance_<from>_to_<to>.csv (YYYYMMDD), for the filters the table
 * shows; missing dates are today and a missing To date is the From date, as on the server.
 */
export function dailyAttendanceFileName(filters = {}, date = new Date()) {
  const fromDate = filters.fromDate || toIsoDate(date)
  const toDate = filters.toDate || fromDate
  return `daily_attendance_${compact(fromDate)}_to_${compact(toDate)}.csv`
}

/**
 * The report source plus the summary of a filter set (shared by the overview cards and taken from
 * the table's own response when it comes first), the filters of the shown table (export file name)
 * and the "biometric data not available" notice of the last table load.
 * @param {{ list: Function, filtersOf: Function }} source attReportSource()
 * @param {{ onNotice?: (notice: string|null) => void, fallbackNotice?: string }} [options]
 */
export function dailyAttendanceSource(source, { onNotice = () => {}, fallbackNotice = '' } = {}) {
  const summaries = new Map()
  let applied = {}
  const remember = (key, loading) => {
    const picked = loading.then(
      (page) => ({ summary: page.summary ?? {}, ebsAvailable: page.ebsAvailable !== false }),
      (error) => {
        if (summaries.get(key) === picked) summaries.delete(key)
        throw error
      },
    )
    summaries.set(key, picked)
    return picked
  }
  // Count and summary calls ask for one row; everything else is the table.
  const isTable = (query) => query.limit !== 1
  const list = async (query, options) => {
    const loading = source.list(query, options)
    if (isTable(query)) {
      applied = source.filtersOf(query)
      const key = JSON.stringify(applied)
      if (!summaries.has(key)) remember(key, loading).catch(() => {})
    }
    const page = await loading
    if (isTable(query))
      onNotice(page.ebsAvailable === false ? page.ebsMessage || fallbackNotice : null)
    return page
  }
  const summary = async (query) => {
    const key = JSON.stringify(source.filtersOf(query))
    const load = () =>
      summaries.get(key) ?? remember(key, source.list({ ...query, page: 1, limit: 1 }))
    try {
      return await load()
    } catch (error) {
      // The shared request belongs to the table, which may cancel it (a remount, a new filter).
      // That is not a failure of the summary: ask again, without the table's signal.
      if (error?.code !== 'ABORTED' && error?.name !== 'AbortError') throw error
      return load()
    }
  }
  return {
    ...source,
    list,
    summary,
    fileName: () => dailyAttendanceFileName(applied),
    reset: () => summaries.clear(),
  }
}
