import oracledb from 'oracledb';
import { countSets } from '../../../../database/conditionalCounts.js';
import { ORACLE_ID_COLUMN as ID, executeRows as rows } from '../../../../database/queryHelpers.js';
import { hasHrLookupTag } from '../../shared/hrAccess.repository.js';
import { divisionName, fromStoredDate, statusLabel } from './orientationTraining.rules.js';

const HEADER_FETCH = Object.freeze({
  HEADER_ID: ID,
  CREATED_BY: ID,
  ATTRIBUTE2: ID,
  OFFER_HEADER_ID: ID,
});
const LINE_FETCH = Object.freeze({
  DEP_LINE_ID: ID,
  HEADER_ID: ID,
  CREATED_BY: ID,
  HEAD_EMP_NUMBER: ID,
  ACTED_BY: ID,
});

/** Activity outcomes a department head records on an approved schedule's line. */
export const ACTIVITY_STATUS = Object.freeze({
  PENDING: 'PENDING',
  COMPLETED: 'COMPLETED',
  NOT_COMPLETED: 'NOT_COMPLETED',
});

export const TABLES = Object.freeze({
  Y: Object.freeze({
    tableName: 'SHARED',
    header: 'XXZP.XXZP_NEW_HIRETRAINING_SS_HDR_T',
    line: 'XXZP.XXZP_NEW_HIRETRAIN_SS_LINE_T',
  }),
  N: Object.freeze({
    tableName: 'PRODUCTION',
    header: 'XXZP.XXZP_NEW_HIRETRAIN_PROD_HDR_T',
    line: 'XXZP.XXZP_NEW_HIRETRA_PROD_LINES_T',
  }),
});

const mapHeader = (row) => ({
  headerId: row.HEADER_ID,
  uuid: row.UUID,
  empNo: row.EMPLOYEE_NUMBER,
  section: row.DIVISION,
  empname: row.EMPLOYEE_NAME,
  fromOrient: row.ORIENTATION_DURATION_FROM,
  toOrient: row.ORIENTATION_DURATION_TO,
  startDate: fromStoredDate(row.STARTING_DATE),
  orientationBy: row.ORIENTATION_SCHEDULE_BY,
  // The legacy list label; rawStatus keeps the stored value (mixed case in legacy rows).
  status: statusLabel(row.STATUS),
  rawStatus: row.STATUS,
  createdBy: row.CREATED_BY,
  createdAt: row.CREATION_DATE,
  personId: row.ATTRIBUTE2,
  division: row.ATTRIBUTE4,
  divisionName: divisionName(row.ATTRIBUTE4),
  reference: row.ATTRIBUTE5,
  position: row.EMP_POSITION,
  type: row.EMP_TYPE,
  reqType: row.REQ_TYPE,
  offerId: row.OFFER_HEADER_ID ?? null,
});
const mapLine = (row) => ({
  lineId: row.DEP_LINE_ID,
  headerId: row.HEADER_ID,
  department: row.DEPARTMENT,
  departmentHead: row.DEPARTMENT_HEAD,
  orientationPeriod: row.ORIENTATION_PERIOD,
  timeFrom: row.TIME_FROM,
  timeTo: row.TIME_TO,
  remarks: row.REMARKS,
  createdBy: row.CREATED_BY,
  createdAt: row.CREATION_DATE,
  fromDate: fromStoredDate(row.FROM_DATE),
  toDate: fromStoredDate(row.TO_DATE),
  orientationDays: row.ORIENTATION_DAYS,
  departmentHeadEmpNo: row.HEAD_EMP_NUMBER ?? null,
  activityStatus: row.ACTIVITY_STATUS ?? null,
  activityRemarks: row.ACTIVITY_REMARKS ?? null,
  actedBy: row.ACTED_BY ?? null,
  actedAt: row.ACTED_AT ?? null,
});

// The new-hire journey columns exist only on the Production tables (20261210_new_hire_journey);
// legacy Shared Services rows are read without them.
const isProduction = (table) => table === TABLES.N;
const headerJourneyColumns = (table) => (isProduction(table) ? ', OFFER_HEADER_ID' : '');
const lineJourneyColumns = (table) =>
  isProduction(table)
    ? `, HEAD_EMP_NUMBER, ACTIVITY_STATUS, ACTIVITY_REMARKS, ACTED_BY,
            TO_CHAR(ACTED_AT, 'YYYY-MM-DD"T"HH24:MI:SS') AS ACTED_AT`
    : '';

/**
 * The variant of a new request. Legacy nht-new.php sets the hidden flag to employee.FLAG, which the
 * employee query never returns, so every request is saved in the PRODUCTION tables ('N'). The
 * shared-service marker legacy once read (XX_DIGI_ORG_INFO.ATTRIBUTE1) does not exist in this
 * schema. Returns null when the employee is not a current employee.
 */
export async function resolveFlag(connection, empNo) {
  const [row] = await rows(
    connection,
    `SELECT 1 AS FOUND FROM XX_DIGI_EMP_MASTER
      WHERE EMPLOYEE_NUMBER = :empNo AND CURRENT_EMP_FLAG = 'Y'
      FETCH FIRST 1 ROWS ONLY`,
    { empNo },
  );
  return row ? 'N' : null;
}

