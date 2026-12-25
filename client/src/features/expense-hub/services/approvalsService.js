// The claims waiting for the signed-in person's decision. Deciding is requestActions.js.
import { ehApi } from '../ehClient.js'

export const createApprovalsService = (api = ehApi) =>
  Object.freeze({
    /** { items, summary: { count, amountSar, oldestAt, flagged, infoRequested, audits } } */
    waiting: (signal) => api.get('/approvals/waiting', undefined, signal),
  })

export const approvalsService = createApprovalsService()
