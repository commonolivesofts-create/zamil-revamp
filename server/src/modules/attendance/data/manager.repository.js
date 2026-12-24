// Manager View (CI3 Manager_model::get_team_overview; standalone modules/manager), read side only.
// Team, approved leave and pending requests come from the XX_DIGI_* tables on ADW; today's punches
// and the period's late days / overtime from the biometric data, read only through the ADW mirror
// names in ebsSource (decision D4-B: the main server never connects to EBS). Every value is a bind.
// The decision UPDATE is not ported (decision D6: decisions move to Workflow Manager V2).
import { inBinds } from './sql.js';
import { clean, num } from './attendance.db.js';

/** Oracle allows 1,000 items in an IN list. */
const chunks = (items, size = 900) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );

const leaveDate = (column) =>
  `TO_DATE(TRIM(${column}) DEFAULT NULL ON CONVERSION ERROR, 'DD-MM-RR')`;
const empNoOf = (row) => (clean(row.EMP_NO) ?? '').trim();

/**
 * @param {ReturnType<typeof import('./attendance.db.js').createAttendanceDb>} db
 * @param {ReturnType<typeof import('./ebsSource.js').ebsSource>} ebs
 */
export function managerRepository(db, ebs) {
  const { empMaster, empAbsenceType } = db.tables;
  const t = ebs.tables;

  /** Runs `run(part)` over IN-list chunks of `empNos` and concatenates the rows. */
  async function perChunk(empNos, run) {
    const out = [];
    for (const part of chunks(empNos)) out.push(...(await run(inBinds('e', part))));
    return out;
  }

  return Object.freeze({
    /**
     * The current direct reports of the employee (XX_DIGI_EMP_MASTER.SUPERVISOR_ID, the HCM
     * hierarchy the feed copies). CI3 found the manager by USER_ID; the Zamil session carries
     * the employee number instead.
     */
    async team(employeeNumber) {
      const rows = await db.query(
        'low',
        `SELECT TO_CHAR(EMPLOYEE_NUMBER) AS EMP_NO, FULL_NAME, JOB_TITLE
           FROM ${empMaster}
          WHERE SUPERVISOR_ID IN (SELECT EMPLOYEE_ID FROM ${empMaster}
                                   WHERE TRIM(TO_CHAR(EMPLOYEE_NUMBER)) = :employeeNumber
                                     AND CURRENT_EMP_FLAG = 'Y')
            AND CURRENT_EMP_FLAG = 'Y'
          ORDER BY FULL_NAME`,
        { employeeNumber },
      );
      return rows
        .map((r) => ({
          empNo: empNoOf(r),
          fullName: clean(r.FULL_NAME),
          jobTitle: clean(r.JOB_TITLE),
        }))
        .filter((r) => r.empNo !== '');
    },

    /** Today's first and last punch per team member (biometric mirror). */
    async todayPunches(day, empNos) {
      const rows = await perChunk(empNos, (list) =>
        db.query(
          'low',
          `SELECT ICT.EMP_CODE AS EMP_NO,
                  TO_CHAR(MIN(ICT.PUNCH_TIME), 'HH24:MI:SS') AS PUNCH_IN,
                  TO_CHAR(MAX(ICT.PUNCH_TIME), 'HH24:MI:SS') AS PUNCH_OUT
             FROM ${t.iclockTransaction} ICT
             JOIN ${t.personnelEmployee} PE ON PE.EMP_CODE = ICT.EMP_CODE
            WHERE ICT.PUNCH_TIME >= TO_DATE(:day, 'YYYY-MM-DD')
              AND ICT.PUNCH_TIME < TO_DATE(:day, 'YYYY-MM-DD') + 1
              AND ICT.EMP_CODE IN (${list.sql})
            GROUP BY ICT.EMP_CODE`,
          { day, ...list.binds },
        ),
      );
      return new Map(
        rows.map((r) => [empNoOf(r), { punchIn: clean(r.PUNCH_IN), punchOut: clean(r.PUNCH_OUT) }]),
      );
    },

    /** The period's daily rows (late seconds, duty and worked seconds) per team member. */
    async periodPunches(fromDate, toDate, empNos) {
      const rows = await perChunk(empNos, (list) =>
        db.query(
          'low',
          `SELECT PE.EMP_CODE AS EMP_NO, NVL(ATP.LATE, 0) AS LATE,
                  NVL(ATP.DUTY_DURATION, 0) AS DUTY_DURATION, NVL(ATP.TOTAL_WORKED, 0) AS TOTAL_WORKED
             FROM ${t.attPayloadbase} ATP
             JOIN ${t.personnelEmployee} PE ON PE.ID = ATP.EMP_ID
            WHERE ATP.ATT_DATE BETWEEN TO_DATE(:fromDate, 'YYYY-MM-DD') AND TO_DATE(:toDate, 'YYYY-MM-DD')
              AND PE.EMP_CODE IN (${list.sql})`,
          { fromDate, toDate, ...list.binds },
        ),
      );
      return rows.map((r) => ({
        empNo: empNoOf(r),
        late: num(r.LATE) ?? 0,
        dutyDuration: num(r.DUTY_DURATION) ?? 0,
        totalWorked: num(r.TOTAL_WORKED) ?? 0,
      }));
    },

    /** Approved leave days overlapping the period, per team member. */
    async approvedLeaveDays(fromDate, toDate, empNos) {
      const rows = await perChunk(empNos, (list) =>
        db.query(
          'low',
          `SELECT TRIM(a.EMP_NO) AS EMP_NO, SUM(NVL(a.TOTAL_DAYS, 0)) AS ABSENCE_DAYS
             FROM ${empAbsenceType} a
            WHERE UPPER(TRIM(a.APPROVAL_STATUS)) = 'APPROVED'
              AND ${leaveDate('a.LEAVE_START_DATE')} <= TO_DATE(:toDate, 'YYYY-MM-DD')
              AND ${leaveDate('a.LEAVE_END_DATE')} >= TO_DATE(:fromDate, 'YYYY-MM-DD')
              AND TRIM(a.EMP_NO) IN (${list.sql})
            GROUP BY TRIM(a.EMP_NO)`,
          { fromDate, toDate, ...list.binds },
        ),
      );
      return new Map(rows.map((r) => [empNoOf(r), num(r.ABSENCE_DAYS) ?? 0]));
    },

    /** The team's requests still AWAITING a decision (CI3 order: start date text). */
    async pendingRequests(empNos) {
      const rows = await perChunk(empNos, (list) =>
        db.query(
          'low',
          `SELECT TRIM(a.EMP_NO) AS EMP_NO, a.EMP_NAME, a.LEAVE_TYPE, a.LEAVE_START_DATE,
                  a.LEAVE_END_DATE, TO_CHAR(a.TOTAL_DAYS) AS TOTAL_DAYS, a.APPROVAL_STATUS
             FROM ${empAbsenceType} a
            WHERE UPPER(TRIM(a.APPROVAL_STATUS)) = 'AWAITING'
              AND TRIM(a.EMP_NO) IN (${list.sql})`,
          list.binds,
        ),
      );
      return rows
        .map((r) => ({
          empNo: empNoOf(r),
          fullName: clean(r.EMP_NAME),
          leaveType: clean(r.LEAVE_TYPE),
          leaveStartDate: clean(r.LEAVE_START_DATE) ?? '',
          leaveEndDate: clean(r.LEAVE_END_DATE) ?? '',
          totalDays: clean(r.TOTAL_DAYS),
          approvalStatus: clean(r.APPROVAL_STATUS),
        }))
        .sort((a, b) => a.leaveStartDate.localeCompare(b.leaveStartDate));
    },
  });
}
