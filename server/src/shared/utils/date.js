export const LEGACY_MONTHS = Object.freeze([
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]);

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Formats the current UTC date as `YYYY-MM-DD`. */
export function utcTodayIso(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

/** Formats the current business date in `Asia/Riyadh` as `YYYY-MM-DD`. */
export function riyadhTodayIso(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Checks that `value` is a real calendar date in `YYYY-MM-DD` format. */
export function isValidIsoDate(value) {
  if (typeof value !== 'string' || !ISO_DATE_PATTERN.test(value)) {
    return false;
  }

  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));

  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/** Converts a `Date` or date-string column value to `YYYY-MM-DD`, preserving nullish inputs as `null`. */
export function toIsoDateOnly(value) {
  return value instanceof Date ? value.toISOString().slice(0, 10) : (value ?? null);
}

/** Formats an ISO `YYYY-MM-DD` (or ISO timestamp) into legacy `DD-Mon-YYYY` or `DD-Mon-YY` form. */
export function toLegacyDate(isoDate, { twoDigitYear = false } = {}) {
  const [year, month, day] = String(isoDate).slice(0, 10).split('-');
  const formattedYear = twoDigitYear ? year.slice(2) : year;
  return `${day}-${LEGACY_MONTHS[Number(month) - 1]}-${formattedYear}`;
}
