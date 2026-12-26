// Technical: routes, breadcrumb and the business units.
export const QT_BREADCRUMB = Object.freeze(['Technical'])

export const QT_PATHS = Object.freeze({
  dashboard: '/technical/dashboard',
  toolTrial: '/technical/tool-trial',
  trial: '/technical/trial',
  validation: '/technical/validation',
})
export const reportPath = (path) => `${path}/report`
export const consumptionPath = (path, id) => `${path}/${id}/consumption`
export const permissionOf = (spec, action) => `TECHNICAL.${spec.resource}:${action}`

// Business units after the IPP/FPP rename (docs/handoffs/BUSINESS-UNIT-RENAME.md).
export const DIVISIONS = Object.freeze([
  Object.freeze({ value: 'AAP', label: 'AAP BU' }),
  Object.freeze({ value: 'PKG', label: 'PKG BU' }),
])