export async function findEmployeeDetails(connection, empNo) {
  const [row] = await rows(
    connection,
    `SELECT PERSON_ID, DIVISION AS DIV, FULL_NAME, EMPLOYEE_NUMBER, JOB_TITLE, JOB_ID,
            DEPARTMENT, ORGANIZATION_ID AS DEPARTMENT_ID, SUPERVISOR_NAME AS DIRECT_MANAGER,
            COST_CENTER AS SECTION, TO_CHAR(JOINING_DATE, 'YYYY-MM-DD') AS START_DATE, POSITION_NAME AS EMP_POSITION,
            CASE WHEN WORKER_CATEGORY = 'Supervisor' THEN 'Supervisor'
                 WHEN WORKER_CATEGORY IN ('Management', 'GM', 'VP') THEN 'Manager'
                 ELSE 'Employee' END AS EMPLOYEE_TYPE
       FROM XX_DIGI_EMP_MASTER
      WHERE EMPLOYEE_NUMBER = :empNo AND CURRENT_EMP_FLAG = 'Y'`,
    { empNo },
    { PERSON_ID: ID, EMPLOYEE_NUMBER: ID, JOB_ID: ID, DEPARTMENT_ID: ID },
  );
  return row
    ? {
        section: row.SECTION,
        division: row.DIV,
        empname: row.FULL_NAME,
        empNo: row.EMPLOYEE_NUMBER,
        personId: row.PERSON_ID,
        empType: row.EMPLOYEE_TYPE,
        position: row.EMP_POSITION,
        startDate: row.START_DATE,
        jobTitle: row.JOB_TITLE,
        jobId: row.JOB_ID,
        department: row.DEPARTMENT,
        departmentId: row.DEPARTMENT_ID,
        directManager: row.DIRECT_MANAGER,
      }
    : null;
}

/**
 * Inserts the header and returns the HEADER_ID assigned by the table's identity column, as a
 * decimal string.
 */
export async function insertHeader(connection, table, header) {
  const result = await connection.execute(
    `INSERT INTO ${table.header}
       (UUID, EMPLOYEE_NUMBER, DIVISION, EMPLOYEE_NAME, ORIENTATION_DURATION_FROM,
        ORIENTATION_DURATION_TO, STARTING_DATE, ORIENTATION_SCHEDULE_BY, STATUS,
        CREATED_BY, CREATION_DATE, ATTRIBUTE2, ATTRIBUTE4, EMP_POSITION, EMP_TYPE, REQ_TYPE)
     VALUES
       (:uuid, :empNo, :section, :empname, TO_DATE(:fromOrient, 'YYYY-MM-DD'),
        TO_DATE(:toOrient, 'YYYY-MM-DD'), TO_DATE(:startDate, 'YYYY-MM-DD'),
        :orientationBy, 'Draft', :createdBy, SYSDATE, :personId, :division,
        :position, :empType, 'new')
     RETURNING HEADER_ID INTO :headerId`,
    { ...header, headerId: { dir: oracledb.BIND_OUT, type: oracledb.STRING } },
  );
  return result.outBinds?.headerId?.[0] ?? null;
}

export async function setReference(connection, table, headerId, division) {
  await connection.execute(
    `UPDATE ${table.header}
        SET ATTRIBUTE5 = :division || '/' || TO_CHAR(SYSDATE, 'YY') || '/' ||
                         LPAD(:headerId, GREATEST(3, LENGTH(:headerId)), '0')
      WHERE HEADER_ID = :headerId`,
    { division, headerId },
  );
  const [row] = await rows(
    connection,
    `SELECT ATTRIBUTE5 FROM ${table.header} WHERE HEADER_ID = :headerId`,
    { headerId },
  );
  return row?.ATTRIBUTE5;
}

// The registry's HEADER_ID is an identity column (BY DEFAULT) with a primary key.
export async function registerFlag(connection, headerId, tableName) {
  await connection.execute(
    `INSERT INTO XXZP.XXZP_NHT_MASTER_FLAG (FORM_HEADER_ID, TABLE_NAME)
     VALUES (:headerId, :tableName)`,
    { headerId, tableName },
  );
}

/** Inserts one line; DEP_LINE_ID is assigned by the line table's identity column. */
export async function insertLine(connection, table, line) {
  const { headEmpNo = null, ...binds } = line;
  const production = isProduction(table);
  await connection.execute(
    `INSERT INTO ${table.line}
       (HEADER_ID, DEPARTMENT, DEPARTMENT_HEAD, ORIENTATION_PERIOD,
        TIME_FROM, TIME_TO, REMARKS, CREATED_BY, CREATION_DATE, FROM_DATE, TO_DATE, ORIENTATION_DAYS
        ${production ? ', HEAD_EMP_NUMBER' : ''})
     VALUES (:headerId, :department, :departmentHead, :orientationPeriod,
             :timeFrom, :timeTo, :remarks, :createdBy, SYSDATE,
             TO_DATE(:fromDate, 'YYYY-MM-DD'), TO_DATE(:toDate, 'YYYY-MM-DD'), :orientationDays
             ${production ? ', :headEmpNo' : ''})`,
    production ? { ...binds, headEmpNo } : binds,
  );
}

/** Links a Production schedule to the employment offer it was started from. */
export async function setOfferLink(connection, headerId, offerId) {
  await connection.execute(
    `UPDATE ${TABLES.N.header} SET OFFER_HEADER_ID = :offerId WHERE HEADER_ID = :headerId`,
    { headerId, offerId },
  );
}

/** Status of the employment offer (null when it does not exist). */
export async function findOfferStatus(connection, offerId) {
  // FOR UPDATE: concurrent "create training" requests for one offer queue here, so the
  // second sees the first's linked schedule instead of linking a duplicate.
  const [row] = await rows(
    connection,
    `SELECT STATUS FROM XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T WHERE HEADER_ID = :offerId FOR UPDATE`,
    { offerId },
  );
  return row ? row.STATUS : null;
}

/** An existing non-cancelled schedule started from the offer, if any. */
export async function findOrientationForOffer(connection, offerId) {
  const [row] = await rows(
    connection,
    `SELECT HEADER_ID FROM ${TABLES.N.header}
      WHERE OFFER_HEADER_ID = :offerId AND UPPER(NVL(STATUS, 'Draft')) <> 'CANCELLED'
      FETCH FIRST 1 ROWS ONLY`,
    { offerId },
    { HEADER_ID: ID },
  );
  return row ? row.HEADER_ID : null;
}

