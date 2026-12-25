// The attendance dashboard's figures from GET /attendance/dashboard, kept apart from the page so the
// rules are tested without rendering. A figure the server did not send is null (shown as a dash):
// a missing figure is never presented as zero.

export const READY_COVERAGE = 95
export const LOW_RATE = 70

const figure = (value) => (Number.isFinite(value) ? value : null)
const list = (value) => (Array.isArray(value) ? value : [])

/** Attendance rate of a processed day: present / (present + on leave + absent). */
export const dayRate = (r) => {
  const scheduled = r.present + r.onLeave + r.absent
  return scheduled === 0 ? 0 : (r.present / scheduled) * 100
}

/** '2026-10-21' → '21 Oct': the chart's axis repeats no year (the period is in the masthead). */
export function shortDay(row) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(row.date ?? '')
  if (!match) return row.label || row.date || '—'
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(+match[1], +match[2] - 1, +match[3])))
}

/** The payload with every figure and list present, whatever the server left out. */
export function dashboardView(data) {
  if (!data) return undefined
  const lateMinutes = figure(data.exceptions?.lateMinutes)
  const trend = list(data.trend).map((r) => ({
    ...r,
    present: figure(r.present) ?? 0,
    onLeave: figure(r.onLeave) ?? 0,
    absent: figure(r.absent) ?? 0,
  }))
  return {
    period: data.period ?? {},
    coverage: figure(data.process?.coverage),
    processedEmployees: figure(data.process?.processedEmployees),
    assignedEmployees: figure(data.process?.assignedEmployees),
    statusText: data.process?.statusText || '',
    totalEmployees: figure(data.totalEmployees),
    missingTimetableEmployees: figure(data.missingTimetableEmployees),
    blankPunchEmployees: figure(data.blankPunchEmployees),
    overtimeHours: figure(data.overtimeHours),
    lateHours: lateMinutes === null ? null : lateMinutes / 60,
    absentDays: figure(data.exceptions?.absentDays),
    trend,
    presentPerDay: trend.length ? trend.reduce((s, r) => s + r.present, 0) / trend.length : null,
    lowDays: trend.length ? trend.filter((r) => dayRate(r) < LOW_RATE).length : null,
    absenceTypes: list(data.absenceTypes),
    topOvertime: list(data.topOvertime),
    topLate: list(data.topLate),
    departments: list(data.departments),
    departmentCount: Array.isArray(data.departments) ? data.departments.length : null,
  }
}
