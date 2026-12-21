/** Canonical current display code; historical BU values remain stored as issued. */
export function normalizeBusinessUnitCode(value: string | null): string | null {
  if (value === null) return null;
  const code = value.trim().toUpperCase();
  if (code === 'IPP') return 'AAP';
  if (code === 'FPP') return 'PKG';
  return code;
}
