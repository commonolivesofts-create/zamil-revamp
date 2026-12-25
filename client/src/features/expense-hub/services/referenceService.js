// Lists the forms choose from.
import { ehApi } from '../ehClient.js'

export const createReferenceService = (api = ehApi) =>
  Object.freeze({
    expenseTypes: (signal) => api.items('/ref/expense-types', undefined, signal),
    currencies: (signal) => api.items('/ref/currencies', undefined, signal),
    myTrips: (signal) => api.items('/ref/trips/mine', undefined, signal),
    myQuickPays: (signal) => api.items('/quick-pays/mine', undefined, signal),
    costCenters: (signal) => api.items('/ref/coa', { segment: 'COST_CENTER' }, signal),
    /** People search (approvers, setup and Finance only). */
    employees: (q, signal) => api.items('/ref/employees', { q, limit: 20 }, signal),
  })

export const referenceService = createReferenceService()