/** The registered variant ('SHARED' / 'PRODUCTION'), or null (legacy shared rows have none). */
export async function findTableName(connection, headerId) {
  const [row] = await rows(
    connection,
    `SELECT MAX(TABLE_NAME) AS TABLE_NAME FROM XXZP.XXZP_NHT_MASTER_FLAG
      WHERE FORM_HEADER_ID = :headerId`,
    { headerId },
  );
  return row?.TABLE_NAME ?? null;
}

export async function headerExists(connection, table, headerId) {
  const [row] = await rows(
    connection,
    `SELECT 1 AS FOUND FROM ${table.header} WHERE HEADER_ID = :headerId`,
    { headerId },
  );
  return Boolean(row);
}

/** `forUpdate` locks the header so a write sees the status a concurrent submit committed. */
export async function findHeader(connection, table, headerId, { forUpdate = false } = {}) {
  const [row] = await rows(
    connection,
    `SELECT HEADER_ID, UUID, EMPLOYEE_NUMBER, DIVISION, EMPLOYEE_NAME,
            TO_CHAR(ORIENTATION_DURATION_FROM, 'YYYY-MM-DD') AS ORIENTATION_DURATION_FROM,
            TO_CHAR(ORIENTATION_DURATION_TO, 'YYYY-MM-DD') AS ORIENTATION_DURATION_TO,
            TO_CHAR(STARTING_DATE, 'YYYY-MM-DD') AS STARTING_DATE,
            ORIENTATION_SCHEDULE_BY, STATUS, CREATED_BY,
            TO_CHAR(CREATION_DATE, 'YYYY-MM-DD"T"HH24:MI:SS') AS CREATION_DATE,
            ATTRIBUTE2, ATTRIBUTE4, ATTRIBUTE5, EMP_POSITION, EMP_TYPE, REQ_TYPE${headerJourneyColumns(table)}
       FROM ${table.header} WHERE HEADER_ID = :headerId${forUpdate ? ' FOR UPDATE' : ''}`,
    { headerId },
    HEADER_FETCH,
  );
  return row ? mapHeader(row) : null;
}

export async function listLines(connection, table, headerId) {
  const result = await rows(
    connection,
    `SELECT DEP_LINE_ID, HEADER_ID, DEPARTMENT, DEPARTMENT_HEAD, ORIENTATION_PERIOD,
            TIME_FROM, TIME_TO, REMARKS, CREATED_BY,
            TO_CHAR(CREATION_DATE, 'YYYY-MM-DD"T"HH24:MI:SS') AS CREATION_DATE,
            TO_CHAR(FROM_DATE, 'YYYY-MM-DD') AS FROM_DATE,
            TO_CHAR(TO_DATE, 'YYYY-MM-DD') AS TO_DATE, ORIENTATION_DAYS${lineJourneyColumns(table)}
       FROM ${table.line} WHERE HEADER_ID = :headerId ORDER BY DEP_LINE_ID ASC`,
    { headerId },
    LINE_FETCH,
  );
  return result.map(mapLine);
}

/** Saves an editable (Draft/Rejected) request only: the status is part of the statement. */
export async function updateHeader(connection, table, header) {
  const result = await connection.execute(
    `UPDATE ${table.header}
        SET EMPLOYEE_NUMBER = :empNo, DIVISION = :section, EMPLOYEE_NAME = :empname,
            ORIENTATION_DURATION_FROM = TO_DATE(:fromOrient, 'YYYY-MM-DD'),
            ORIENTATION_DURATION_TO = TO_DATE(:toOrient, 'YYYY-MM-DD'),
            STARTING_DATE = TO_DATE(:startDate, 'YYYY-MM-DD'),
            ORIENTATION_SCHEDULE_BY = :orientationBy, STATUS = 'Draft', ATTRIBUTE2 = :personId,
            ATTRIBUTE4 = :division, EMP_POSITION = :position, EMP_TYPE = :empType,
            LAST_UPDATED_BY = :updatedBy, LAST_UPDATE_LOGIN = :updatedBy, LAST_UPDATE_DATE = SYSDATE
      WHERE HEADER_ID = :headerId
        AND (STATUS IS NULL OR UPPER(TRIM(STATUS)) NOT IN ('INPROCESS', 'APPROVED'))`,
    header,
  );
  return result.rowsAffected === 1;
}

export async function setWorkflowStatus(connection, table, headerId, status) {
  const result = await connection.execute(
    `UPDATE ${table.header} SET STATUS = :status WHERE HEADER_ID = :headerId`,
    { status, headerId },
  );
  return result.rowsAffected === 1;
}

// --- Department-head activity sign-off (Production only; 20261210_new_hire_journey) ------------

/** Opens each assigned, not-yet-started activity for its head's outcome. */
export async function startActivities(connection, headerId) {
  const result = await connection.execute(
    `UPDATE ${TABLES.N.line} SET ACTIVITY_STATUS = 'PENDING'
      WHERE HEADER_ID = :headerId AND HEAD_EMP_NUMBER IS NOT NULL AND ACTIVITY_STATUS IS NULL`,
    { headerId },
  );
  return result.rowsAffected ?? 0;
}

