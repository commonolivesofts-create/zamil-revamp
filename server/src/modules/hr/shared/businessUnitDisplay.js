const BUSINESS_UNIT_DISPLAY = Object.freeze({
  IPP: 'AAP BU',
  'IPP BU': 'AAP BU',
  AAP: 'AAP BU',
  'AAP BU': 'AAP BU',
  FPP: 'PKG BU',
  'FPP BU': 'PKG BU',
  PKG: 'PKG BU',
  'PKG BU': 'PKG BU',
  APP: 'APP BU',
  'APP BU': 'APP BU',
});

/** Renames recognized BU labels in response views without changing stored values or IDs. */
export function businessUnitDisplay(value) {
  if (typeof value !== 'string') return value;
  return BUSINESS_UNIT_DISPLAY[value.trim().toUpperCase()] ?? value;
}
