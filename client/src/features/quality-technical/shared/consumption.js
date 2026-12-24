// Rows of the material consumption report. Pure.
import { numberError } from '../../hr/recruitment/shared/formValidation.js'

export const EMPTY_ROW = Object.freeze({ code: '', description: '', quantity: '', remarks: '' })

// Trial: the saved material lines with the quantity really used. Validation: a free list.
export const consumptionRows = (record, fixed) =>
  fixed
    ? record.form.materials.filter((line) => line.item)
    : record.consumption.length
      ? record.consumption
      : [EMPTY_ROW]

// One error per row; blank free rows are ignored.
export const isBlankRow = (row) => !Object.values(row).some((value) => value.trim())
export function rowError(row, fixed) {
  if (fixed) return numberError(row.actualKg, { decimals: 3 })
  if (isBlankRow(row)) return ''
  if (!row.code.trim()) return 'Enter the material code.'
  return row.quantity ? numberError(row.quantity, { decimals: 3 }) : 'Enter the quantity used.'
}