/** The active app user of each department head on the schedule (heads without an account are skipped). */
export async function findHeadUsers(connection, headerId) {
  const result = await rows(
    connection,
    `SELECT L.HEAD_EMP_NUMBER, MIN(U.USER_ID) AS USER_ID
       FROM ${TABLES.N.line} L
       JOIN XX_ZRV_USERS U ON U.EMPLOYEE_NUMBER = L.HEAD_EMP_NUMBER AND U.ACCOUNT_STATUS = 'ACTIVE'
      WHERE L.HEADER_ID = :headerId AND L.HEAD_EMP_NUMBER IS NOT NULL
      GROUP BY L.HEAD_EMP_NUMBER`,
    { headerId },
    { HEAD_EMP_NUMBER: ID, USER_ID: ID },
  );
  return result.map((row) => ({ empNo: row.HEAD_EMP_NUMBER, userId: row.USER_ID }));
}

export async function findActiveUserIdByEmployeeNumber(connection, empNo) {
  const [row] = await rows(
    connection,
    `SELECT MIN(USER_ID) AS USER_ID
       FROM XX_ZRV_USERS
      WHERE EMPLOYEE_NUMBER = :empNo AND ACCOUNT_STATUS = 'ACTIVE'`,
    { empNo },
    { USER_ID: ID },
  );
  return row?.USER_ID ?? null;
}

export async function findEmployeeEmail(connection, empNo) {
  const [row] = await rows(
    connection,
    `SELECT MAX(EMAIL_ADDRESS) AS EMAIL
       FROM XX_DIGI_EMP_MASTER
      WHERE EMPLOYEE_NUMBER = :empNo`,
    { empNo },
  );
  return row?.EMAIL ?? null;
}

export async function findUserEmail(connection, userId) {
  const [row] = await rows(
    connection,
    `SELECT MAX(e.EMAIL_ADDRESS) AS EMAIL
       FROM XX_ZRV_USERS u
       JOIN XX_DIGI_EMP_MASTER e ON e.EMPLOYEE_NUMBER = u.EMPLOYEE_NUMBER
      WHERE u.USER_ID = :userId`,
    { userId },
  );
  return row?.EMAIL ?? null;
}

/** Locks a Production schedule header (serialises activity outcomes); false when missing. */
export async function lockScheduleHeader(connection, headerId) {
  const [row] = await rows(
    connection,
    `SELECT HEADER_ID FROM ${TABLES.N.header} WHERE HEADER_ID = :headerId FOR UPDATE`,
    { headerId },
    { HEADER_ID: ID },
  );
  return Boolean(row);
}

const ACTIVITY_COLUMNS = `L.DEP_LINE_ID, L.HEADER_ID, L.DEPARTMENT, L.DEPARTMENT_HEAD, L.HEAD_EMP_NUMBER,
            TO_CHAR(L.FROM_DATE, 'YYYY-MM-DD') AS FROM_DATE, TO_CHAR(L.TO_DATE, 'YYYY-MM-DD') AS TO_DATE,
            L.TIME_FROM, L.TIME_TO, L.REMARKS, L.ACTIVITY_STATUS, L.ACTIVITY_REMARKS, L.ACTED_BY,
            TO_CHAR(L.ACTED_AT, 'YYYY-MM-DD"T"HH24:MI:SS') AS ACTED_AT,
            H.EMPLOYEE_NUMBER, H.EMPLOYEE_NAME, H.EMP_POSITION, H.ATTRIBUTE5, H.CREATED_BY, H.STATUS AS HEADER_STATUS`;
const ACTIVITY_FETCH = Object.freeze({
  DEP_LINE_ID: ID,
  HEADER_ID: ID,
  HEAD_EMP_NUMBER: ID,
  ACTED_BY: ID,
  EMPLOYEE_NUMBER: ID,
  CREATED_BY: ID,
});
const mapActivity = (row) => ({
  lineId: row.DEP_LINE_ID,
  headerId: row.HEADER_ID,
  reference: row.ATTRIBUTE5,
  activity: row.DEPARTMENT,
  departmentHead: row.DEPARTMENT_HEAD,
  departmentHeadEmpNo: row.HEAD_EMP_NUMBER,
  fromDate: row.FROM_DATE,
  toDate: row.TO_DATE,
  timeFrom: row.TIME_FROM,
  timeTo: row.TIME_TO,
  remarks: row.REMARKS,
  activityStatus: row.ACTIVITY_STATUS,
  activityRemarks: row.ACTIVITY_REMARKS,
  actedBy: row.ACTED_BY,
  actedAt: row.ACTED_AT,
  empNo: row.EMPLOYEE_NUMBER,
  empname: row.EMPLOYEE_NAME,
  position: row.EMP_POSITION,
  createdBy: row.CREATED_BY,
  headerStatus: row.HEADER_STATUS,
});

/** A head's activities on approved schedules: PENDING (still open) or DONE (outcome recorded). */
export async function listHeadActivities(connection, { headEmpNo, state }) {
  const statusSql =
    state === 'DONE'
      ? `L.ACTIVITY_STATUS IN ('COMPLETED', 'NOT_COMPLETED')`
      : `L.ACTIVITY_STATUS = 'PENDING'`;
  const result = await rows(
    connection,
    `SELECT ${ACTIVITY_COLUMNS}
       FROM ${TABLES.N.line} L
       JOIN ${TABLES.N.header} H ON H.HEADER_ID = L.HEADER_ID
      WHERE L.HEAD_EMP_NUMBER = :headEmpNo AND UPPER(H.STATUS) = 'APPROVED' AND ${statusSql}
      ORDER BY L.FROM_DATE ASC NULLS LAST, L.DEP_LINE_ID ASC
      FETCH FIRST 200 ROWS ONLY`,
    { headEmpNo },
    ACTIVITY_FETCH,
  );
  return result.map(mapActivity);
}

