// The Expense Hub's system options: plain labels, groups and input checks. The server keeps the
// last word (setup.service.js, validateOption); its message is shown under the option.
import { BUSINESS_UNITS } from './setupModel.js'

const option = (label, help = '', more = {}) => ({ label, help, ...more })

const LIST_HINT = 'A list of names, e.g. ["Business Trip"]'

export const OPTIONS = Object.freeze({
  VAT_RATE: option('VAT rate', 'The rate receipts are checked against.', { unit: '%' }),
  VAT_RECOVERY: option('Recover input VAT', 'Claims input VAT from ZATCA receipts.'),
  RATE_TYPE: option('Exchange rate type', 'The conversion rate type read from Oracle Fusion.'),
  RATE_STALE_DAYS: option(
    'Warn about old exchange rates',
    'When the rate used is older than this.',
    {
      unit: 'days',
    },
  ),
  TRIP_DATE_TOLERANCE_DAYS: option(
    'Business trip tolerance',
    'How far an expense date may be outside the trip.',
    { unit: 'days' },
  ),
  APPROVAL_MAX_LEVELS: option(
    'Line-manager levels',
    'How many levels approve a claim. 0 goes up to the top.',
    { unit: 'levels' },
  ),
  CEO_THRESHOLD_SAR: option(
    'CEO threshold',
    'Used by approval steps that apply above a total and have no amount of their own.',
    { unit: 'SAR' },
  ),
  REMINDER_DAYS: option('Approval reminder', 'Sent when a step has waited this long.', {
    unit: 'days',
  }),
  ESCALATION_DAYS: option('Approval escalation', 'Sent when a step has waited this long.', {
    unit: 'days',
  }),
  INVOICE_SEND_MODE: option(
    'Send approved reports',
    'By Finance on the Payables page, or by the hourly job.',
    {
      choices: [
        { value: 'MANUAL', label: 'By Finance' },
        { value: 'AUTO', label: 'Automatic' },
      ],
    },
  ),
  ATTACH_RECEIPTS_TO_INVOICE: option('Attach receipts', 'Adds the receipt files to the invoice.'),
  TAX_CLASSIFICATION_CODE: option('Tax classification', 'Only used while input VAT is recovered.'),
  FUSION_INVOICE_TYPE: option('Invoice type'),
  FUSION_INVOICE_SOURCE: option('Invoice source'),
  FUSION_PAYMENT_METHOD: option('Payment method'),
  FUSION_PAY_GROUP: option('Pay group'),
  FUSION_PAYMENT_TERMS: option('Payment terms'),
  FUSION_INVOICE_DFF: option(
    'Invoice flexfield',
    'Field names and texts. {invoiceNumber} and {invoiceDate} are filled in.',
  ),
  FUSION_BU_NAME: option('Business unit name in Payables'),
  TRIP_ABSENCE_TYPES: option('Absence types read as trips', LIST_HINT),
  TRIP_DESTINATION_FIELD: option(
    'Trip destination field',
    'Columns of the business leave report, e.g. ATTRIBUTE3,ATTRIBUTE2',
  ),
  QUICKPAY_ELEMENTS: option(
    'Payroll elements read as Quick Pays',
    `${LIST_HINT}. An empty list [] reads every Quick Pay.`,
  ),
  ACCT_EMPLOYEE_LIABILITY: option('Employee liability'),
  ACCT_INPUT_VAT: option('Input VAT'),
  ACCT_ADVANCE_CLEARING: option('Advance clearing'),
  ACCT_CARD_PAYABLE: option('Card issuer payable'),
  ACCT_QUICKPAY: option('Quick Pay invoices'),
})

const GROUPS = Object.freeze([
  {
    key: 'general',
    title: 'General',
    icon: 'settings',
    keys: ['VAT_RATE', 'VAT_RECOVERY', 'RATE_TYPE', 'RATE_STALE_DAYS', 'TRIP_DATE_TOLERANCE_DAYS'],
  },
  {
    key: 'approvals',
    title: 'Approvals',
    icon: 'workflow',
    keys: ['APPROVAL_MAX_LEVELS', 'CEO_THRESHOLD_SAR', 'REMINDER_DAYS', 'ESCALATION_DAYS'],
  },
  {
    key: 'payables',
    title: 'Oracle Fusion Payables',
    icon: 'landmark',
    keys: [
      'INVOICE_SEND_MODE',
      'ATTACH_RECEIPTS_TO_INVOICE',
      'TAX_CLASSIFICATION_CODE',
      'FUSION_INVOICE_TYPE',
      'FUSION_INVOICE_SOURCE',
      'FUSION_PAYMENT_METHOD',
      'FUSION_PAY_GROUP',
      'FUSION_PAYMENT_TERMS',
      'FUSION_INVOICE_DFF',
    ],
  },
  {
    key: 'sync',
    title: 'What the nightly sync reads',
    icon: 'cloud-download',
    keys: ['TRIP_ABSENCE_TYPES', 'TRIP_DESTINATION_FIELD', 'QUICKPAY_ELEMENTS'],
  },
])

const ACCOUNT = 'ACCT_'
/** Options the per-unit table shows: the accounts and the unit's name in Payables. */
const inUnitTable = ({ optionKey, businessUnit }) =>
  businessUnit !== '*' && (optionKey.startsWith(ACCOUNT) || optionKey === 'FUSION_BU_NAME')

export const optionId = ({ optionKey, businessUnit }) => `${optionKey}|${businessUnit}`

/** Label, help, unit and choices; an option this page does not know keeps the server's text. */
export const describeOption = ({ optionKey, description }) =>
  OPTIONS[optionKey] ?? option(description || optionKey)

/** The groups of single options; anything unlisted goes under General, so nothing is hidden. */
export function optionGroups(rows) {
  const single = rows.filter((row) => !inUnitTable(row))
  const listed = new Set(GROUPS.flatMap(({ keys }) => keys))
  return GROUPS.map((group, index) => ({
    ...group,
    rows: [
      ...group.keys.flatMap((key) => single.filter((row) => row.optionKey === key)),
      ...(index === 0 ? single.filter((row) => !listed.has(row.optionKey)) : []),
    ],
  })).filter((group) => group.rows.length)
}

/** The per-unit table: one line per option, one row per unit (undefined when not stored). */
export function unitTable(rows) {
  const stored = new Map(rows.filter(inUnitTable).map((row) => [optionId(row), row]))
  const keys = [...new Set([...stored.values()].map((row) => row.optionKey))]
  return keys.map((optionKey) => ({
    optionKey,
    cells: BUSINESS_UNITS.map((businessUnit) => stored.get(optionId({ optionKey, businessUnit }))),
  }))
}

const isJson = (value) => {
  try {
    JSON.parse(value)
    return true
  } catch {
    return false
  }
}

/** The obvious mistakes, before asking the server. */
export function optionProblem({ optionKey, valueType }, input) {
  const value = input.trim()
  if (value.length > 400) return 'Use at most 400 characters.'
  if (!value) return 'Enter a value.'
  if (valueType === 'NUMBER' && !/^\d+(\.\d+)?$/.test(value)) return 'Enter a number.'
  if (valueType === 'JSON' && !isJson(value))
    return optionKey === 'FUSION_INVOICE_DFF'
      ? 'Enter field names and texts, e.g. {"rirNumber":"{invoiceNumber}"}'
      : 'Enter a list of names, e.g. ["Business Trip"]'
  return ''
}
