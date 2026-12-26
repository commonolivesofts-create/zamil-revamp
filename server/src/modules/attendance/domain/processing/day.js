// One employee-day: which shift applies, whether it is a weekend, leave or occasion, the ABSENCE
// text and the sheet row. Port of the loop body of CI3 process_attendance_range plus the per-day
// lookups (resolved here from rows loaded once per employee instead of 5 queries per day).
// Pure: the repository layer loads EmployeeData once per employee and passes it in.
import { calculateMetrics, nullableText, phpEmpty } from './metrics.js';

/**
 * An active timetable row of the employee joined with its shift (CI3 get_employee_shift_for_date).
 * @typedef {object} TimetableShift
 * @property {number} timetableId
 * @property {string | null} startDay TRUNC(START_DATE) as YYYY-MM-DD, null when open.
 * @property {string | null} endDay TRUNC(END_DATE) as YYYY-MM-DD, null when open.
 * @property {string | null} startStamp START_DATE with time, for ORDER BY START_DATE DESC NULLS LAST.
 * @property {number | null} shiftId
 * @property {string | null} shiftName
 * @property {string | null} weekdayOvertimeCap
 * @property {string | null} weekendOvertimeCap
 * @property {string | null} overtimeAllowed
 * @property {string | null} excludeTimesheet
 */

/**
 * Active weekly detail row of a shift (XX_DIGI_SHIFT_PR_DTL). DAY_NO 1 = Sunday.
 * @typedef {object} ShiftDay
 * @property {number} shiftId
 * @property {number} dayNo
 * @property {string | null} punchIn
 * @property {string | null} punchOut
 * @property {string | null} grossTime
 */

/**
 * @typedef {object} CardRow
 * @property {string} day
 * @property {string | null} empName
 * @property {string | null} punchIn
 * @property {string | null} punchOut
 */

/**
 * @typedef {object} LeaveRow
 * @property {string | null} leaveType
 * @property {string | null} startDay Parsed LEAVE_START_DATE (YYYY-MM-DD), null when unparsable.
 * @property {string | null} endDay Parsed LEAVE_END_DATE (YYYY-MM-DD), null when unparsable.
 */

/**
 * @typedef {object} OccasionRow
 * @property {number} occasionId
 * @property {string | null} occasionName
 * @property {string} fromDay
 * @property {string} toDay
 * @property {string} fromStamp FROM_DATE with time, for ORDER BY FROM_DATE DESC.
 * @property {string} shiftList SHIFT_ID list without spaces, wrapped in commas: ',12,75,'.
 */

/**
 * Everything known about one employee for the whole range (supplied by the repository layer).
 * @typedef {object} EmployeeData
 * @property {TimetableShift[]} timetables
 * @property {ShiftDay[]} shiftDays
 * @property {CardRow[]} cards
 * @property {LeaveRow[]} leaves
 * @property {OccasionRow[]} occasions
 */

/**
 * @typedef {object} SheetRow
 * @property {string} EMP_NO
 * @property {string | null} EMP_NAME
 * @property {string | null} SHIFT
 * @property {string} ATT_DATE
 * @property {string | null} CHECK_IN
 * @property {string | null} PUNCH_IN
 * @property {string | null} CHECK_OUT
 * @property {string | null} PUNCH_OUT
 * @property {string | null} TOTAL_MINUTES
 * @property {string | null} EARLY
 * @property {string | null} LATE
 * @property {string | null} OVERTIME
 * @property {string | null} ABSENCE
 */

/**
 * @typedef {'presentRows' | 'weeklyHolidayRows' | 'leaveRows'
 *   | 'absenceWithoutPermissionRows' | 'blankPunchRows'} Counter
 */

/**
 * @typedef {TimetableShift & {
 *   checkIn: string | null, checkOut: string | null, grossTime: string | null, isOffDay: boolean
 * }} DayShift
 */

/**
 * @typedef {object} DayResult
 * @property {SheetRow} row
 * @property {Counter[]} counters
 */

export const ABSENCE_WITHOUT_PERMISSION = 'Absence without permission';
export const WEEKEND = 'Weekend';

/**
 * DESC NULLS LAST.
 * @param {string | null} a
 * @param {string | null} b
 * @returns {number}
 */
const desc = (a, b) => {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? 1 : -1;
};

/**
 * Day of week of a YYYY-MM-DD calendar date: 0 = Sunday.
 * @param {string} day
 * @returns {number}
 */
export const weekday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();

/**
 * Every calendar day from `from` to `to`, inclusive.
 * @param {string} from
 * @param {string} to
 * @returns {string[]}
 */