/** One activity line with its schedule, locked for the outcome update. */
export async function findActivity(connection, headerId, lineId) {
  const [row] = await rows(
    connection,
    `SELECT ${ACTIVITY_COLUMNS}
       FROM ${TABLES.N.line} L
       JOIN ${TABLES.N.header} H ON H.HEADER_ID = L.HEADER_ID
      WHERE L.HEADER_ID = :headerId AND L.DEP_LINE_ID = :lineId`,
    { headerId, lineId },
    ACTIVITY_FETCH,
  );
  return row ? mapActivity(row) : null;
}

export async function setActivityOutcome(
  connection,
  { headerId, lineId, outcome, remarks, actedBy },
) {
  const result = await connection.execute(
    `UPDATE ${TABLES.N.line}
        SET ACTIVITY_STATUS = :outcome, ACTIVITY_REMARKS = :remarks, ACTED_BY = :actedBy, ACTED_AT = SYSDATE
      WHERE HEADER_ID = :headerId AND DEP_LINE_ID = :lineId`,
    { headerId, lineId, outcome, remarks, actedBy },
  );
  return result.rowsAffected === 1;
}

export async function rescheduleActivity(
  connection,
  { headerId, lineId, fromDate, toDate, orientationDays, remarks, actedBy },
) {
  const result = await connection.execute(
    `UPDATE ${TABLES.N.line}
        SET FROM_DATE = TO_DATE(:fromDate, 'YYYY-MM-DD'),
            TO_DATE = TO_DATE(:toDate, 'YYYY-MM-DD'),
            ORIENTATION_DAYS = :orientationDays,
            REMARKS = :remarks,
            ACTED_BY = :actedBy,
            ACTED_AT = SYSDATE
      WHERE HEADER_ID = :headerId AND DEP_LINE_ID = :lineId`,
    { headerId, lineId, fromDate, toDate, orientationDays, remarks, actedBy },
  );
  return result.rowsAffected === 1;
}

export async function delegateActivity(
  connection,
  { headerId, lineId, trainerEmpNo, trainerName, remarks, actedBy },
) {
  const result = await connection.execute(
    `UPDATE ${TABLES.N.line}
        SET HEAD_EMP_NUMBER = :trainerEmpNo,
            DEPARTMENT_HEAD = :trainerName,
            REMARKS = :remarks,
            ACTED_BY = :actedBy,
            ACTED_AT = SYSDATE
      WHERE HEADER_ID = :headerId AND DEP_LINE_ID = :lineId`,
    { headerId, lineId, trainerEmpNo, trainerName, remarks, actedBy },
  );
  return result.rowsAffected === 1;
}

/** Activity counts of a schedule's assigned activities: total, completed, notCompleted, pending. */
export async function activityProgress(connection, headerId) {
  const [row] = await rows(
    connection,
    `SELECT COUNT(*) AS TOTAL,
            SUM(CASE WHEN ACTIVITY_STATUS = 'COMPLETED' THEN 1 ELSE 0 END) AS COMPLETED,
            SUM(CASE WHEN ACTIVITY_STATUS = 'NOT_COMPLETED' THEN 1 ELSE 0 END) AS NOT_COMPLETED,
            SUM(CASE WHEN ACTIVITY_STATUS = 'PENDING' THEN 1 ELSE 0 END) AS PENDING
       FROM ${TABLES.N.line} WHERE HEADER_ID = :headerId AND HEAD_EMP_NUMBER IS NOT NULL`,
    { headerId },
  );
  return {
    total: Number(row?.TOTAL ?? 0),
    completed: Number(row?.COMPLETED ?? 0),
    notCompleted: Number(row?.NOT_COMPLETED ?? 0),
    pending: Number(row?.PENDING ?? 0),
  };
}

/** Latest Production schedule of an employee with its activity outcomes (probation context). */
export async function findLatestScheduleForEmployee(connection, empNo) {
  const [row] = await rows(
    connection,
    `SELECT HEADER_ID FROM ${TABLES.N.header}
      WHERE EMPLOYEE_NUMBER = :empNo AND UPPER(NVL(STATUS, 'Draft')) <> 'CANCELLED'
      ORDER BY HEADER_ID DESC FETCH FIRST 1 ROWS ONLY`,
    { empNo },
    { HEADER_ID: ID },
  );
  return row?.HEADER_ID ?? null;
}

export async function findEmployeeNumberForUser(connection, userId) {
  const [row] = await rows(
    connection,
    `SELECT MAX(EMPLOYEE_NUMBER) AS EMPLOYEE_NUMBER
       FROM XX_ZRV_USERS
      WHERE USER_ID = :userId
      HAVING COUNT(DISTINCT EMPLOYEE_NUMBER) = 1`,
    { userId },
    { EMPLOYEE_NUMBER: ID },
  );
  return row?.EMPLOYEE_NUMBER ?? null;
}

export async function deleteLines(connection, table, headerId) {
  await connection.execute(`DELETE FROM ${table.line} WHERE HEADER_ID = :headerId`, { headerId });
}

export async function deleteFlag(connection, headerId) {
  await connection.execute(
    `DELETE FROM XXZP.XXZP_NHT_MASTER_FLAG WHERE FORM_HEADER_ID = :headerId`,
    { headerId },
  );
}

/** Deletes a Draft request only (statusLabel: anything not Inprocess/Approved/Rejected). */
export async function deleteHeader(connection, table, headerId) {
  const result = await connection.execute(
    `DELETE FROM ${table.header}
      WHERE HEADER_ID = :headerId
        AND (STATUS IS NULL OR UPPER(TRIM(STATUS)) NOT IN ('INPROCESS', 'APPROVED', 'REJECTED'))`,
    { headerId },
  );
  return result.rowsAffected === 1;
}

export async function deleteLine(connection, table, headerId, lineId) {
  const result = await connection.execute(
    `DELETE FROM ${table.line} WHERE HEADER_ID = :headerId AND DEP_LINE_ID = :lineId`,
    { headerId, lineId },
  );
  return result.rowsAffected > 0;
}

