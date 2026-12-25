// Pure rules of the "Claims to approve" page.
import { isOutcomeUnknown } from '../../../../services/api/apiClient.js'
import { PATHS as WF2_PATHS } from '../../../workflow-manager-v2/wf2Model.js'
import { plural } from '../../ehFormat.js'
import { EH_PATHS } from '../../expenseHubPaths.js'
import { ageOf } from '../queue/queueModel.js'

export const FLAG_LABEL = Object.freeze({
  OVER_LIMIT: 'Over the limit',
  MISSING_RECEIPT: 'Missing receipt',
  DUPLICATE: 'Possible duplicate',
  FOREIGN_CURRENCY: 'Foreign currency',
  QR_INVALID: 'Invalid QR code',
  INFO_REQUESTED: 'Information requested',
})

/** The filters: every claim is in exactly one of them, as in the server's summary. */
export const VIEWS = Object.freeze([
  { key: 'ready', label: 'Ready to approve', tone: 'ok' },
  { key: 'flagged', label: 'Flagged', tone: 'progress' },
  { key: 'info', label: 'Information requested', tone: 'primary' },
  { key: 'audit', label: 'To audit', tone: 'bad' },
])
export function viewOf(row) {
  if (row.isAudit) return 'audit'
  if (row.flags.includes('INFO_REQUESTED')) return 'info'
  return row.flags.length ? 'flagged' : 'ready'
}

export const matchWaiting = (row, query) =>
  (!query.view || viewOf(row) === query.view) &&
  (!query.flag || row.flags.includes(query.flag)) &&
  (!query.age || ageOf(row.assignedAt) === query.age)

export const isOverdue = (row, now = Date.now()) =>
  Boolean(row.dueAt) && Date.parse(row.dueAt) < now

/** Why a claim cannot be approved together with others, or null. */
const NOT_TOGETHER = Object.freeze({
  audit: 'An audit: open it to check the receipts first',
  info: 'A question about it is still open',
  flagged: 'Flagged: look at it before you approve it',
  ready: null,
})
export const cannotPick = (row) => NOT_TOGETHER[viewOf(row)]
/** A claim that can be decided from the list; the others are decided on their own page. */
export const decidesHere = (row) => ['ready', 'flagged'].includes(viewOf(row))

/** Where a claim opens: its audit, else its approval request, else the claim itself. */
export function pathOf(row, canOpen) {
  const audit = EH_PATHS.auditReport(row.reportId)
  if (row.canAudit && canOpen(audit)) return audit
  const request = WF2_PATHS.request(row.instanceId)
  return canOpen(request) ? request : EH_PATHS.report(row.reportId)
}

/**
 * Decides one claim after another. A refusal does not stop the rest; an answer that never came or
 * a session that ended does: `stopped` is that { row, error } and `left` the claims not sent.
 * When nothing was answered before it, the error is thrown as it is.
 */
export async function decideEach(rows, decide, onProgress) {
  const results = []
  for (const [index, row] of rows.entries()) {
    onProgress?.(index + 1)
    try {
      await decide(row)
      results.push({ row })
    } catch (error) {
      if (isOutcomeUnknown(error) || error?.status === 401 || error?.status == null) {
        if (!results.length) throw error
        return { results, stopped: { row, error }, left: rows.slice(index + 1) }
      }
      results.push({ row, error })
    }
  }
  return { results, stopped: null, left: [] }
}

const nameOf = (row) => `${row.reportNumber} · ${row.claimantName}`

/** What to tell after approving: which claims failed and why, by number. */
export function approvalFeedback({ results, stopped, left }) {
  const approved = results.filter((result) => !result.error)
  const failed = results.filter((result) => result.error)
  if (!failed.length && !stopped)
    return approved.length === 1
      ? `${approved[0].row.reportNumber} approved.`
      : `${plural(approved.length, 'claim')} approved.`
  return {
    kind: approved.length ? 'warning' : 'error',
    title: approved.length ? 'Not every claim was approved' : 'Nothing was approved',
    message: [
      approved.length && `${plural(approved.length, 'claim')} approved.`,
      failed.length && `${plural(failed.length, 'claim')} could not be approved.`,
      stopped && 'The connection failed, so the rest was not sent. Check the list and try again.',
    ]
      .filter(Boolean)
      .join(' '),
    details: [
      ...failed.map(({ row, error }) => `${nameOf(row)}: ${error.message}`),
      ...(stopped ? [`${nameOf(stopped.row)}: no answer, it may have been approved.`] : []),
      ...left.map((row) => `${nameOf(row)}: not sent.`),
    ],
  }
}
