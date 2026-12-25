// Leave Requests (CI3 Leave_model, standalone modules/leaveRequests): XX_DIGI_EMP_ABSENCE_TYPE on
// ADW, read only. Leave dates are 'DD-MM-YY' text; an unparsable date becomes NULL instead of
// failing the query (ORA-01861 in CI3). Every value is a bind.
import { clean, num } from './attendance.db.js';

const START = `TO_DATE(TRIM(LEAVE_START_DATE) DEFAULT NULL ON CONVERSION ERROR, 'DD-MM-RR')`;
const IN_PERIOD = `${START} BETWEEN TO_DATE(:fromDate, 'YYYY-MM-DD') AND TO_DATE(:toDate, 'YYYY-MM-DD')`;
const count = (condition) => `NVL(SUM(CASE WHEN ${condition} THEN 1 ELSE 0 END), 0)`;

export const mapLeaveRequestRow = (row) => ({
  empName: clean(row.EMP_NAME),
  leaveType: clean(row.LEAVE_TYPE),
  leaveStartDate: clean(row.LEAVE_START_DATE),
  leaveEndDate: clean(row.LEAVE_END_DATE),
  totalDays: clean(row.TOTAL_DAYS),
  approvalStatus: clean(row.APPROVAL_STATUS),
});

/** @param {ReturnType<typeof import('./attendance.db.js').createAttendanceDb>} db */
export function leaveRequestsRepository(db) {
  const { empAbsenceType, attSheet } = db.tables;
  return Object.freeze({
    /** Counts by status; the summary row's TOTAL is also the list total (one scan, not two). */
    async summary(fromDate, toDate) {
      const [row = {}] = await db.query(
        'low',
        `SELECT ${count("UPPER(APPROVAL_STATUS) = 'APPROVED'")} AS APPROVED,
                ${count("UPPER(APPROVAL_STATUS) IN ('PENDING','AWAITING')")} AS PENDING,
                ${count("UPPER(APPROVAL_STATUS) IN ('UNPLANNED','DENIED')")} AS DENIED,
                COUNT(*) AS TOTAL
           FROM ${empAbsenceType} WHERE ${IN_PERIOD}`,
        { fromDate, toDate },
      );
      return {
        approved: num(row.APPROVED) ?? 0,
        pending: num(row.PENDING) ?? 0,
        denied: num(row.DENIED) ?? 0,
        total: num(row.TOTAL) ?? 0,
      };
    },
    async page(fromDate, toDate, page, limit) {
      const rows = await db.query(
        'low',
        `SELECT EMP_NAME, LEAVE_TYPE, LEAVE_START_DATE, LEAVE_END_DATE,
                TO_CHAR(TOTAL_DAYS) AS TOTAL_DAYS, APPROVAL_STATUS
           FROM ${empAbsenceType}
          WHERE ${IN_PERIOD}
          ORDER BY ${START} ASC, EMP_NO
          OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY`,
        { fromDate, toDate, offset: (page - 1) * limit, limit },
      );
      return rows.map(mapLeaveRequestRow);
    },
    /** The latest processed day (CI3 opened the page on the dashboard's period). */
    async latestProcessedDate() {
      const [row] = await db.query(
        'low',
        `SELECT TO_CHAR(MAX(TRUNC(ATT_DATE)), 'YYYY-MM-DD') AS MAX_DATE FROM ${attSheet}`,
      );
      return clean(row?.MAX_DATE);
    },
  });
}
