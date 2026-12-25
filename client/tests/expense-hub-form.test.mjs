import test from 'node:test'
import assert from 'node:assert/strict'
import {
  emptyForm,
  formFromExpense,
  missingFields,
  prefillFromReceipt,
  receiptFromUpload,
  sortedResults,
  toExpenseInput,
} from '../src/features/expense-hub/expenseForm.js'

const upload = (over = {}) => ({
  receiptId: 5,
  originalName: 'albaik.png',
  mime: 'image/png',
  qr: {
    found: true,
    valid: true,
    fields: {
      sellerName: 'Al Baik Restaurant',
      vatNumber: '300055184400003',
      timestamp: '2026-10-12T13:25:00Z',
      total: '115.00',
      vat: '15.00',
    },
    errors: [],
  },
  ocr: { engine: 'none', fields: { merchant: null, date: null, total: null, vat: null } },
  duplicate: false,
  ...over,
})
const NO_QR = { found: false, valid: false, fields: null, errors: [] }

test('a valid ZATCA QR code fills the merchant, the Riyadh date and the SAR total', () => {
  assert.deepEqual(prefillFromReceipt(emptyForm('2026-10-18'), upload(), '2026-10-18'), {
    values: {
      merchant: 'Al Baik Restaurant',
      expenseDate: '2026-10-12',
      amount: '115.00',
      currency: 'SAR',
      taxInvoice: true,
    },
    filled: ['merchant', 'expenseDate', 'amount'],
  })
})

test('without a QR code the read text is used, and typed values are kept', () => {
  const read = upload({
    qr: NO_QR,
    ocr: {
      engine: 'tesseract',
      fields: { merchant: 'CAREEM TAXI', date: '2026-10-14', total: '48.00', vat: null },
    },
  })
  assert.deepEqual(
    prefillFromReceipt({ ...emptyForm('2026-10-18'), amount: '50' }, read, '2026-10-18'),
    {
      values: { merchant: 'CAREEM TAXI', expenseDate: '2026-10-14' },
      filled: ['merchant', 'expenseDate'],
    },
  )
  // A misread date in the future is not taken over.
  assert.deepEqual(prefillFromReceipt(emptyForm('2026-10-13'), read, '2026-10-13').filled, [
    'merchant',
    'amount',
  ])
  assert.equal(receiptFromUpload(read).ocrUsed, true)
  assert.equal(receiptFromUpload(read).qrValid, null, 'no QR found is not an invalid QR')
  assert.equal(receiptFromUpload(upload()).qrValid, true)
})

test('the API input is trimmed and drops what the category does not use', () => {
  const base = { ...emptyForm('2026-10-18'), typeId: 1, merchant: ' Al Baik ', amount: '1,150' }
  const standard = toExpenseInput({ ...base, quantity: '12' }, 'STANDARD', 9).input
  assert.equal(standard.merchant, 'Al Baik')
  assert.equal(standard.amount, '1150')
  assert.equal(standard.quantity, null)
  assert.equal(standard.receiptId, 9)
  const mileage = toExpenseInput({ ...base, quantity: '123.5' }, 'MILEAGE', null).input
  assert.equal(mileage.merchant, null)
  assert.equal(mileage.amount, null)
  assert.equal(mileage.quantity, '123.5')
  assert.equal(mileage.taxInvoice, false)
})

test('a malformed value names its field, and nothing is sent without a type', () => {
  const base = { ...emptyForm('2026-10-18'), typeId: 1 }
  const bad = toExpenseInput({ ...base, amount: '12.345', expenseDate: '' }, 'STANDARD', null)
  assert.equal(bad.input, null)
  assert.deepEqual(Object.keys(bad.issues).sort(), ['amount', 'expenseDate'])
  assert.ok(toExpenseInput({ ...base, quantity: '1.234' }, 'MILEAGE', null).issues.quantity)
  assert.deepEqual(toExpenseInput(emptyForm(), undefined, null), { input: null, issues: {} })
})

test('required fields follow the expense type', () => {
  const values = emptyForm('2026-10-18')
  assert.deepEqual(Object.keys(missingFields(values, null)), ['typeId'])
  assert.deepEqual(Object.keys(missingFields(values, { category: 'STANDARD' })), [
    'merchant',
    'amount',
    'description',
  ])
  assert.deepEqual(
    Object.keys(
      missingFields(values, { category: 'MILEAGE', attendeesReq: true, justificationReq: true }),
    ),
    ['quantity', 'description', 'attendees', 'justification'],
  )
})

test('a saved expense goes through the form unchanged', () => {
  const expense = {
    typeId: 3,
    category: 'STANDARD',
    expenseDate: '2026-10-10',
    merchant: 'Saudia',
    description: 'Flight',
    attendees: null,
    justification: 'Customer visit',
    amount: '1840.00',
    currency: 'SAR',
    quantity: null,
    tripId: 7,
    quickPayId: null,
    costCenter: null,
    taxInvoice: true,
  }
  const { category, ...fields } = expense
  assert.deepEqual(toExpenseInput(formFromExpense(expense), category, 4).input, {
    ...fields,
    receiptId: 4,
  })
})

test('blocking checks come first', () => {
  const results = [{ level: 'PASS' }, { level: 'WARN' }, { level: 'BLOCK' }]
  assert.deepEqual(
    sortedResults(results).map((result) => result.level),
    ['BLOCK', 'WARN', 'PASS'],
  )
  assert.equal(results[0].level, 'PASS', 'the list itself is not changed')
})
