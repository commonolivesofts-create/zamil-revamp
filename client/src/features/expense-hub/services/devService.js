// Test tools (only on servers with EXPENSE_HUB_DEV_TOOLS): the mail outbox and simulated Fusion.
import { ehApi, ehId } from '../ehClient.js'
import { SIMULATOR_ACTIONS } from '../pages/dev/devModel.js'

export const createDevService = (api = ehApi) =>
  Object.freeze({
    mail: (signal) => api.items('/dev/mail', undefined, signal),
    fusion: (signal) => api.get('/dev/fusion', undefined, signal),
    /** `action`: one of SIMULATOR_ACTIONS. */
    actOnInvoice: (invoiceId, action) => {
      if (!SIMULATOR_ACTIONS.includes(action)) throw new TypeError('Unknown simulator action')
      return api.post(`/dev/fusion/invoices/${ehId(invoiceId)}/${action}`)
    },
    setAutoAdvance: (enabled) => api.post('/dev/fusion/auto-advance', { enabled }),
    failNextSend: (httpStatus = 400) =>
      api.post('/dev/fusion/fail-next', { target: 'createInvoice', httpStatus }),
  })

export const devService = createDevService()
