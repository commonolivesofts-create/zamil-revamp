// Shifts (XX_DIGI_SHIFT_PR) and their weekly detail, "Sub Shifts" (XX_DIGI_SHIFT_PR_DTL).
// CI3: Shift_model, Shift_detail_model (ported from the standalone modules/shifts/repository.ts).
// Every write runs in one transaction; deleting a shift deletes its weekly rows with it.
import { randomUUID } from 'node:crypto';

import { AppError } from '../../../shared/errors/AppError.js';
import { WEEKDAYS } from '../setup.validation.js';
import { num, str } from './attendance.db.js';
import { oracleReportRepository } from './report.repository.js';
import { containsCi, equals, onDay } from './sql.js';

const shiftColumns = (alias = 's') => `${alias}.ID, ${alias}.UUID, ${alias}.SHIFT_NAME,
  TO_CHAR(${alias}.START_DATE, 'YYYY-MM-DD') AS START_DATE,
  TO_CHAR(${alias}.END_DATE, 'YYYY-MM-DD') AS END_DATE,
  ${alias}.STATUS, ${alias}.CHECK_IN, ${alias}.CHECK_OUT, ${alias}.WEEKDAY_OVRTM_CAP,
  ${alias}.WEEKEND_OVRTM_CAP,
  TO_CHAR(${alias}.CREATED_AT, 'YYYY-MM-DD HH24:MI:SS') AS CREATED_AT,
  TO_CHAR(${alias}.UPDATED_AT, 'YYYY-MM-DD HH24:MI:SS') AS UPDATED_AT`;

/** Shifts list: CI3 filters (name contains, status, exact days and times), ID DESC. */
export const shiftListSpec = (tables) => ({
  from: `${tables.shift} s`,
  select: shiftColumns('s'),
  filters: {
    shiftName: containsCi('s.SHIFT_NAME'),
    status: equals('UPPER(s.STATUS)', { upper: true }),
    startDate: onDay('s.START_DATE'),
    endDate: onDay('s.END_DATE'),
    checkIn: equals('s.CHECK_IN'),
    checkOut: equals('s.CHECK_OUT'),
  },
  search: [
    's.SHIFT_NAME',
    's.STATUS',
    "TO_CHAR(s.START_DATE, 'YYYY-MM-DD')",
    "TO_CHAR(s.END_DATE, 'YYYY-MM-DD')",
    's.CHECK_IN',
    's.CHECK_OUT',
  ],
  orderBy: 's.ID DESC',
});

export const mapShiftRow = (row) => ({
  id: num(row.ID) ?? 0,
  uuid: str(row.UUID) ?? '',
  shiftName: str(row.SHIFT_NAME),
  startDate: str(row.START_DATE),
  endDate: str(row.END_DATE),
  status: str(row.STATUS),
  checkIn: str(row.CHECK_IN),
  checkOut: str(row.CHECK_OUT),
  weekdayOvertimeCap: str(row.WEEKDAY_OVRTM_CAP),
  weekendOvertimeCap: str(row.WEEKEND_OVRTM_CAP),
  createdAt: str(row.CREATED_AT),
  updatedAt: str(row.UPDATED_AT),
});

/* Weekly pivot: one row per shift, 7 x (punch in, punch out, gross). Fixed SQL, no input. */
const DAY_KEYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const PIVOT = DAY_KEYS.flatMap((key, index) => [
  `MAX(CASE WHEN d.DAY_NO = ${index + 1} THEN d.PUNCH_IN END) AS ${key}_PUNCH_IN`,
  `MAX(CASE WHEN d.DAY_NO = ${index + 1} THEN d.PUNCH_OUT END) AS ${key}_PUNCH_OUT`,
  `MAX(CASE WHEN d.DAY_NO = ${index + 1} THEN d.GROSS_TIME END) AS ${key}_GROSS_TIME`,
]).join(', ');

/** Sub Shifts list: every shift, even without detail rows (CI3), ID DESC. */
export const shiftDetailListSpec = (tables) => ({
  from: `${tables.shift} s LEFT JOIN ${tables.shiftDetail} d ON d.SHIFT_PR_ID = s.ID`,
  select: `s.ID, s.UUID, s.SHIFT_NAME, s.STATUS, ${PIVOT}`,
  filters: {
    shiftName: containsCi('s.SHIFT_NAME'),
    status: equals('UPPER(s.STATUS)', { upper: true }),
  },
  search: ['s.SHIFT_NAME', 's.STATUS'],
  groupBy: 's.ID, s.UUID, s.SHIFT_NAME, s.STATUS',
  orderBy: 's.ID DESC',
});

export const mapShiftDetailRow = (row) => ({
  id: num(row.ID) ?? 0,
  uuid: str(row.UUID) ?? '',
  shiftName: str(row.SHIFT_NAME),
  status: str(row.STATUS),
  days: DAY_KEYS.map((key) => ({
    punchIn: str(row[`${key}_PUNCH_IN`]),
    punchOut: str(row[`${key}_PUNCH_OUT`]),
    grossTime: str(row[`${key}_GROSS_TIME`]),
  })),
});

