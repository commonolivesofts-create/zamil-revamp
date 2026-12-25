// Pure rules over one report's approval rounds (`report.workflow`, newest round first).

/** The newest round, or undefined while the report was never submitted. */
export const latestRound = (report) => report.workflow.cycles[0]

/**
 * Who sent the report back and why, from the newest round: { outcome, name, levelName, comment },
 * or null. Rejected claims wait for a correction; returned ones are a draft again.
 */
export function sentBack(report) {
  const round = latestRound(report)
  if (!['REJECTED', 'RETURNED'].includes(round?.status)) return null
  const decision = round.stages
    .flatMap(({ levelName, decisions }) => decisions.map((item) => ({ ...item, levelName })))
    .findLast(({ outcome }) => outcome === round.status)
  return decision ? { ...decision, name: decision.name ?? 'the approver' } : null
}

/** "2 of 4 approved", or how the round ended. */
export function roundSummary(round, statusLabels) {
  if (round.status !== 'IN_PROCESS') return statusLabels[round.status] ?? round.status
  const needed = round.stages.filter((stage) => !['SKIPPED', 'CANCELLED'].includes(stage.status))
  const approved = needed.filter((stage) => stage.status === 'APPROVED').length
  return `${approved} of ${needed.length} approved`
}

/** The people who still have to decide at a step: its approvers without those who already did. */
export const stillToDecide = ({ approvers, decisions }) => {
  const decided = new Set(decisions.map(({ name }) => name))
  return approvers.filter((name) => !decided.has(name))
}

/** The expenses of a claim with a policy warning, a block or no receipt although one is needed. */
export const flaggedLines = (lines) =>
  lines.filter(
    (line) => line.violations.length > 0 || (line.receiptRequired && !line.receiptAttached),
  )