// Legacy report columns over XXPHP_WORKFLOW (MSG_TYPE 'NHTF', USER_KEY = header id), read only:
// Pending At (open notification), workflow Start Date, End Date (once nothing is open) and
// Last Action (sender and result of the latest closed notification).
const WORKFLOW_COLUMNS = `
  (SELECT MAX(W.TO_USER) FROM XXPHP_WORKFLOW W
    WHERE W.MSG_TYPE = 'NHTF' AND W.USER_KEY = TO_CHAR(H.HEADER_ID)
      AND W.STATUS = 'Open' AND W.TYPE_PARAM IS NULL) AS PENDING_AT,
  (SELECT TO_CHAR(MIN(W.BEGIN_DATE), 'YYYY-MM-DD') FROM XXPHP_WORKFLOW W
    WHERE W.MSG_TYPE = 'NHTF' AND W.USER_KEY = TO_CHAR(H.HEADER_ID)) AS WF_START,
  (SELECT TO_CHAR(MAX(W.END_DATE), 'YYYY-MM-DD') FROM XXPHP_WORKFLOW W
    WHERE W.MSG_TYPE = 'NHTF' AND W.USER_KEY = TO_CHAR(H.HEADER_ID)
      AND NOT EXISTS (SELECT 1 FROM XXPHP_WORKFLOW O
                       WHERE O.MSG_TYPE = 'NHTF' AND O.USER_KEY = TO_CHAR(H.HEADER_ID)
                         AND O.STATUS = 'Open')) AS WF_END,
  (SELECT MAX(W.FROM_USER || ' - ' || CASE W.MAIL_STATUS WHEN 'Approved' THEN 'Approved'
                                                         WHEN 'Reject' THEN 'Rejected' END)
     FROM XXPHP_WORKFLOW W
    WHERE W.MSG_TYPE = 'NHTF' AND W.USER_KEY = TO_CHAR(H.HEADER_ID)
      AND W.NOTIFICATION_ID = (SELECT MAX(L.NOTIFICATION_ID) FROM XXPHP_WORKFLOW L
                                WHERE L.MSG_TYPE = 'NHTF' AND L.USER_KEY = TO_CHAR(H.HEADER_ID)
                                  AND L.STATUS = 'Close')) AS LAST_ACTION`;

const sortColumns = Object.freeze({
  HEADER_ID: 'H.HEADER_ID',
  ORIENTATION_DURATION_FROM: 'H.ORIENTATION_DURATION_FROM',
  EMPLOYEE_NAME: 'H.EMPLOYEE_NAME',
  CREATION_DATE: 'H.CREATION_DATE',
});
const searchSql = `(UPPER(H.EMPLOYEE_NAME) LIKE :search ESCAPE '\\'
  OR UPPER(H.DIVISION) LIKE :search ESCAPE '\\'
  OR UPPER(H.ATTRIBUTE5) LIKE :search ESCAPE '\\'
  OR UPPER(H.EMP_POSITION) LIKE :search ESCAPE '\\')`;

// The list's filter predicates (and their binds), shared by the list and the counts.
// Per-schedule activity counts for the report (Production only).
const progressCount = (condition) =>
  `(SELECT COUNT(*) FROM ${TABLES.N.line} AL WHERE AL.HEADER_ID = H.HEADER_ID
    AND AL.HEAD_EMP_NUMBER IS NOT NULL${condition ? ` AND ${condition}` : ''})`;
const PROGRESS_COLUMNS = `
  ${progressCount('')} AS ACT_TOTAL,
  ${progressCount('AL.ACTIVITY_STATUS IS NOT NULL')} AS ACT_STARTED,
  ${progressCount("AL.ACTIVITY_STATUS = 'COMPLETED'")} AS ACT_COMPLETED,
  ${progressCount("AL.ACTIVITY_STATUS = 'NOT_COMPLETED'")} AS ACT_NOT_COMPLETED,
  ${progressCount("AL.ACTIVITY_STATUS = 'PENDING'")} AS ACT_PENDING,
  ${progressCount("AL.ACTIVITY_STATUS = 'PENDING' AND AL.TO_DATE < TRUNC(SYSDATE)")} AS ACT_OVERDUE`;
const ACTIVITY_FILTERS = Object.freeze({
  OPEN: `EXISTS (SELECT 1 FROM ${TABLES.N.line} AL WHERE AL.HEADER_ID = H.HEADER_ID
               AND AL.HEAD_EMP_NUMBER IS NOT NULL AND AL.ACTIVITY_STATUS = 'PENDING')`,
  OVERDUE: `EXISTS (SELECT 1 FROM ${TABLES.N.line} AL WHERE AL.HEADER_ID = H.HEADER_ID
               AND AL.HEAD_EMP_NUMBER IS NOT NULL AND AL.ACTIVITY_STATUS = 'PENDING'
               AND AL.TO_DATE < TRUNC(SYSDATE))`,
  FINISHED: `EXISTS (SELECT 1 FROM ${TABLES.N.line} AL WHERE AL.HEADER_ID = H.HEADER_ID
                AND AL.HEAD_EMP_NUMBER IS NOT NULL AND AL.ACTIVITY_STATUS IS NOT NULL)
             AND NOT EXISTS (SELECT 1 FROM ${TABLES.N.line} AL WHERE AL.HEADER_ID = H.HEADER_ID
                AND AL.HEAD_EMP_NUMBER IS NOT NULL
                AND (AL.ACTIVITY_STATUS IS NULL OR AL.ACTIVITY_STATUS = 'PENDING'))`,
});

