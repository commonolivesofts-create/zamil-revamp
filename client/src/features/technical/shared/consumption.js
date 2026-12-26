// Rows of the material consumption report. Pure.
import { textLimitError } from '../../hr/recruitment/shared/formValidation.js'
import { decimalError, remarksError } from './qtSpec.js'

export const EMPTY_ROW = Object.freeze({ code: '', description: '', quantity: '', remarks: '' })

// Trial: the saved material lines with the quantity really used. Validation: a free list.
export const consumptionRows = (record, fixed) =>
  fixed
    ? record.form.materials.filter((line) => line.item)
    : record.consumption.length
      ? record.consumption
      : [EMPTY_ROW]

// The problems of a row by cell; blank free rows are ignored. A missing value is only a
// problem once the row was left, so `missing` holds those apart.
export const isBlankRow = (row) => !Object.values(row).some((value) => value.trim())
export function rowErrors(row, fixed) {
  if (fixed)
    return {
      wrong: {
        actualKg: decimalError(row.actualKg),
        comments: textLimitError(row.comments, 500, 'Comments'),
      },
      missing: {},
    }
  if (isBlankRow(row)) return { wrong: {}, missing: {} }
  return {
    wrong: {
      code: textLimitError(row.code, 199, 'Material code'),
      description: textLimitError(row.description, 200, 'Description'),
      quantity: decimalError(row.quantity),
      remarks: remarksError(row.remarks),
    },
    missing: {
      code: row.code.trim() ? '' : 'Enter the material code.',
      quantity: row.quantity.trim() ? '' : 'Enter the quantity used.',
    },
  }
}
export const hasProblem = (row, fixed) => {
  const { wrong, missing } = rowErrors(row, fixed)
  return [...Object.values(wrong), ...Object.values(missing)].some(Boolean)
}
