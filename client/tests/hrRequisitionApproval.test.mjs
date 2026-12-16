import assert from 'node:assert/strict'
import test from 'node:test'
import { approvalSummary, stageState, visibleActions } from '../src/features/hr/recruitment/personnel-requisition/approvalModel.js'

const cycle = (overrides = {}) => ({
  cycleNo: 1,
  status: 'IN_PROCESS',
  currentStageNo: 2,
  stages: [
    { stageNo: 1, levelName: 'Direct supervisor', status: 'APPROVED' },
    { stageNo: 2, levelName: "Supervisor's manager", status: 'ACTIVE' },
    { stageNo: 3, levelName: 'Chief Executive Officer', status: 'SKIPPED' },
    { stageNo: 4, levelName: 'HR and Administration Manager', status: 'PENDING' },
  ],
  tasks: [
    { stageNo: 1, holderName: 'Test Manager', status: 'COMPLETED' },
    { stageNo: 2, holderName: 'Test General Manager', status: 'OPEN' },
  ],
  actions: [
    { actionCode: 'SUBMITTED', actorName: 'Test Employee' },
    { actionCode: 'TASK_ASSIGNED' },
    { actionCode: 'APPROVED', actorName: 'Test Manager', comment: 'Fine' },
    { actionCode: 'STATUS_APPLIED' },
  ],
  ...overrides,
})

test('requisition approval progress reads in business words', () => {
  const c = cycle()
  assert.deepEqual(c.stages.map((s) => stageState(c, s)), ['done', 'current', 'skipped', 'waiting'])
  assert.equal(approvalSummary(c), "Waiting for Test General Manager (Supervisor's manager).")
  assert.deepEqual(visibleActions(c.actions).map((a) => a.actionCode), ['APPROVED', 'SUBMITTED'], 'newest first, bookkeeping hidden')
  assert.match(approvalSummary(cycle({ status: 'REJECTED' })), /Resubmit for Approval/)
  assert.match(approvalSummary(cycle({ status: 'RETURNED' })), /continues where it stopped/)
  assert.equal(approvalSummary(cycle({ status: 'APPROVED' })), 'Every level approved this requisition.')
})
