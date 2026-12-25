// The signed-in person's Expense Hub profile and the figures on the home page.
import { ehApi } from '../ehClient.js'

export const createProfileService = (api = ehApi) =>
  Object.freeze({
    me: (signal) => api.get('/me', undefined, signal),
    employeeDashboard: (signal) => api.get('/dashboards/employee', undefined, signal),
    approverDashboard: (signal) => api.get('/dashboards/approver', undefined, signal),
    financeDashboard: (signal) => api.get('/dashboards/finance', undefined, signal),
  })

export const profileService = createProfileService()