const notFound = (message = 'Shift not found.') => new AppError(404, 'NOT_FOUND', message);
const WEEK_NOT_FOUND = 'Selected shift was not found.';

/** Comparable form of a column value (Oracle stores '' as NULL). */
const same = (a, b) => (a || null) === (b || null);

/** @param {ReturnType<import('./attendance.db.js').createAttendanceDb>} db */
export function shiftRepository(db) {
  const { shift: SHIFT, shiftDetail: DETAIL, timetable: TIMETABLE } = db.tables;

  const findByUuid = async (uuid) => {
    const rows = await db.query(
      'low',
      `SELECT ${shiftColumns('s')} FROM ${SHIFT} s WHERE s.UUID = :uuid`,
      { uuid },
    );
    return rows[0] ? mapShiftRow(rows[0]) : null;
  };

  return Object.freeze({
    findByUuid,

    async nameExists(name, exceptUuid) {
      const rows = await db.query(
        'low',
        `SELECT COUNT(1) AS TOTAL FROM ${SHIFT}
          WHERE UPPER(TRIM(SHIFT_NAME)) = UPPER(TRIM(:name))${exceptUuid ? ' AND UUID <> :exceptUuid' : ''}`,
        exceptUuid ? { name, exceptUuid } : { name },
      );
      return Number(rows[0]?.TOTAL ?? 0) > 0;
    },

    async insert(input) {
      const uuid = randomUUID();
      await db.tx(() =>
        db.execute(
          `INSERT INTO ${SHIFT} (UUID, SHIFT_NAME, START_DATE, END_DATE, STATUS, CHECK_IN, CHECK_OUT,
             WEEKDAY_OVRTM_CAP, WEEKEND_OVRTM_CAP, CREATED_AT, UPDATED_AT)
           VALUES (:uuid, :name, TO_DATE(:startDate, 'YYYY-MM-DD'), TO_DATE(:endDate, 'YYYY-MM-DD'),
             :status, :checkIn, :checkOut, :weekdayCap, :weekendCap, SYSTIMESTAMP, SYSTIMESTAMP)`,
          {
            uuid,
            name: input.shiftName,
            startDate: input.startDate,
            endDate: input.endDate,
            status: input.status,
            checkIn: input.checkIn,
            checkOut: input.checkOut,
            weekdayCap: input.weekdayOvertimeCap,
            weekendCap: input.weekendOvertimeCap,
          },
        ),
      );
      const shift = await findByUuid(uuid);
      if (!shift) throw new AppError(500, 'INTERNAL', 'Failed to add shift.');
      return shift;
    },

    /** Writes only the columns that changed; `changed: false` when nothing did (CI3). */
    async update(uuid, input) {
      const current = await findByUuid(uuid);
      if (!current) throw notFound();
      const columns = [
        ['SHIFT_NAME', 'name', input.shiftName, current.shiftName],
        ['START_DATE', 'startDate', input.startDate, current.startDate],
        ['END_DATE', 'endDate', input.endDate, current.endDate],
        ['STATUS', 'status', input.status, current.status],
        ['CHECK_IN', 'checkIn', input.checkIn, current.checkIn],
        ['CHECK_OUT', 'checkOut', input.checkOut, current.checkOut],
        ['WEEKDAY_OVRTM_CAP', 'weekdayCap', input.weekdayOvertimeCap, current.weekdayOvertimeCap],
        ['WEEKEND_OVRTM_CAP', 'weekendCap', input.weekendOvertimeCap, current.weekendOvertimeCap],
      ];
      const changed = columns.filter(([, , next, before]) => !same(before, next));
      if (changed.length === 0) return { shift: current, changed: false };
      const assignments = changed.map(([column, bind]) =>
        column.endsWith('_DATE')
          ? `${column} = TO_DATE(:${bind}, 'YYYY-MM-DD')`
          : `${column} = :${bind}`,
      );
      const result = await db.tx(() =>
        db.execute(
          `UPDATE ${SHIFT} SET ${assignments.join(', ')}, UPDATED_AT = SYSTIMESTAMP WHERE UUID = :uuid`,
          { uuid, ...Object.fromEntries(changed.map(([, bind, value]) => [bind, value ?? null])) },
        ),
      );
      if (!result?.rowsAffected) throw notFound();
      return { shift: (await findByUuid(uuid)) ?? current, changed: true };
    },

    /** Deletes the shift and its weekly rows together; refused while active timetables use it. */
    async remove(uuid) {
      await db.tx(async () => {
        const [row] = await db.query(
          'low',
          `SELECT ID FROM ${SHIFT} WHERE UUID = :uuid FOR UPDATE`,
          { uuid },
        );
        if (!row) throw notFound();
        const id = num(row.ID);
        const [usage] = await db.query(
          'low',
          `SELECT COUNT(1) AS TOTAL FROM ${TIMETABLE}
            WHERE SHIFT_ID = :id AND UPPER(NVL(STATUS, 'ACTIVE')) = 'ACTIVE'`,
          { id },
        );
        const timetables = Number(usage?.TOTAL ?? 0);
        if (timetables > 0) {
          throw new AppError(
            409,
            'INVALID_STATE',
            `This shift is assigned in ${timetables} active timetable${timetables === 1 ? '' : 's'}. Set the shift to INACTIVE instead, or end those assignments first.`,
          );
        }
        await db.execute(`DELETE FROM ${DETAIL} WHERE SHIFT_PR_ID = :id`, { id });
        await db.execute(`DELETE FROM ${SHIFT} WHERE ID = :id`, { id });
      });
    },

    /** Every named shift for dropdowns (inactive included, as in CI3). */
    async choices() {
      const rows = await db.query(
        'low',
        `SELECT ID, UUID, SHIFT_NAME, STATUS FROM ${SHIFT}
          WHERE SHIFT_NAME IS NOT NULL ORDER BY SHIFT_NAME ASC`,
      );
      return rows.map((row) => ({
        id: num(row.ID) ?? 0,
        uuid: str(row.UUID) ?? '',
        name: str(row.SHIFT_NAME) ?? '',
        status: str(row.STATUS),
      }));
    },

    /** The weekly editor's data: the shift and 7 days (Sunday first). */
    async week(uuid) {
      const shift = await findByUuid(uuid);
      if (!shift) throw notFound(WEEK_NOT_FOUND);
      const rows = await db.query(
        'low',
        `SELECT DAY_NO, PUNCH_IN, PUNCH_OUT, GROSS_TIME FROM ${DETAIL}
          WHERE SHIFT_PR_ID = :id ORDER BY DAY_NO`,
        { id: shift.id },
      );
      const byDay = new Map(rows.map((row) => [num(row.DAY_NO), row]));
      return {
        shift,
        hasExistingDetails: rows.length > 0,
        days: WEEKDAYS.map((weekdayName, index) => {
          const row = byDay.get(index + 1);
          return {
            dayNo: index + 1,
            weekdayName,
            punchIn: str(row?.PUNCH_IN),
            punchOut: str(row?.PUNCH_OUT),
            grossTime: str(row?.GROSS_TIME),
          };
        }),
      };
    },

    /** Upsert per day in one transaction; the header status is copied to the rows (CI3). */
    async saveWeek(uuid, input) {
      return db.tx(async () => {
        const [row] = await db.query(
          'low',
          `SELECT ID, STATUS FROM ${SHIFT} WHERE UUID = :uuid FOR UPDATE`,
          { uuid },
        );
        if (!row) throw notFound(WEEK_NOT_FOUND);
        const id = num(row.ID);
        const existing = await db.query(
          'low',
          `SELECT DAY_NO FROM ${DETAIL} WHERE SHIFT_PR_ID = :id`,
          { id },
        );
        const existingDays = new Set(existing.map((r) => num(r.DAY_NO)));
        const status = str(row.STATUS)?.trim() || 'ACTIVE';
        for (const [index, day] of input.days.entries()) {
          const binds = {
            id,
            dayNo: index + 1,
            weekdayName: WEEKDAYS[index],
            punchIn: day.punchIn || null,
            punchOut: day.punchOut || null,
            grossTime: day.grossTime || null,
            status,
          };
          if (existingDays.has(index + 1)) {
            await db.execute(
              `UPDATE ${DETAIL} SET WEEKDAY_NAME = :weekdayName, PUNCH_IN = :punchIn,
                 PUNCH_OUT = :punchOut, GROSS_TIME = :grossTime, STATUS = :status,
                 UPDATED_AT = SYSTIMESTAMP
               WHERE SHIFT_PR_ID = :id AND DAY_NO = :dayNo`,
              binds,
            );
          } else {
            await db.execute(
              `INSERT INTO ${DETAIL} (SHIFT_PR_ID, UUID, DAY_NO, WEEKDAY_NAME, PUNCH_IN, PUNCH_OUT,
                 GROSS_TIME, STATUS, CREATED_AT, UPDATED_AT)
               VALUES (:id, :uuid, :dayNo, :weekdayName, :punchIn, :punchOut, :grossTime, :status,
                 SYSTIMESTAMP, SYSTIMESTAMP)`,
              { ...binds, uuid: randomUUID() },
            );
          }
        }
        return { existed: existingDays.size > 0 };
      });
    },
  });
}

export const shiftListRepository = (db) =>
  oracleReportRepository(db, shiftListSpec(db.tables), mapShiftRow);
export const shiftDetailListRepository = (db) =>
  oracleReportRepository(db, shiftDetailListSpec(db.tables), mapShiftDetailRow);
