// The approval inbox and the decision on one step.
import { ehApi, ehId } from '../ehClient.js'

export const createApprovalsService = (api = ehApi) => {
  const decide = (stepId, decision, body) =>
    api.post(`/approvals/${ehId(stepId)}/${decision}`, body)
  return Object.freeze({
    inbox: (signal) => api.items('/approvals/inbox', undefined, signal),
    approve: (stepId, comment) => decide(stepId, 'approve', comment ? { comment } : {}),
    reject: (stepId, comment) => decide(stepId, 'reject', { comment }),
    requestInfo: (stepId, comment) => decide(stepId, 'request-info', { comment }),
  })
}

export const approvalsService = createApprovalsService()
