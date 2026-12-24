/** Initials of a person's name for the HR avatar chip (at most two letters). */
export const initialsOf = (name = '') =>
  String(name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('') || '?'
