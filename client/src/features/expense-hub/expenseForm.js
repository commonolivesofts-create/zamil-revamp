// The expense form's values, their API input and what a receipt fills in (pure, tested).
import { riyadhDate } from './ehFormat.js'

/** Fields a receipt can fill in; marked on the form until the user edits them. */
export const PREFILL_FIELDS = Object.freeze(['merchant', 'expenseDate', 'amount'])

const LIMITS = Object.freeze({
  merchant: 240,
  description: 500,
  attendees: 500,
  justification: 1000,
  costCenter: 30,
})
export const FIELD_MAX = LIMITS

export const emptyForm = (today = riyadhDate()) => ({
  typeId: null,
  expenseDate: today,
  merchant: '',
  description: '',
  attendees: '',
  justification: '',
  amount: '',
  currency: 'SAR',
  quantity: '',
  tripId: '',
  quickPayId: '',
  costCenter: '',
  taxInvoice: true,
})

/** A saved expense as form values. Select values are text; '' means none (or the default). */
export const formFromExpense = (expense) => ({
  typeId: expense.typeId,
  expenseDate: expense.expenseDate,
  merchant: expense.merchant ?? '',
  description: expense.description ?? '',
  attendees: expense.attendees ?? '',
  justification: expense.justification ?? '',
  amount: expense.category === 'STANDARD' ? (expense.amount ?? '') : '',
  currency: expense.currency,
  quantity: expense.category === 'MILEAGE' ? (expense.quantity ?? '') : '',
  tripId: expense.tripId ? String(expense.tripId) : '',
  quickPayId: expense.quickPayId ? String(expense.quickPayId) : '',
  costCenter: expense.costCenter ?? '',
  taxInvoice: expense.taxInvoice,
})

/** What the receipt pane shows, from a saved line or a fresh upload. qrValid null: no QR found. */
export const receiptFromExpense = ({ receipt }) =>
  receipt && {
    receiptId: receipt.receiptId,
    mime: receipt.mime,
    originalName: receipt.originalName,
    qrValid: receipt.qrValid,
    qr: null,
    ocrUsed: false,
    duplicate: false,
  }
export const receiptFromUpload = (upload) => ({
  receiptId: upload.receiptId,
  mime: upload.mime,
  originalName: upload.originalName,
  qrValid: upload.qr.found ? upload.qr.valid : null,
  qr: upload.qr,
  ocrUsed: upload.ocr.engine !== 'none' && !upload.qr.valid,
  duplicate: upload.duplicate,
})

const blank = (value) => value.trim() || null

/**
 * { input, issues }: the API input for the form, or null with the problems per field. No type
 * yet: neither (nothing can be checked). Business rules (missing merchant, limits, dates) are the
 * server's policy checks; only the shape of a value is checked here.
 */
export function toExpenseInput(values, category, receiptId) {
  if (values.typeId === null || !category) return { input: null, issues: {} }
  const standard = category === 'STANDARD'
  const input = {
    typeId: values.typeId,
    expenseDate: values.expenseDate,
    merchant: standard ? blank(values.merchant) : null,
    description: blank(values.description),
    attendees: blank(values.attendees),
    justification: blank(values.justification),
    amount: standard ? (blank(values.amount)?.replace(/,/g, '') ?? null) : null,
    currency: standard ? values.currency : 'SAR',
    quantity: category === 'MILEAGE' ? blank(values.quantity) : null,
    tripId: values.tripId ? Number(values.tripId) : null,
    quickPayId: values.quickPayId ? Number(values.quickPayId) : null,
    costCenter: blank(values.costCenter),
    taxInvoice: standard ? values.taxInvoice : false,
    receiptId,
  }
  const issues = {}
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.expenseDate)) issues.expenseDate = 'Enter the date.'
  if (input.amount !== null && !/^\d{1,12}(\.\d{1,2})?$/.test(input.amount))
    issues.amount = 'Enter an amount like 150 or 150.00.'
  if (input.quantity !== null && !/^\d{1,6}(\.\d{1,2})?$/.test(input.quantity))
    issues.quantity = 'Enter the kilometres, like 120 or 12.5.'
  for (const [field, max] of Object.entries(LIMITS))
    if (input[field]?.length > max) issues[field] = `Use at most ${max} characters.`
  return Object.keys(issues).length ? { input: null, issues } : { input, issues }
}

/** Fields that must be filled before saving (the server refuses the same ones as DETAILS). */
export function missingFields(values, type) {
  const missing = {}
  if (!type) return { typeId: 'Choose an expense type.' }
  if (type.category === 'STANDARD') {
    if (!values.merchant.trim()) missing.merchant = 'Enter the merchant.'
    if (!values.amount.trim()) missing.amount = 'Enter the amount.'
  } else if (!values.quantity.trim()) missing.quantity = 'Enter the kilometres.'
  if (!values.description.trim()) missing.description = 'Enter the business purpose.'
  if (type.attendeesReq && !values.attendees.trim()) missing.attendees = 'Enter the attendees.'
  if (type.justificationReq && !values.justification.trim())
    missing.justification = 'Enter a justification.'
  return missing
}

/**
 * What an uploaded receipt fills in: { values, filled }. The QR code wins over read text, a field
 * the user already filled is kept, and a date in the future is ignored. A ZATCA QR code is a
 * Saudi tax invoice, so its total is always in SAR.
 */
export function prefillFromReceipt(current, upload, today = riyadhDate()) {
  const qr = upload.qr.found && upload.qr.fields ? upload.qr.fields : null
  const text = upload.ocr.fields
  const merchant = qr?.sellerName ?? text?.merchant
  const date = qr?.timestamp ? riyadhDate(qr.timestamp) : text?.date
  const total = qr?.total ?? text?.total
  const values = {}
  const filled = []
  if (merchant && !current.merchant.trim()) {
    values.merchant = merchant
    filled.push('merchant')
  }
  if (date && date <= today) {
    values.expenseDate = date
    filled.push('expenseDate')
  }
  if (total && !current.amount.trim()) {
    values.amount = total
    filled.push('amount')
    if (qr) values.currency = 'SAR'
  }
  if (qr && upload.qr.valid) values.taxInvoice = true
  return { values, filled }
}

const LEVEL_ORDER = Object.freeze({ BLOCK: 0, WARN: 1, PASS: 2 })
/** Policy results, the blocking ones first. */
export const sortedResults = (results = []) =>
  [...results].sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level])
