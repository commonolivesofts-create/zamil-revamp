// Business-unit names shown to users (formerly IPP BU and FPP BU).
export const DIVISION_LABEL = Object.freeze({ AAP: 'AAP BU', PKG: 'PKG BU' })

// The two CI3 forms that share the MDF tables (legacy MDF.php): disposal ('mdf') and
// recycle / re-grind ('sof'). Each has its own path, RBAC resource and request types.
export const MATERIAL_FORMS = Object.freeze({
  disposal: Object.freeze({
    key: 'disposal',
    base: '/operations/material-disposal',
    resource: 'OPERATIONS.MATERIAL_DISPOSAL',
    title: 'Material Disposal Form',
    short: 'Material Disposal',
    noun: 'material disposal request',
    plural: 'disposal requests',
    typeLabel: 'Disposal type',
    icon: 'package',
    types: Object.freeze(['sell', 'dispose', 'quality dispose', 'qa-hold', 'qa-return']),
    // Legacy MDFFlow: only Sell and Dispose skip the QHSE manager's approval.
    skipsQhse: Object.freeze(['sell', 'dispose']),
    // Printed control block, as on the CI3 form.
    control: Object.freeze({ number: 'ZPI.LWH.FM.10', version: '1.1', revised: '15 Apr 2019' }),
  }),
  recycle: Object.freeze({
    key: 'recycle',
    base: '/operations/material-recycle',
    resource: 'OPERATIONS.MATERIAL_RECYCLE',
    title: 'Material Recycle (Re-grind) Form',
    short: 'Material Recycle',
    noun: 'material recycle request',
    plural: 'recycle requests',
    typeLabel: 'Recycle type',
    icon: 'recycle',
    types: Object.freeze(['crf-return', 'reject-material', 'npi', 'expired']),
    skipsQhse: Object.freeze([]),
    control: Object.freeze({ number: 'ZPI.LWH.FM.11', version: '1.1', revised: '15 Apr 2019' }),
  }),
})

export const TYPE_LABEL = Object.freeze({
  sell: 'Sell',
  dispose: 'Dispose',
  'quality dispose': 'Quality dispose',
  'qa-hold': 'QA hold',
  'qa-return': 'QA return',
  'crf-return': 'CRF return',
  'reject-material': 'Reject material',
  npi: 'NPI',
  expired: 'Expired material',
})

// The stored CI3 statuses and the words shown for them (Approved: older rows).
export const STATUS_LABEL = Object.freeze({
  Draft: 'Draft',
  Inprocess: 'In process',
  Accepted: 'Approved',
  Approved: 'Approved',
  Rejected: 'Rejected',
})
export const statusLabel = (status) => STATUS_LABEL[status] ?? status ?? '—'

export const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1)

// Like CI3, the subinventory is optional: the stock limit applies only when one is chosen
// (`available` known); the server re-checks it on save.
export function quantityProblem(quantity, available) {
  const value = Number(quantity)
  if (!Number.isFinite(value) || value <= 0) return 'Enter a quantity greater than zero.'
  if (available != null && Number.isFinite(Number(available)) && value > Number(available))
    return 'Quantity exceeds available stock.'
  return ''
}

export function draftIssues(lines) {
  const seen = new Set()
  return lines.map((line) => {
    if (!line.code) return 'Select a material code.'
    const key = JSON.stringify([line.code, line.subinventory])
    if (seen.has(key)) return 'Combine quantities for this item and subinventory on one line.'
    seen.add(key)
    return quantityProblem(line.quantity, line.available)
  })
}
