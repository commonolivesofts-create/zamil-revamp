// CI3 value formats shared by the attendance reports (ported from the standalone lib/csv.ts and
// packages/shared format.ts / payrollPeriod.ts). Kept byte-compatible with CI3's exports.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');

/** Local calendar date of `date` as YYYY-MM-DD. */
export const toIsoDate = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** '2026-01-05' -> '05 Jan 2026' (PHP 'd M Y'); null/invalid -> null. */
export function dMY(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${m[3]} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : null;
}

/** '2026-01-05 14:30:00' -> '05 Jan 2026, 02:30 PM' (PHP 'd M Y, h:i A'). */
export function dMYTime(timestamp) {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/.exec(timestamp ?? '');
  if (!m) return null;
  const hours = Number(m[2]);
  return `${dMY(m[1])}, ${pad(hours % 12 || 12)}:${m[3]} ${hours >= 12 ? 'PM' : 'AM'}`;
}

/** Server time as PHP date('d M Y, h:i A'), e.g. '21 Nov 2026, 02:30 PM' (CI3 "generated at"). */
export function nowDMYTime(now = new Date()) {
  return dMYTime(`${toIsoDate(now)} ${pad(now.getHours())}:${pad(now.getMinutes())}`);
}

/** '2020-01-15' -> '15-JAN-20' (Oracle's default DATE format, which CI3 exported raw). */
export function oracleDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${m[3]}-${MONTHS[Number(m[2]) - 1].toUpperCase()}-${m[1].slice(2)}` : null;
}

/** CI3 display columns show '-' for empty values. */
export const dash = (value) =>
  value === null || value === undefined || value === '' ? '-' : value;

/** PHP round(): half away from zero, without binary floating point surprises. */
export function phpRound(value, decimals = 0) {
  const sign = value < 0 ? -1 : 1;
  const abs = Math.abs(value);
  const scaled = String(abs).includes('e') ? abs * 10 ** decimals : Number(`${abs}e${decimals}`);
  return (sign * Math.round(scaled)) / 10 ** decimals;
}

/** e.g. employee_data_20261120_143005.csv (server local time, as CI3's date('Ymd_His')). */
export function csvFileName(prefix, now = new Date()) {
  const stamp = `${toIsoDate(now).replace(/-/g, '')}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `${prefix}_${stamp}.csv`;
}