function filterConditions(filters, binds) {
  const conditions = [];
  if (filters.search) {
    conditions.push(searchSql);
    binds.search = filters.search;
  }
  if (filters.status) {
    // Stored in mixed case; legacy labels anything but Inprocess/Approved/Rejected as Draft.
    conditions.push(
      `CASE UPPER(H.STATUS) WHEN 'INPROCESS' THEN 'INPROCESS' WHEN 'APPROVED' THEN 'APPROVED'
        WHEN 'REJECTED' THEN 'REJECTED' ELSE 'DRAFT' END = UPPER(:status)`,
    );
    binds.status = filters.status;
  }
  if (filters.empNo) {
    conditions.push('TO_CHAR(H.EMPLOYEE_NUMBER) = :empNo');
    binds.empNo = filters.empNo;
  }
  if (filters.empType) {
    conditions.push('H.EMP_TYPE = :empType');
    binds.empType = filters.empType;
  }
  if (filters.dateFrom) {
    conditions.push("H.ORIENTATION_DURATION_FROM >= TO_DATE(:dateFrom, 'YYYY-MM-DD')");
    binds.dateFrom = filters.dateFrom;
  }
  if (filters.dateTo) {
    conditions.push("H.ORIENTATION_DURATION_FROM < TO_DATE(:dateTo, 'YYYY-MM-DD') + 1");
    binds.dateTo = filters.dateTo;
  }
  return conditions;
}

/**
 * The list total of each filter set of one variant table (as `listTrainings` would report it)
 * in one statement, for the recruitment dashboard. `createdBy` as in `listTrainings`.
 */
export async function countTrainings(
  connection,
  table,
  { queries, createdBy, createdByEmployeeNumber },
) {
  const scoped = createdBy !== null;
  return countSets((sql, binds) => rows(connection, sql, binds), {
    from: `FROM ${table.header} H`,
    where: scoped ? ['(H.CREATED_BY = :createdBy OR H.CREATED_BY = :createdByEmployeeNumber)'] : [],
    binds: scoped
      ? { createdBy, createdByEmployeeNumber: createdByEmployeeNumber ?? createdBy }
      : {},
    sets: queries.map((filters) => {
      const binds = {};
      return { conditions: filterConditions(filters, binds), binds };
    }),
  });
}

export async function listTrainings(
  connection,
  table,
  { filters, createdBy, createdByEmployeeNumber, limit, offset, sortBy, sortDir },
) {
  const binds = {};
  const conditions = ['1 = 1', ...filterConditions(filters, binds)];
  const production = isProduction(table);
  if (production && ACTIVITY_FILTERS[filters.activity]) {
    conditions.push(ACTIVITY_FILTERS[filters.activity]);
  }
  if (createdBy !== null) {
    conditions.push('(H.CREATED_BY = :createdBy OR H.CREATED_BY = :createdByEmployeeNumber)');
    binds.createdBy = createdBy;
    binds.createdByEmployeeNumber = createdByEmployeeNumber;
  }
  const where = `WHERE ${conditions.join(' AND ')}`;
  const column = sortColumns[sortBy];
  const direction = sortDir === 'asc' ? 'ASC' : 'DESC';
  const [count] = await rows(
    connection,
    `SELECT COUNT(*) AS TOTAL FROM ${table.header} H ${where}`,
    binds,
  );
  // The page is chosen first (filter, sort and OFFSET over the header alone) and only its rows are
  // read with the workflow and progress columns: their per-row subqueries then run for one page,
  // not for every matching header. HEADER_ID is the key and the last sort key, so the outer ORDER
  // BY returns the page in the same order.
  const result = await rows(
    connection,
    `SELECT H.HEADER_ID, H.REQ_TYPE, H.EMPLOYEE_NUMBER, H.DIVISION, H.EMPLOYEE_NAME,
            TO_CHAR(H.ORIENTATION_DURATION_FROM, 'YYYY-MM-DD') AS ORIENTATION_DURATION_FROM,
            TO_CHAR(H.ORIENTATION_DURATION_TO, 'YYYY-MM-DD') AS ORIENTATION_DURATION_TO,
            TO_CHAR(H.STARTING_DATE, 'YYYY-MM-DD') AS STARTING_DATE,
            H.ORIENTATION_SCHEDULE_BY, H.ATTRIBUTE2, H.ATTRIBUTE4, H.ATTRIBUTE5,
            H.EMP_POSITION, H.EMP_TYPE, H.STATUS, H.CREATED_BY,
            TO_CHAR(H.CREATION_DATE, 'YYYY-MM-DD"T"HH24:MI:SS') AS CREATION_DATE,
            ${WORKFLOW_COLUMNS}${production ? `,${PROGRESS_COLUMNS}` : ''}
       FROM (SELECT H.HEADER_ID AS PAGE_ID FROM ${table.header} H ${where}
              ORDER BY ${column} ${direction}, H.HEADER_ID
              OFFSET :offset ROWS FETCH NEXT :pageSize ROWS ONLY) P
       JOIN ${table.header} H ON H.HEADER_ID = P.PAGE_ID
      ORDER BY ${column} ${direction}, H.HEADER_ID`,
    { ...binds, offset, pageSize: limit },
    HEADER_FETCH,
  );
  return {
    total: Number(count?.TOTAL ?? 0),
    items: result.map((row) => ({
      ...mapHeader(row),
      pendingAt: row.PENDING_AT ?? null,
      workflowStart: row.WF_START ?? null,
      workflowEnd: row.WF_END ?? null,
      lastAction: row.LAST_ACTION ?? null,
      // Null until the schedule is approved and its activities are opened for the heads.
      activityProgress:
        production && Number(row.ACT_STARTED) > 0
          ? {
              total: Number(row.ACT_TOTAL),
              completed: Number(row.ACT_COMPLETED),
              notCompleted: Number(row.ACT_NOT_COMPLETED),
              pending: Number(row.ACT_PENDING),
              overdue: Number(row.ACT_OVERDUE),
            }
          : null,
    })),
  };
}

