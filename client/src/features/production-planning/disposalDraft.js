// Business-unit names shown to users (formerly IPP BU and FPP BU).
export const DIVISION_LABEL = Object.freeze({ AAP: 'AAP BU', PKG: 'PKG BU' })

export function quantityProblem(quantity, available) {
  const value = Number(quantity)
  if (!Number.isFinite(value) || value <= 0) return 'Enter a quantity greater than zero.'
  if (available == null || !Number.isFinite(Number(available)))
    return 'Select a subinventory with available stock.'
  if (value > Number(available)) return 'Quantity exceeds available stock.'
  return ''
}

export function draftIssues(lines) {
  const seen = new Set()
  return lines.map((line) => {
    if (!line.code) return 'Select a material code.'
    if (!line.subinventory) return 'Choose a subinventory.'
    const key = JSON.stringify([line.code, line.subinventory])
    if (seen.has(key)) return 'Combine quantities for this item and subinventory on one line.'
    seen.add(key)
    return quantityProblem(line.quantity, line.available)
  })
}
