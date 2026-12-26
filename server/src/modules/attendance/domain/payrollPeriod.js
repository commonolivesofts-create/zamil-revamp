// The Zamil payroll period: the 21st of one month to the 20th of the next (standalone
// packages/shared payrollPeriod.ts). Calendar dates, no time zone shift.
export const PAYROLL_PERIOD_START_DAY = 21;

const pad = (n) => String(n).padStart(2, '0');

/** Calendar date as YYYY-MM-DD; month/day overflow rolls over like Date.UTC. */
export function isoDate(year, monthIndex, day) {
  const d = new Date(Date.UTC(year, monthIndex, day));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** The period containing `date` (after the 20th it is this month's 21st to next month's 20th). */
export function payrollPeriodContaining(date) {
  const year = date.getFullYear();
  const month = date.getMonth();
  const startMonth = date.getDate() >= PAYROLL_PERIOD_START_DAY ? month : month - 1;
  return {
    from: isoDate(year, startMonth, PAYROLL_PERIOD_START_DAY),
    to: isoDate(year, startMonth + 1, PAYROLL_PERIOD_START_DAY - 1),
  };
}

/** The previous 21st to the 20th of this month, whatever the day (CI3 pre-filled dates). */
export function payrollPeriodEndingThisMonth(date) {
  const year = date.getFullYear();
  const month = date.getMonth();
  return {
    from: isoDate(year, month - 1, PAYROLL_PERIOD_START_DAY),
    to: isoDate(year, month, PAYROLL_PERIOD_START_DAY - 1),
  };
}