export const isHrUser = hasHrLookupTag;

/**
 * Legacy getEmpNum: HR users choose from every current employee; any other user only from
 * themselves (`employeeNumber`). `search` (optional) matches the name or employee number.
 */
// A typed search is a typeahead: at most this many matches (the unfiltered list is not capped,
// it is the legacy datalist the form loads once).
export const EMPLOYEE_SEARCH_LIMIT = 50;

export async function listEmployees(connection, { search = '', employeeNumber = null }) {
  const result = await rows(
    connection,
    `SELECT e.PERSON_ID, e.EMPLOYEE_NUMBER, e.FULL_NAME, TO_CHAR(e.JOINING_DATE, 'YYYY-MM-DD') AS START_DATE, e.JOB_ID,
            e.JOB_TITLE AS NAME, e.COST_CENTER AS SECTION, e.DIVISION AS DIV, e.ORGANIZATION_ID,
            e.POSITION_NAME AS EMP_POSITION,
            CASE WHEN e.WORKER_CATEGORY = 'Supervisor' THEN 'Supervisor'
                 WHEN e.WORKER_CATEGORY IN ('Management', 'GM', 'VP') THEN 'Manager'
                 ELSE 'Employee' END AS EMPLOYEE_TYPE
       FROM XX_DIGI_EMP_MASTER e
      WHERE e.CURRENT_EMP_FLAG = 'Y'
        AND (:employeeNumber IS NULL OR TO_CHAR(e.EMPLOYEE_NUMBER) = :employeeNumber)
        AND (:search IS NULL OR INSTR(UPPER(e.FULL_NAME), UPPER(:search)) > 0
             OR INSTR(TO_CHAR(e.EMPLOYEE_NUMBER), :search) > 0)
      ORDER BY e.EMPLOYEE_NUMBER${
        search
          ? `
      FETCH FIRST ${EMPLOYEE_SEARCH_LIMIT} ROWS ONLY`
          : ''
      }`,
    { search: search || null, employeeNumber },
    { PERSON_ID: ID, EMPLOYEE_NUMBER: ID, JOB_ID: ID, ORGANIZATION_ID: ID },
  );
  return result.map((row) => ({
    personId: row.PERSON_ID,
    empNo: row.EMPLOYEE_NUMBER,
    fullName: row.FULL_NAME,
    startDate: row.START_DATE,
    jobId: row.JOB_ID,
    name: row.NAME,
    section: row.SECTION,
    division: row.DIV,
    divisionName: divisionName(row.DIV),
    organizationId: row.ORGANIZATION_ID,
    position: row.EMP_POSITION,
    empType: row.EMPLOYEE_TYPE,
  }));
}

export async function listManagers(connection) {
  const result = await rows(
    connection,
    `SELECT DISTINCT EMPLOYEE_NUMBER, FULL_NAME FROM XX_DIGI_EMP_MASTER
      WHERE SUPERVISOR_NAME IN (
        SELECT DISTINCT FULL_NAME FROM XX_DIGI_EMP_MASTER
         WHERE JOB_ID IN (300000002811134, 300000002699988, 300000002811331, 300000002811350, 300000002811380)
            OR EMPLOYEE_NUMBER IN (1153, 1770, 2387)) AND CURRENT_EMP_FLAG = 'Y'
     UNION ALL
     SELECT DISTINCT EMPLOYEE_NUMBER, FULL_NAME FROM XX_DIGI_EMP_MASTER
      WHERE CURRENT_EMP_FLAG = 'Y' AND JOB_ID IN (300000004332594, 300000002811134, 300000002699988,
                                                   300000002811331, 300000002811350, 300000002811380)
     UNION ALL
     SELECT DISTINCT EMPLOYEE_NUMBER, FULL_NAME FROM XX_DIGI_EMP_MASTER
      WHERE CURRENT_EMP_FLAG = 'Y' AND JOB_ID IN (
        SELECT DISTINCT JOB_ID FROM XX_DIGI_JOB_MASTER WHERE APPROVAL_AUTHORITY > 4 AND APPROVAL_AUTHORITY < 10)`,
    {},
    { EMPLOYEE_NUMBER: ID },
  );
  return result.map((row) => ({ empNo: row.EMPLOYEE_NUMBER, fullName: row.FULL_NAME }));
}

export async function findEmployee(connection, empNo) {
  return findEmployeeDetails(connection, empNo);
}

/** Whether the actor's current department (ORGANIZATION_ID) is the trained employee's. */
export async function isSameDepartment(connection, { actorEmployeeNumber, subjectEmployeeNumber }) {
  const result = await rows(
    connection,
    `SELECT 1 AS SAME
       FROM XX_DIGI_EMP_MASTER a
       JOIN XX_DIGI_EMP_MASTER s ON s.ORGANIZATION_ID = a.ORGANIZATION_ID
      WHERE a.EMPLOYEE_NUMBER = :actorEmployeeNumber
        AND a.CURRENT_EMP_FLAG = 'Y'
        AND s.EMPLOYEE_NUMBER = :subjectEmployeeNumber
      FETCH FIRST 1 ROWS ONLY`,
    { actorEmployeeNumber, subjectEmployeeNumber },
  );
  return result.length > 0;
}

export async function findActorName(connection, employeeNumber) {
  const [row] = await rows(
    connection,
    `SELECT FULL_NAME FROM XX_DIGI_EMP_MASTER
      WHERE EMPLOYEE_NUMBER = :employeeNumber AND CURRENT_EMP_FLAG = 'Y' FETCH FIRST 1 ROWS ONLY`,
    { employeeNumber },
  );
  return row?.FULL_NAME;
}
