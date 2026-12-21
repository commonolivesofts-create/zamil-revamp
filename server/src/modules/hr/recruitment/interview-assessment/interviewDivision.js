const INTERVIEW_DIVISION_CODES = Object.freeze({
  AAP: 'AAP',
  'NON-FOOD': 'AAP',
  IPP: 'AAP',
  PKG: 'PKG',
  FOOD: 'PKG',
  FPP: 'PKG',
});

/** Returns the current interview division code for historical names and BU codes. */
export function canonicalInterviewDivision(value) {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return INTERVIEW_DIVISION_CODES[trimmed.toUpperCase()] ?? trimmed;
}
