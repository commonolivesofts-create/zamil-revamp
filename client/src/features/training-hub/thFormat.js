// Training Hub labels and formatters (ported from traininghub/packages/shared enums and
// apps/web/src/lib/format.ts). Business dates are Riyadh dates.
const RIYADH = 'Asia/Riyadh'

const asDate = (iso) => new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso)

export const fmtDate = (iso, opts = { day: '2-digit', month: 'short' }) =>
  iso
    ? asDate(iso).toLocaleDateString('en-GB', {
        timeZone: iso.length === 10 ? 'UTC' : RIYADH,
        ...opts,
      })
    : '—'
export const fmtDateY = (iso) => fmtDate(iso, { day: '2-digit', month: 'short', year: 'numeric' })
export const fmtDateTime = (iso) =>
  iso
    ? new Date(iso).toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: RIYADH,
      })
    : '—'
export const fmtRange = (a, b) => (a === b ? fmtDate(a) : `${fmtDate(a)} – ${fmtDate(b)}`)
export const fmtSar = (n) => (n ? `SAR ${Number(n).toLocaleString('en-US')}` : 'No cost')
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
export const todayIso = () => new Date().toLocaleDateString('en-CA', { timeZone: RIYADH })

export const LEVEL_LABEL = Object.freeze(['None', 'Basic', 'Intermediate', 'Advanced', 'Expert'])
export const levelName = (level) => `L${level} ${LEVEL_LABEL[level] ?? ''}`.trim()
export const LEVEL_OPTIONS = Object.freeze(
  LEVEL_LABEL.map((label, value) => ({ value, label: `L${value} ${label}` })),
)

export const REQUIREMENT_LABEL = Object.freeze({ R: 'Required', O: 'Optional', U: 'Not needed' })

export const ROLE_LABEL = Object.freeze({
  SYS_ADMIN: 'System administrator',
  HR_ADMIN: 'HR administrator',
  HR_LEAD: 'HR Lead',
  FINANCE: 'Finance',
  TRAINER: 'Trainer',
})

export const REQUEST_STATUS_LABEL = Object.freeze({
  PENDING: 'In approval',
  APPROVED: 'Approved',
  WAITLISTED: 'Waitlisted',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
  ATTENDED: 'Attended',
  NO_SHOW: 'No-show',
  COMPLETED: 'Completed',
  NOT_PASSED: 'Not passed',
})
/** Badge tone (AdminUi Badge: good | warn | bad | neutral) per request status. */
export const REQUEST_STATUS_TONE = Object.freeze({
  PENDING: 'warn',
  APPROVED: 'good',
  WAITLISTED: 'warn',
  REJECTED: 'bad',
  WITHDRAWN: 'neutral',
  ATTENDED: 'good',
  NO_SHOW: 'bad',
  COMPLETED: 'good',
  NOT_PASSED: 'bad',
})
export const ACTIVE_STATUSES = Object.freeze(['PENDING', 'APPROVED', 'WAITLISTED'])

export const STEP_STATUS_LABEL = Object.freeze({
  WAITING: 'Waiting',
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  SKIPPED: 'Skipped',
  CANCELLED: 'Cancelled',
})

export const POSITION_STATUS_LABEL = Object.freeze({
  DRAFT: 'Draft',
  PENDING: 'Awaiting HR approval',
  APPROVED: 'Approved',
  RETURNED: 'Returned',
})
export const POSITION_STATUS_TONE = Object.freeze({
  DRAFT: 'neutral',
  PENDING: 'warn',
  APPROVED: 'good',
  RETURNED: 'bad',
})

export const SESSION_TYPE_LABEL = Object.freeze({ INTERNAL: 'Internal', EXTERNAL: 'External' })
export const DELIVERY_MODE_LABEL = Object.freeze({
  IN_PERSON: 'In person',
  ONLINE: 'Online',
  BLENDED: 'Blended',
})
export const ATTENDANCE_MARK_LABEL = Object.freeze({
  PRESENT: 'Present',
  LATE: 'Late',
  ABSENT: 'Absent',
})

/** Breadcrumb of every Training Hub page (the HR module's header: InsightReport and ThPage). */
export const TH_BREADCRUMB = Object.freeze(['Human resources', 'Training Hub'])
