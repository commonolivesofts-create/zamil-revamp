// Employee shift assignments, XX_DIGI_TIMETABLE_PR (CI3: Timetable_model; ported from the
// standalone modules/timetables/repository.ts). Saving is versioned (CI3 saveTimetableVersion): in
// one transaction the edited row and any other ACTIVE row for the same employee and shift are set
// INACTIVE, then a new row is inserted. As in CI3 the new row is always ACTIVE.
import { randomUUID } from 'node:crypto';

import { AppError } from '../../../shared/errors/AppError.js';
import { num, str } from './attendance.db.js';
import { oracleReportRepository } from './report.repository.js';
import { containsCi, equals, onDay } from './sql.js';

const COLUMNS = `t.ID, t.UUID, TO_CHAR(t.EMP_NO) AS EMP_NO, t.EMP_NAME, t.SHIFT_ID, s.SHIFT_NAME,
  TO_CHAR(t.START_DATE, 'YYYY-MM-DD') AS START_DATE, TO_CHAR(t.END_DATE, 'YYYY-MM-DD') AS END_DATE,
  t.OVERTIME_ALLOWED, t.EXCLUDE_TIMESHEET, t.STATUS,
  TO_CHAR(t.CREATED_AT, 'YYYY-MM-DD HH24:MI:SS') AS CREATED_AT,
  TO_CHAR(t.UPDATED_AT, 'YYYY-MM-DD HH24:MI:SS') AS UPDATED_AT`;
const fromClause = (tables) =>
  `${tables.timetable} t LEFT JOIN ${tables.shift} s ON s.ID = t.SHIFT_ID`;

/** Every version (ACTIVE and INACTIVE), ID DESC, CI3 filters. */
export const timetableListSpec = (tables) => ({
  from: fromClause(tables),
  select: COLUMNS,
  filters: {
    empNo: containsCi('TO_CHAR(t.EMP_NO)'),
    empName: containsCi('t.EMP_NAME'),
    shiftId: equals('TO_CHAR(t.SHIFT_ID)'),
    status: equals("UPPER(NVL(t.STATUS, ''))", { upper: true }),
    startDate: onDay('t.START_DATE'),
    endDate: onDay('t.END_DATE'),
  },
  search: ['t.EMP_NAME', 'TO_CHAR(t.EMP_NO)', 's.SHIFT_NAME', 't.STATUS'],
  orderBy: 't.ID DESC',
});

export const mapTimetableRow = (row) => ({
  id: num(row.ID) ?? 0,
  uuid: str(row.UUID) ?? '',
  empNo: str(row.EMP_NO),
  empName: str(row.EMP_NAME),
  shiftId: num(row.SHIFT_ID),
  shiftName: str(row.SHIFT_NAME),
  startDate: str(row.START_DATE),
  endDate: str(row.END_DATE),
  overtimeAllowed: str(row.OVERTIME_ALLOWED),
  excludeTimesheet: str(row.EXCLUDE_TIMESHEET),
  status: str(row.STATUS),
  createdAt: str(row.CREATED_AT),
  updatedAt: str(row.UPDATED_AT),
});

const notFound = () => new AppError(404, 'NOT_FOUND', 'Timetable not found.');

/** @param {ReturnType<import('./attendance.db.js').createAttendanceDb>} db */
export function timetableRepository(db) {
  const { tables } = db;
  const TIMETABLE = tables.timetable;

  const findByUuid = async (uuid) => {
    const rows = await db.query(
      'low',
      `SELECT ${COLUMNS} FROM ${fromClause(tables)} WHERE t.UUID = :uuid`,
      { uuid },
    );
    return rows[0] ? mapTimetableRow(rows[0]) : null;
  };

  return Object.freeze({
    findByUuid,

    async shiftExists(shiftId) {
      const rows = await db.query(
        'low',
        `SELECT COUNT(1) AS TOTAL FROM ${tables.shift} WHERE ID = :id`,
        { id: Number(shiftId) },
      );
      return Number(rows[0]?.TOTAL ?? 0) > 0;
    },

    /** Inserts a new version; with `sourceUuid`, the edited row is inactivated first. */
    async saveVersion(input, sourceUuid) {
      const uuid = randomUUID();
      const empNo = Number(input.empNo);
      const shiftId = Number(input.shiftId);
      await db.tx(async () => {
        if (sourceUuid) {
          const result = await db.execute(
            `UPDATE ${TIMETABLE} SET STATUS = 'INACTIVE', UPDATED_AT = SYSTIMESTAMP WHERE UUID = :uuid`,
            { uuid: sourceUuid },
          );
          if (!result?.rowsAffected) throw notFound();
        }
        await db.execute(
          `UPDATE ${TIMETABLE} SET STATUS = 'INACTIVE', UPDATED_AT = SYSTIMESTAMP
            WHERE EMP_NO = :empNo AND SHIFT_ID = :shiftId AND UPPER(NVL(STATUS, '')) = 'ACTIVE'`,
          { empNo, shiftId },
        );
        await db.execute(
          `INSERT INTO ${TIMETABLE} (UUID, EMP_NO, EMP_NAME, SHIFT_ID, START_DATE, END_DATE, STATUS,
             OVERTIME_ALLOWED, EXCLUDE_TIMESHEET, CREATED_AT, UPDATED_AT)
           VALUES (:uuid, :empNo, :empName, :shiftId, TO_DATE(:startDate, 'YYYY-MM-DD'),
             TO_DATE(:endDate, 'YYYY-MM-DD'), 'ACTIVE', :overtimeAllowed, :excludeTimesheet,
             SYSTIMESTAMP, SYSTIMESTAMP)`,
          {
            uuid,
            empNo,
            empName: input.empName,
            shiftId,
            startDate: input.startDate,
            endDate: input.endDate ?? null,
            overtimeAllowed: input.overtimeAllowed,
            excludeTimesheet: input.excludeTimesheet,
          },
        );
      });
      const saved = await findByUuid(uuid);
      if (!saved) throw new AppError(500, 'INTERNAL', 'Failed to save timetable.');
      return saved;
    },

    async remove(uuid) {
      await db.tx(async () => {
        const result = await db.execute(`DELETE FROM ${TIMETABLE} WHERE UUID = :uuid`, { uuid });
        if (!result?.rowsAffected) throw notFound();
      });
    },

    /**
     * Form name lookup (CI3 get_employee_by_number). The standalone app and CI3 read it from
     * XX_DIGI_EMP_MASTER on ADW (the HR feed copy), current employee first; not an EBS object.
     */
    async lookupEmployee(employeeNumber) {
      const rows = await db.query(
        'low',
        `SELECT EMPLOYEE_NUMBER, FULL_NAME, EMAIL_ADDRESS FROM ${tables.empMaster}
          WHERE EMPLOYEE_NUMBER = :emp
          ORDER BY CASE WHEN CURRENT_EMP_FLAG = 'Y' THEN 0 ELSE 1 END
          FETCH FIRST 1 ROW ONLY`,
        { emp: employeeNumber },
      );
      const row = rows[0];
      return row
        ? {
            employeeNumber: str(row.EMPLOYEE_NUMBER) ?? employeeNumber,
            fullName: str(row.FULL_NAME),
            email: str(row.EMAIL_ADDRESS),
          }
        : null;
    },
  });
}

export const timetableListRepository = (db) =>
  oracleReportRepository(db, timetableListSpec(db.tables), mapTimetableRow);
