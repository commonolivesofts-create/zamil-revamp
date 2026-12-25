// Pure figures behind the Training Hub dashboard (kept apart from the components so they can be
// reasoned about and tested on their own).
import { TH_PATHS } from '../../trainingHubPaths.js'
import { fmtDate, plural } from '../../thFormat.js'

/** Whole percent of `part` in `whole`; null when there is nothing to measure. */
export const percentOf = (part, whole) =>
  typeof part === 'number' && whole ? Math.round((part / whole) * 100) : null

/**
 * The caller's skill profile (GET /skills/me rows) summarised: open gaps (critical first, then
 * the widest), and the shares of required and critical skills met.
 */
export function skillSummary(rows = []) {
  const profile = rows.filter((r) => r.requirement && r.requirement !== 'U')
  const met = (r) => r.currentLevel >= r.targetLevel
  const gaps = profile
    .filter((r) => !met(r))
    .sort(
      (a, b) =>
        Number(b.critical) - Number(a.critical) ||
        b.targetLevel - b.currentLevel - (a.targetLevel - a.currentLevel),
    )
  const required = profile.filter((r) => r.requirement === 'R')
  const critical = profile.filter((r) => r.critical)
  const lastAssessed = rows.reduce(
    (latest, r) => (r.assessedAt && (!latest || r.assessedAt > latest) ? r.assessedAt : latest),
    null,
  )
  return {
    profile: profile.length,
    gaps,
    criticalGaps: gaps.filter((g) => g.critical),
    requiredMet: percentOf(required.filter(met).length, required.length),
    criticalMet: percentOf(critical.filter(met).length, critical.length),
    assessed: percentOf(profile.filter((r) => r.assessedAt).length, profile.length),
    lastAssessed,
  }
}

// Request statuses grouped for the "My requests" bar.
const REQUEST_GROUPS = Object.freeze([
  { key: 'pending', label: 'In approval', tone: 'wait', statuses: ['PENDING'] },
  { key: 'approved', label: 'Approved', tone: 'matrix', statuses: ['APPROVED'] },
  { key: 'waitlisted', label: 'Waitlisted', tone: 'rewards', statuses: ['WAITLISTED'] },
  { key: 'done', label: 'Attended', tone: 'good', statuses: ['ATTENDED', 'COMPLETED'] },
  {
    key: 'closed',
    label: 'Closed',
    tone: 'idle',
    statuses: ['REJECTED', 'WITHDRAWN', 'NO_SHOW', 'NOT_PASSED'],
  },
])

/** SegmentBar parts of the caller's requests by status group. */
export const requestMix = (requests) =>
  REQUEST_GROUPS.map(({ statuses, ...group }) => ({
    ...group,
    count: requests ? requests.filter((r) => statuses.includes(r.status)).length : undefined,
  }))

/** The caller's next approved session that has not started. */
export const nextSession = (requests = [], today) =>
  requests
    .filter((r) => r.status === 'APPROVED' && r.session?.startDate >= today)
    .sort((a, b) => a.session.startDate.localeCompare(b.session.startDate))[0] ?? null

/**
 * Everything waiting on the caller, for the action centre: approvals, open assessments, trainer
 * work (attendance to mark, marks to release), skill profiles awaiting HR, critical gaps.
 */
export function attentionItems({
  counts = {},
  trainerSessions = [],
  criticalGaps = [],
  skillName,
  today,
}) {
  const items = []
  if (counts.approvals)
    items.push({
      key: 'approvals',
      area: 'rewards',
      count: counts.approvals,
      label: `${plural(counts.approvals, 'request')} waiting for your decision`,
      tag: 'Approvals',
      to: TH_PATHS.approvals,
    })
  if (counts.examsOpen)
    items.push({
      key: 'exams',
      area: 'catalog',
      count: counts.examsOpen,
      label: `${plural(counts.examsOpen, 'assessment')} open to take`,
      tag: 'Assessments',
      to: TH_PATHS.assessments,
    })
  for (const s of trainerSessions) {
    const to = `${TH_PATHS.attendance}?session=${s.id}`
    if (s.startDate <= today && !s.attendanceLocked && s.learners)
      items.push({
        key: `attendance-${s.id}`,
        area: 'team',
        count: s.learners,
        label: `Mark attendance: ${s.title}`,
        detail: `${fmtDate(s.startDate)} · ${plural(s.learners, 'learner')}`,
        tag: 'Trainer',
        to,
      })
    else if (s.attendanceLocked && s.examStatus && !s.resultsReleased)
      items.push({
        key: `release-${s.id}`,
        area: 'team',
        icon: 'clipboard-check',
        label: `Add practical marks and release: ${s.title}`,
        detail: 'Released results update skill levels',
        tag: 'Trainer',
        to,
      })
  }
  if (counts.profilesPending)
    items.push({
      key: 'profiles',
      area: 'matrix',
      count: counts.profilesPending,
      label: `${plural(counts.profilesPending, 'skill profile')} pending HR approval`,
      tag: 'Job skills matrix',
      to: TH_PATHS.jsm,
    })
  if (criticalGaps.length)
    items.push({
      key: 'critical',
      area: 'appraisals',
      count: criticalGaps.length,
      label: `${plural(criticalGaps.length, 'critical skill gap')} to close`,
      detail: criticalGaps
        .slice(0, 2)
        .map((g) => skillName(g.skillId))
        .filter(Boolean)
        .join(', '),
      tag: 'My skills',
      to: TH_PATHS.skills,
    })
  return items
}