export function daysBetween(from, to) {
  const days = [];
  const cursor = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (cursor <= end) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

/**
 * The shift that applies on `day` (latest start first, then highest timetable id).
 * @param {EmployeeData} data
 * @param {string} day
 * @returns {DayShift | null}
 */
export function shiftForDay(data, day) {
  const timetable = data.timetables
    .filter(
      (t) => (t.startDay === null || t.startDay <= day) && (t.endDay === null || t.endDay >= day),
    )
    .sort((a, b) => desc(a.startStamp, b.startStamp) || b.timetableId - a.timetableId)[0];
  if (!timetable) return null;
  const dayNo = weekday(day) + 1;
  const detail =
    timetable.shiftId === null
      ? undefined
      : data.shiftDays.find((d) => d.shiftId === timetable.shiftId && d.dayNo === dayNo);
  const checkIn = detail?.punchIn ?? null;
  const checkOut = detail?.punchOut ?? null;
  return {
    ...timetable,
    checkIn,
    checkOut,
    grossTime: detail?.grossTime ?? null,
    // CASE WHEN TRIM(PUNCH_IN) IS NULL AND TRIM(PUNCH_OUT) IS NULL THEN 'Y'
    isOffDay: nullableText(checkIn) === null && nullableText(checkOut) === null,
  };
}

/**
 * CI3 get_weekend_days_for_shift + is_weekend_date: 1 off day = Friday, 2+ = Friday and Saturday.
 * @param {EmployeeData} data
 * @param {number} shiftId
 * @param {string} day
 * @returns {boolean}
 */
export function isWeekendDay(data, shiftId, day) {
  if (shiftId <= 0) return false;
  const offDays = data.shiftDays.filter(
    (d) =>
      d.shiftId === shiftId &&
      nullableText(d.punchIn) === null &&
      nullableText(d.punchOut) === null,
  ).length;
  const dow = weekday(day);
  if (offDays === 1) return dow === 5;
  if (offDays >= 2) return dow === 5 || dow === 6;
  return false;
}

/**
 * @param {EmployeeData} data
 * @param {string} day
 * @returns {LeaveRow | undefined}
 */
function leaveForDay(data, day) {
  return data.leaves
    .filter((l) => l.startDay !== null && l.endDay !== null && l.startDay <= day && day <= l.endDay)
    .sort((a, b) => desc(a.startDay, b.startDay))[0];
}

/**
 * @param {EmployeeData} data
 * @param {string} day
 * @param {number} shiftId
 * @returns {OccasionRow | undefined}
 */
function occasionForDay(data, day, shiftId) {
  if (shiftId <= 0) return undefined;
  return data.occasions
    .filter((o) => o.fromDay <= day && day <= o.toDay && o.shiftList.includes(`,${shiftId},`))
    .sort((a, b) => desc(a.fromStamp, b.fromStamp) || b.occasionId - a.occasionId)[0];
}

/**
 * CI3 loop body for one date. `employeeName` is the master name (CI3 falls back to the card name,
 * then to the employee profile, which the caller supplies as `profileName`).
 * @param {string} empNo
 * @param {string} employeeName
 * @param {string} profileName
 * @param {EmployeeData} data
 * @param {string} day YYYY-MM-DD
 * @returns {DayResult}
 */
export function processDay(empNo, employeeName, profileName, data, day) {
  const shift = shiftForDay(data, day);
  const shiftId = shift?.shiftId ?? 0;
  const card = data.cards.find((c) => c.day === day);
  const leave = leaveForDay(data, day);
  const occasion = occasionForDay(data, day, shiftId);

  let isWeekend = isWeekendDay(data, shiftId, day);
  if (!isWeekend && shift?.isOffDay) isWeekend = true;
  const isOccasion = !phpEmpty(occasion?.occasionName);

  let name = employeeName;
  if (name === '' && !phpEmpty(card?.empName)) name = (card?.empName ?? '').trim();
  if (name === '') name = profileName;

  const shiftName = shift && !phpEmpty(shift.shiftName) ? (shift.shiftName ?? '').trim() : null;
  const checkIn = nullableText(shift?.checkIn);
  const checkOut = nullableText(shift?.checkOut);
  const grossTime = nullableText(shift?.grossTime);
  const excludeTimesheet = shift ? (shift.excludeTimesheet ?? '').trim().toUpperCase() : 'N';
  const overtimeAllowed = shift ? (shift.overtimeAllowed ?? '').trim().toUpperCase() : 'N';
  const punchIn = nullableText(card?.punchIn);
  const punchOut = nullableText(card?.punchOut);

  /** @type {Counter[]} */
  const counters = [];
  /** @type {string | null} */
  let absence = null;
  if (leave && !phpEmpty(leave.leaveType)) {
    absence = (leave.leaveType ?? '').trim();
    counters.push('leaveRows');
  } else if (isOccasion) {
    absence = (occasion?.occasionName ?? '').trim();
    if (punchIn !== null && punchOut !== null) counters.push('presentRows');
  } else if (isWeekend) {
    absence = WEEKEND;
    counters.push(punchIn !== null && punchOut !== null ? 'presentRows' : 'weeklyHolidayRows');
  } else if (!card) {
    absence = ABSENCE_WITHOUT_PERMISSION;
    counters.push('absenceWithoutPermissionRows');
  } else if (punchIn === null && punchOut === null) {
    counters.push('blankPunchRows');
    if (excludeTimesheet === 'Y') {
      counters.push('presentRows');
    } else {
      absence = ABSENCE_WITHOUT_PERMISSION;
      counters.push('absenceWithoutPermissionRows');
    }
  } else {
    counters.push('presentRows');
  }

  const metrics = calculateMetrics({
    checkIn,
    grossTime,
    punchIn,
    checkOut,
    punchOut,
    isWeekend,
    weekdayOvertimeCap: nullableText(shift?.weekdayOvertimeCap),
    weekendOvertimeCap: nullableText(shift?.weekendOvertimeCap),
    isOccasion,
    overtimeAllowed,
    shiftId,
    shiftName,
  });
  /** @param {string} value */
  const orNull = (value) => (value === '' ? null : value);

  return {
    row: {
      EMP_NO: empNo,
      EMP_NAME: name !== '' ? name : null,
      SHIFT: shiftName,
      ATT_DATE: day,
      CHECK_IN: checkIn,
      PUNCH_IN: punchIn,
      CHECK_OUT: checkOut,
      PUNCH_OUT: punchOut,
      TOTAL_MINUTES: orNull(metrics.TOTAL_MINUTES),
      EARLY: orNull(metrics.EARLY),
      LATE: orNull(metrics.LATE),
      OVERTIME: orNull(metrics.OVERTIME),
      ABSENCE: absence === '' ? null : absence,
    },
    counters,
  };
}
