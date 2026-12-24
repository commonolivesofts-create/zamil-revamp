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
