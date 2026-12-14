// Requisition approval (Workflow Manager V2) in business words. Pure JavaScript for Node tests.

export const APPROVAL_STATUS = Object.freeze({
  IN_PROCESS: { label: 'In approval', tone: 'warn' },
  RETURNED: { label: 'Returned for correction', tone: 'warn' },
  APPROVED: { label: 'Approved', tone: 'ok' },
  REJECTED: { label: 'Rejected', tone: 'bad' },
  CANCELLED: { label: 'Cancelled', tone: 'bad' },
  WITHDRAWN: { label: 'Withdrawn by requester', tone: 'warn' },
  SUPERSEDED: { label: 'Resubmitted as a new round', tone: 'warn' },
})

/** History entries people care about (system bookkeeping such as STATUS_APPLIED is hidden). */
export const APPROVAL_ACTION_LABELS = Object.freeze({
  SUBMITTED: 'Submitted',
  RESUBMITTED: 'Resubmitted after rejection',
  RESUBMITTED_AFTER_CORRECTION: 'Resubmitted after correction',
  RESUBMITTED_AS_NEW_ROUND: 'Resubmitted after correction (approval restarted)',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  RETURNED: 'Returned for correction',
  TASK_FORWARDED: 'Forwarded',
  TASK_REASSIGNED: 'Reassigned',
  TASK_DELEGATED: 'Delegated',
  TASK_ESCALATED: 'Escalated',
  RFI_REQUESTED: 'Asked for information',
  RFI_ANSWERED: 'Information given',
  RFI_WITHDRAWN: 'Information request withdrawn',
  STAGE_SKIPPED: 'Level skipped',
  REQUEST_CANCELLED: 'Cancelled',
  REQUEST_WITHDRAWN: 'Withdrawn by requester',
})

/** The visible history, newest first. */
export const visibleActions = (actions) => actions.filter((a) => APPROVAL_ACTION_LABELS[a.actionCode]).reverse()

/** done | current | waiting | skipped | stopped, for one level of a cycle. */
export function stageState(cycle, stage) {
  if (stage.status === 'APPROVED') return 'done'
  if (stage.status === 'SKIPPED') return 'skipped'
  if (stage.status === 'REJECTED' || stage.status === 'CANCELLED' || stage.status === 'RETURNED') return 'stopped'
  if (stage.status === 'ACTIVE' || (['IN_PROCESS', 'RETURNED'].includes(cycle.status) && stage.stageNo === cycle.currentStageNo)) return 'current'
  return 'waiting'
}

/** One sentence: where the request is now. */
export function approvalSummary(cycle) {
  if (cycle.status === 'APPROVED') return 'Every level approved this requisition.'
  if (cycle.status === 'REJECTED') return 'Rejected. Correct the requisition and select Resubmit for Approval.'
  if (cycle.status === 'CANCELLED') return 'The approval was cancelled. You can submit the requisition again.'
  if (cycle.status === 'RETURNED') return 'Returned for correction. Update the requisition and submit it again; approval continues where it stopped.'
  const stage = cycle.stages.find((s) => s.stageNo === cycle.currentStageNo)
  const holders = [
    ...new Set(
      cycle.tasks
        .filter((task) => task.stageNo === cycle.currentStageNo && task.status === 'OPEN' && task.holderName)
        .map((task) => task.holderName),
    ),
  ]
  if (!stage) return 'In approval.'
  return holders.length ? `Waiting for ${holders.join(', ')} (${stage.levelName}).` : `Waiting at ${stage.levelName}.`
}
