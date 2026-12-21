const BUSINESS_UNIT_ALIASES = Object.freeze({
  IPP: 'AAP',
  'IPP BU': 'AAP',
  AAP: 'AAP',
  'AAP BU': 'AAP',
  FPP: 'PKG',
  'FPP BU': 'PKG',
  PKG: 'PKG',
  'PKG BU': 'PKG',
  APP: 'APP',
  'APP BU': 'APP',
});

export function canonicalBusinessUnitValue(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  return Object.hasOwn(BUSINESS_UNIT_ALIASES, normalized)
    ? BUSINESS_UNIT_ALIASES[normalized]
    : null;
}

export function businessUnitDisplayName(value) {
  const code = canonicalBusinessUnitValue(value);
  return code === null ? value : `${code} BU`;
}

export function businessUnitValuesMatch(left, right) {
  if (left === right) return true;
  const canonicalLeft = canonicalBusinessUnitValue(left);
  return canonicalLeft !== null && canonicalLeft === canonicalBusinessUnitValue(right);
}
