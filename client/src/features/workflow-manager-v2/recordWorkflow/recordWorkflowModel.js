// Record workflow (Workflow Manager V2) for every form page: API and wording, no React.
// Relative imports keep this module loadable by the Node-native tests.
import { apiClient } from '../../../services/api/apiClient.js'

const BASE = '/workflow-v2/record-workflow'

export const recordWorkflowApi = Object.freeze({
  async forPath(path, { signal } = {}) {
    const { data } = await apiClient.get(BASE, { params: { path }, signal, retryRead: false })
    return data ?? null
  },
  async submit({ formCode, recordKey }) {
    // Starting approval writes the whole first level: allow a slow database link.
    const { data } = await apiClient.post(
      `${BASE}/submit`,
      { formCode, recordKey },
      { timeout: 60_000 },
    )
    return data
  },
})

/** Words for where the record stands. */
export function approvalSummary(state) {
  const latest = state.latest
  switch (state.phase) {
    case 'NEW':
      return {
        tone: 'idle',
        title: 'Approval workflow',
        text: 'This form is approved through a workflow. Save the request first, then submit it for approval here.',
      }
    case 'IN_PROCESS': {
      const level = latest?.levelName ? ` at ${latest.levelName}` : ''
      const who = latest?.waitingOn?.length ? `, waiting on ${latest.waitingOn.join(', ')}` : ''
      return { tone: 'progress', title: 'In approval', text: `Submitted for approval${level}${who}.` }
    }
    case 'APPROVED':
      return { tone: 'done', title: 'Approved', text: 'The approval workflow is complete.' }
    case 'RESUBMIT':
      return { tone: 'warn', title: 'Rejected', text: 'Correct and save the record, then resubmit it for approval.' }
    case 'SUBMIT':
      if (latest?.status === 'RETURNED')
        return { tone: 'warn', title: 'Returned for correction', text: 'Correct and save the record, then submit it again. Approval starts again from the first level.' }
      if (latest?.status === 'WITHDRAWN')
        return { tone: 'idle', title: 'Withdrawn', text: 'Edit the record if needed, then submit it again. Approval starts again from the first level.' }
      return { tone: 'idle', title: 'Not submitted', text: 'Save your changes, then submit the record for approval.' }
    default:
      return { tone: 'idle', title: state.statusValue ?? 'Status', text: 'This record cannot be submitted in its current status.' }
  }
}
