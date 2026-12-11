import oracledb from 'oracledb';
import { countSets } from '../../../../database/conditionalCounts.js';
import { ORACLE_ID_COLUMN as ID, executeRows as rows } from '../../../../database/queryHelpers.js';
import { CRITERIA_COUNT, FALLBACK_CRITERIA } from './probationEvaluation.rules.js';

const headerIdFetch = Object.freeze({ HEADER_ID: ID });
const lineIdFetch = Object.freeze({ HEADER_ID: ID, LINE_ID: ID });

const mapHeader = (row) => ({
  headerId: row.HEADER_ID,
  uuid: row.UUID,
  formDate: row.FORM_DATE,
  employeeName: row.EMP_NAME,
  employeeNumber: row.EMP_NUMBER,
  empId: row.EMP_ID,
  grade: row.GRADE,
  evaluationPeriod: row.EVALUATION_PERIOD,
  formType: row.FORM_NAME,
  totalRating: row.TOTAL_RATING,
  comment: row.PREPARED_BY_CMNT,
  comments: row.APPROVED_BY_CMNT,
  jobTitle: row.JOB_T,
  department: row.DEPARTMENT,
  fromDate: row.FROM_DATE,
  toDate: row.TO_DATE,
  requestStatus: row.REQUEST_STATUS,
  createdAt: row.CREATED_AT,
  // "Prepared & Agreed by", saved from the signed-in user on create.
  preparedBy: row.USER_NAME,
});

const mapLine = (row) => ({
  lineId: row.LINE_ID,
  headerId: row.HEADER_ID,
  rating: row.RATING_LINE,
  param: row.PARAM_NAME,
  paramAr: row.PARAMA_NAME_AR,
});

// COMMENT is an Oracle reserved word, so `:comment` is not a valid bind name (ORA-01745).
const commentBinds = ({ comment, comments, ...rest }) => ({
  ...rest,
  preparedComment: comment,
  approvedComment: comments,
});

/**
 * Inserts the header and returns the HEADER_ID assigned by its identity column
 * (GENERATED ALWAYS), as a decimal string.
 */
export async function insertHeader(connection, header) {
  const result = await connection.execute(
    `INSERT INTO XXZP.XXZP_PAF_PROBATION_HEADER
       (UUID, FORM_DATE, EMP_ID, GRADE, EVALUATION_PERIOD, FORM_NAME, TOTAL_RATING,
        PREPARED_BY_CMNT, APPROVED_BY_CMNT, EMP_NAME, JOB_T, DEPARTMENT, EMP_NUMBER,
        FROM_DATE, TO_DATE, USER_NAME, USER_MAIL, REQUEST_STATUS, CREATED_AT, CREATED_BY)
     VALUES
       (:uuid, TO_DATE(:formDate, 'YYYY-MM-DD'), :empId, NVL(:grade, 0),
        NVL(:evaluationPeriod, '-'), NVL(:formType, '-'), NVL(:totalRating, 0),
        NVL(:preparedComment, '-'), NVL(:approvedComment, '-'), :employeeName, :jobTitle,
        :department, :employeeNumber, TO_DATE(:fromDate, 'YYYY-MM-DD'),
        TO_DATE(:toDate, 'YYYY-MM-DD'), :userName, :userMail, 'DRAFT', SYSDATE, :createdBy)
     RETURNING HEADER_ID INTO :headerId`,
    { ...commentBinds(header), headerId: { dir: oracledb.BIND_OUT, type: oracledb.STRING } },
  );
  return result.outBinds?.headerId?.[0] ?? null;
}

/** Inserts one line; LINE_ID is assigned by its identity column (GENERATED ALWAYS). */
export async function insertLine(connection, line) {
  await connection.execute(
    `INSERT INTO XXZP.XXZP_PAF_PROBATION_LINES
       (HEADER_ID, RATING_LINE, PARAM_NAME, PARAMA_NAME_AR)
     VALUES
       (:headerId, NVL(:rating, 0), :param, NVL(:paramAr, '-'))`,
    line,
  );
}

const HEADER_COLUMNS = `HEADER_ID, UUID, TO_CHAR(FORM_DATE, 'YYYY-MM-DD') AS FORM_DATE,
  EMP_ID, GRADE, EVALUATION_PERIOD, FORM_NAME, TOTAL_RATING, PREPARED_BY_CMNT,
  APPROVED_BY_CMNT, EMP_NAME, JOB_T, DEPARTMENT, EMP_NUMBER,
  TO_CHAR(FROM_DATE, 'YYYY-MM-DD') AS FROM_DATE,
  TO_CHAR(TO_DATE, 'YYYY-MM-DD') AS TO_DATE, REQUEST_STATUS,
  TO_CHAR(CREATED_AT, 'YYYY-MM-DD') AS CREATED_AT, USER_NAME`;

export async function findHeader(connection, headerId) {
  const [row] = await rows(
    connection,
    `SELECT ${HEADER_COLUMNS}
       FROM XXZP.XXZP_PAF_PROBATION_HEADER
      WHERE HEADER_ID = :headerId`,
    { headerId },
    headerIdFetch,
  );
  return row ? mapHeader(row) : null;
}

export async function listLines(connection, headerId) {
  const result = await rows(
    connection,
    `SELECT LINE_ID, HEADER_ID, RATING_LINE, PARAM_NAME, PARAMA_NAME_AR
       FROM XXZP.XXZP_PAF_PROBATION_LINES
      WHERE HEADER_ID = :headerId
      ORDER BY LINE_ID`,
    { headerId },
    lineIdFetch,
  );
  return result.map(mapLine);
}

/** Ownership, status and evaluated employee of one evaluation, for record-level access checks. */
/** `forUpdate` locks the header so a write sees the status a concurrent submit committed. */
export async function findAccessFacts(connection, headerId, { forUpdate = false } = {}) {
  const [row] = await rows(
    connection,
    `SELECT CREATED_BY, REQUEST_STATUS, EMP_NUMBER
       FROM XXZP.XXZP_PAF_PROBATION_HEADER
      WHERE HEADER_ID = :headerId${forUpdate ? ' FOR UPDATE' : ''}`,
    { headerId },
    { CREATED_BY: ID },
  );
  return row
    ? {
        createdBy: row.CREATED_BY,
        requestStatus: row.REQUEST_STATUS,
        employeeNumber: row.EMP_NUMBER,
      }
    : null;
}

/** The authenticated application user mapped to one current employee number. */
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

/** Whether the actor's current department (ORGANIZATION_ID) is the evaluated employee's. */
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

/**
 * The legacy edit save: the total and both comments; every other column keeps its value. Only an
 * editable (Draft/Rejected) evaluation is written: the status is part of the statement.
 */
export async function updateHeader(connection, header) {
  const result = await connection.execute(
    `UPDATE XXZP.XXZP_PAF_PROBATION_HEADER
        SET TOTAL_RATING = NVL(:totalRating, 0),
            PREPARED_BY_CMNT = NVL(:preparedComment, '-'),
            APPROVED_BY_CMNT = NVL(:approvedComment, '-'),
            UPDATED_AT = SYSDATE,
            UPDATED_BY = :updatedBy
      WHERE HEADER_ID = :headerId
        AND UPPER(REQUEST_STATUS) IN ('DRAFT', 'REJECTED')`,
    commentBinds(header),
  );
  return result.rowsAffected === 1;
}

/** V2 owns the decision; this handler keeps its outcome in the existing legacy status column. */
export async function setWorkflowStatus(connection, headerId, requestStatus) {
  const result = await connection.execute(
    `UPDATE XXZP.XXZP_PAF_PROBATION_HEADER
        SET REQUEST_STATUS = :requestStatus
      WHERE HEADER_ID = :headerId`,
    { requestStatus, headerId },
  );
  return result.rowsAffected === 1;
}

/** The legacy edit save of a line: its rating only. */
export async function updateLine(connection, line) {
  const result = await connection.execute(
    `UPDATE XXZP.XXZP_PAF_PROBATION_LINES
        SET RATING_LINE = NVL(:rating, 0)
      WHERE LINE_ID = :lineId AND HEADER_ID = :headerId`,
    line,
  );
  return result.rowsAffected === 1;
}

export async function deleteEvaluation(connection, headerId) {
  await connection.execute(
    `DELETE FROM XXZP.XXZP_PAF_PROBATION_LINES WHERE HEADER_ID = :headerId`,
    { headerId },
  );
  const result = await connection.execute(
    `DELETE FROM XXZP.XXZP_PAF_PROBATION_HEADER
      WHERE HEADER_ID = :headerId AND REQUEST_STATUS = 'DRAFT'`,
    { headerId },
  );
  return result.rowsAffected === 1;
}

const SORT_COLUMNS = Object.freeze({
  HEADER_ID: 'H.HEADER_ID',
  CREATED_AT: 'H.CREATED_AT',
  EMP_NAME: 'H.EMP_NAME',
  TOTAL_RATING: 'H.TOTAL_RATING',
});
const FILTERS = Object.freeze({
  search: () => `(UPPER(H.EMP_NAME) LIKE :search ESCAPE '\\'
                 OR UPPER(H.EMP_NUMBER) LIKE :search ESCAPE '\\'
                 OR UPPER(H.JOB_T) LIKE :search ESCAPE '\\'
                 OR UPPER(H.DEPARTMENT) LIKE :search ESCAPE '\\')`,
  requestStatus: () => 'H.REQUEST_STATUS = :requestStatus',
  formType: () => 'H.FORM_NAME = :formType',
  empNumber: () => 'H.EMP_NUMBER = :empNumber',
  department: () => 'UPPER(H.DEPARTMENT) = UPPER(:department)',
  dateFrom: () => "H.CREATED_AT >= TO_DATE(:dateFrom, 'YYYY-MM-DD')",
  dateTo: () => "H.CREATED_AT < TO_DATE(:dateTo, 'YYYY-MM-DD') + 1",
});
const LIST_COLUMNS = `H.HEADER_ID, TO_CHAR(H.FORM_DATE, 'YYYY-MM-DD') AS FORM_DATE,
  H.EMP_NAME, H.EMP_NUMBER, H.JOB_T, H.DEPARTMENT, H.FORM_NAME,
  H.TOTAL_RATING, H.REQUEST_STATUS, TO_CHAR(H.CREATED_AT, 'YYYY-MM-DD') AS CREATED_AT,
  H.CREATED_BY,
  (SELECT MAX(W.TO_USER)
     FROM XXPHP_WORKFLOW W
    WHERE W.MSG_TYPE = 'EPRBF'
      AND W.USER_KEY = TO_CHAR(H.HEADER_ID)
      AND W.STATUS = 'Open'
      AND W.TYPE_PARAM IS NULL) AS PENDING_AT`;
const mapListItem = (row) => ({
  headerId: row.HEADER_ID,
  formDate: row.FORM_DATE,
  employeeName: row.EMP_NAME,
  employeeNumber: row.EMP_NUMBER,
  jobTitle: row.JOB_T,
  department: row.DEPARTMENT,
  formType: row.FORM_NAME,
  totalRating: row.TOTAL_RATING,
  requestStatus: row.REQUEST_STATUS,
  createdAt: row.CREATED_AT,
  createdBy: row.CREATED_BY,
  // The legacy report's Pending At: the open step of the CI3 workflow (XXPHP_WORKFLOW, EPRBF).
  pendingAt: row.PENDING_AT ?? null,
});

// The list's filter predicates (and their binds), shared by the list and the counts.
function filterConditions(filters, binds) {
  const conditions = [];
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null || value === '') continue;
    if (!FILTERS[key]) throw new Error(`Unsupported filter ${key}`);
    conditions.push(FILTERS[key](value));
    binds[key] = value;
  }
  return conditions;
}

/**
 * The list total of each filter set (as `listEvaluations` would report it) in one statement, for the
 * recruitment dashboard. `createdBy` as in `listEvaluations`.
 */
export async function countEvaluations(connection, { queries, createdBy, legacyCreatedBy }) {
  const scoped = createdBy !== undefined && createdBy !== null;
  return countSets((sql, binds) => rows(connection, sql, binds), {
    from: 'FROM XXZP.XXZP_PAF_PROBATION_HEADER H',
    where: scoped ? ['(H.CREATED_BY = :createdBy OR H.CREATED_BY = :legacyCreatedBy)'] : [],
    binds: scoped ? { createdBy, legacyCreatedBy: legacyCreatedBy ?? createdBy } : {},
    sets: queries.map((filters) => {
      const binds = {};
      return { conditions: filterConditions(filters, binds), binds };
    }),
  });
}

export async function listEvaluations(
  connection,
  { limit, offset, filters = {}, createdBy, legacyCreatedBy, sortBy, sortDir },
) {
  const binds = {};
  const conditions = ['1 = 1', ...filterConditions(filters, binds)];
  if (createdBy !== undefined && createdBy !== null) {
    conditions.push('(H.CREATED_BY = :createdBy OR H.CREATED_BY = :legacyCreatedBy)');
    binds.createdBy = createdBy;
    binds.legacyCreatedBy = legacyCreatedBy ?? createdBy;
  }
  const where = `WHERE ${conditions.join(' AND ')}`;
  const column = SORT_COLUMNS[sortBy];
  if (!column) throw new Error(`Unsupported sort ${sortBy}`);
  const direction = sortDir === 'asc' ? 'ASC' : 'DESC';
  const [{ TOTAL: total }] = await rows(
    connection,
    `SELECT COUNT(*) AS TOTAL FROM XXZP.XXZP_PAF_PROBATION_HEADER H ${where}`,
    binds,
  );
  const result = await rows(
    connection,
    `SELECT ${LIST_COLUMNS}
       FROM XXZP.XXZP_PAF_PROBATION_HEADER H
       ${where}
      ORDER BY ${column} ${direction}, H.HEADER_ID
      OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY`,
    { ...binds, offset, limit },
    { HEADER_ID: ID, CREATED_BY: ID },
  );
  return { total: Number(total), items: result.map(mapListItem) };
}

export async function isHrUser(connection, employeeNumber) {
  const result = await rows(
    connection,
    `SELECT MEANING
       FROM XX_DIGI_LOOKUP_VALUES
      WHERE LOOKUP_TYPE = 'XXZP_HR'
        AND MEANING = :employeeNumber
      FETCH FIRST 1 ROWS ONLY`,
    { employeeNumber },
  );
  return result.length > 0;
}

/**
 * The actor's reporting hierarchy, exactly as the legacy probation form's getEmp(): the same
 * employee eligibility flags, the same START WITH / CONNECT BY, and the same duplicate-year
 * guard against XXZP.XXZPI_HR_PAF_HEADER_TAB (the PAF table the legacy employee dropdown reads).
 * Reading the PA table here instead hid every employee who already has this year's annual
 * appraisal, leaving the picker empty ("No match") even though the legacy form offered them.
 * The PAF table still exists (TEST holds 2017–2022) so this keeps the legacy result set.
 *
 * The actor is found by EMPLOYEE_NUMBER: XX_DIGI_EMP_MASTER.USER_ID holds the legacy EBS user ID,
 * not this application's user ID. `search` (optional) matches the name or employee number.
 */
export const EMPLOYEE_SEARCH_LIMIT = 50;

const HIERARCHY = `
         SELECT LEVEL AS HIERARCHY_LEVEL, OT.USER_ID, OT.EMPLOYEE_NUMBER, OT.FULL_NAME
           FROM XX_DIGI_EMP_MASTER OT
          WHERE OT.SYSTEM_PERSON_TYPE IN ('EMP', 'EMP_APL')
            AND OT.ASSIGNMENT_STATUS_TYPE_ID = '1'
            AND OT.CURRENT_EMP_FLAG = 'Y'
            AND LEVEL != 1
            AND NOT EXISTS (
              SELECT 1 FROM XXZP.XXZPI_HR_PAF_HEADER_TAB HD
               WHERE HD.EMPLOYEE_NUMBER = OT.EMPLOYEE_NUMBER
                 AND HD.YEAR = TO_CHAR(SYSDATE, 'YYYY')
                 AND HD.STATUS <> 'Rejected'
            )
          START WITH OT.FULL_NAME = (
            SELECT MAX(FULL_NAME) FROM XX_DIGI_EMP_MASTER
             WHERE EMPLOYEE_NUMBER = :employeeNumber AND CURRENT_EMP_FLAG = 'Y'
          )
          CONNECT BY NOCYCLE PRIOR OT.FULL_NAME = OT.SUPERVISOR_NAME`;

const mapEmployee = (row) => ({
  hierarchyLevel: row.HIERARCHY_LEVEL,
  userId: row.USER_ID,
  employeeNumber: row.EMPLOYEE_NUMBER,
  fullName: row.FULL_NAME,
});

export async function listEmployees(connection, { employeeNumber, search = '' }) {
  const result = await rows(
    connection,
    `SELECT MIN(HIERARCHY_LEVEL) AS HIERARCHY_LEVEL, USER_ID, EMPLOYEE_NUMBER, FULL_NAME
       FROM (${HIERARCHY}
       )
      WHERE :search IS NULL
         OR INSTR(UPPER(FULL_NAME), UPPER(:search)) > 0
         OR INSTR(EMPLOYEE_NUMBER, :search) > 0
      GROUP BY USER_ID, EMPLOYEE_NUMBER, FULL_NAME
      ORDER BY FULL_NAME
      FETCH FIRST ${EMPLOYEE_SEARCH_LIMIT} ROWS ONLY`,
    { employeeNumber, search: search || null },
    { USER_ID: ID, EMPLOYEE_NUMBER: ID },
  );
  return result.map(mapEmployee);
}

/**
 * New hires of the actor's hierarchy (joined in the last 12 months) with no live probation
 * evaluation, with the offer's probationary period when the orientation was started from an
 * employment offer (20261210_new_hire_journey). The service computes and filters the due date.
 */
// The probationary period of the offer linked to the employee's latest non-cancelled
// orientation (one value, never MAX over free text across old schedules).
const LATEST_OFFER_PERIOD = (employeeNumberSql) => `
              SELECT OL.PROBATIONARY_PERIOD
                FROM XXZP.XXZP_NEW_HIRETRAIN_PROD_HDR_T OH
                JOIN XXZP.XXZP_EMPLOYMENT_OFFER_LINES_T OL ON OL.HEADER_ID = OH.OFFER_HEADER_ID
               WHERE OH.EMPLOYEE_NUMBER = ${employeeNumberSql}
                 AND UPPER(NVL(OH.STATUS, 'Draft')) <> 'CANCELLED'
               ORDER BY OH.HEADER_ID DESC, OL.OFFER_LINE_ID DESC
               FETCH FIRST 1 ROWS ONLY`;

export async function listProbationCandidates(connection, { employeeNumber }) {
  const result = await rows(
    connection,
    `SELECT H.EMPLOYEE_NUMBER, H.FULL_NAME, TO_CHAR(E.JOINING_DATE, 'YYYY-MM-DD') AS JOINING_DATE,
            E.JOB_TITLE, E.DEPARTMENT,
            (${LATEST_OFFER_PERIOD('H.EMPLOYEE_NUMBER')}) AS PROBATIONARY_PERIOD
       FROM (SELECT DISTINCT EMPLOYEE_NUMBER, FULL_NAME FROM (${HIERARCHY}
       )) H
       JOIN XX_DIGI_EMP_MASTER E
         ON E.EMPLOYEE_NUMBER = H.EMPLOYEE_NUMBER AND E.CURRENT_EMP_FLAG = 'Y'
      WHERE E.JOINING_DATE >= ADD_MONTHS(TRUNC(SYSDATE), -12)
        AND NOT EXISTS (
          SELECT 1 FROM XXZP.XXZP_PAF_PROBATION_HEADER P
           WHERE TO_CHAR(P.EMP_NUMBER) = TO_CHAR(H.EMPLOYEE_NUMBER)
             AND UPPER(NVL(P.REQUEST_STATUS, 'DRAFT')) <> 'REJECTED'
        )
      ORDER BY E.JOINING_DATE ASC
      FETCH FIRST 200 ROWS ONLY`,
    { employeeNumber },
    { EMPLOYEE_NUMBER: ID },
  );
  return result.map((row) => ({
    employeeNumber: row.EMPLOYEE_NUMBER,
    fullName: row.FULL_NAME,
    joiningDate: row.JOINING_DATE,
    jobTitle: row.JOB_TITLE,
    department: row.DEPARTMENT,
    probationaryPeriod: row.PROBATIONARY_PERIOD ?? null,
  }));
}

/** The offer's probationary period for one employee (via the linked orientation), or null. */
export async function findProbationaryPeriod(connection, employeeNumber) {
  const [row] = await rows(
    connection,
    `SELECT (${LATEST_OFFER_PERIOD(':employeeNumber')}) AS PROBATIONARY_PERIOD FROM DUAL`,
    { employeeNumber },
  );
  return row?.PROBATIONARY_PERIOD ?? null;
}

/**
 * One employee of the actor's list above, by employee number or by full name (the legacy key of the
 * employee select), or null: the legacy form offers no one else.
 */
export async function findHierarchyEmployee(
  connection,
  { employeeNumber, subjectNumber = null, subjectName = null },
) {
  const [row] = await rows(
    connection,
    `SELECT MIN(HIERARCHY_LEVEL) AS HIERARCHY_LEVEL, USER_ID, EMPLOYEE_NUMBER, FULL_NAME
       FROM (${HIERARCHY}
       )
      WHERE (:subjectNumber IS NOT NULL AND EMPLOYEE_NUMBER = :subjectNumber)
         OR (:subjectName IS NOT NULL AND FULL_NAME = :subjectName)
      GROUP BY USER_ID, EMPLOYEE_NUMBER, FULL_NAME
      ORDER BY FULL_NAME
      FETCH FIRST 1 ROWS ONLY`,
    { employeeNumber, subjectNumber, subjectName },
    { USER_ID: ID, EMPLOYEE_NUMBER: ID },
  );
  return row ? mapEmployee(row) : null;
}

/**
 * The criteria of a form type. Legacy rendered them from assets/prf-new.js, which is not in the
 * repository, and copied each one into PARAM_NAME / PARAMA_NAME_AR of every saved evaluation. They
 * are read from the latest evaluation of that type holding the full set (20 named criteria), in
 * line order. Empty when no such evaluation exists.
 */
export async function findCriteria(connection, formType) {
  const result = await rows(
    connection,
    `SELECT L.PARAM_NAME, L.PARAMA_NAME_AR
       FROM XXZP.XXZP_PAF_PROBATION_LINES L
      WHERE L.HEADER_ID = (
              SELECT MAX(H.HEADER_ID)
                FROM XXZP.XXZP_PAF_PROBATION_HEADER H
               WHERE H.FORM_NAME = :formType
                 AND (SELECT COUNT(*)
                        FROM XXZP.XXZP_PAF_PROBATION_LINES X
                       WHERE X.HEADER_ID = H.HEADER_ID
                         AND NVL(TRIM(X.PARAM_NAME), '-') <> '-') = :count
                 AND (SELECT COUNT(*)
                        FROM XXZP.XXZP_PAF_PROBATION_LINES X
                       WHERE X.HEADER_ID = H.HEADER_ID) = :count)
      ORDER BY L.LINE_ID`,
    { formType, count: CRITERIA_COUNT },
  );
  // No saved evaluation holds the full named set yet (the legacy JS list is missing):
  // use the standard PAF criteria so the Evaluation step still shows its 20 rows.
  return result.length > 0
    ? result.map((row) => ({
        param: row.PARAM_NAME,
        paramAr: row.PARAMA_NAME_AR === '-' ? null : row.PARAMA_NAME_AR,
      }))
    : FALLBACK_CRITERIA.map((criterion) => ({ ...criterion }));
}

/** The signed-in user's own record ("Prepared by"), by their employee number. */
export async function findRequestor(connection, employeeNumber) {
  const [row] = await rows(
    connection,
    `SELECT FULL_NAME, EMAIL_ADDRESS, EMPLOYEE_NUMBER
       FROM XX_DIGI_EMP_MASTER
      WHERE EMPLOYEE_NUMBER = :employeeNumber AND CURRENT_EMP_FLAG = 'Y'
      FETCH FIRST 1 ROWS ONLY`,
    { employeeNumber },
  );
  return row
    ? {
        fullName: row.FULL_NAME,
        emailAddress: row.EMAIL_ADDRESS,
        employeeNumber: row.EMPLOYEE_NUMBER,
      }
    : null;
}

export async function findEmployeeDetails(connection, { empName, employeeNumber }) {
  const [ids] = await rows(
    connection,
    `SELECT PERSON_ID, EMPLOYEE_NUMBER
       FROM XX_DIGI_EMP_MASTER
      WHERE FULL_NAME = :empName AND CURRENT_EMP_FLAG = 'Y'`,
    { empName },
    { PERSON_ID: ID },
  );
  if (!ids) return null;
  const [hire] = await rows(
    connection,
    // A date-only string: a JS Date would be serialised in UTC and shift by the server offset.
    `SELECT TO_CHAR(JOINING_DATE, 'YYYY-MM-DD') AS START_DATE
       FROM XX_DIGI_EMP_MASTER
      WHERE PERSON_ID = :personId AND CURRENT_EMP_FLAG = 'Y'`,
    { personId: ids.PERSON_ID },
  );
  const [job] = await rows(
    connection,
    `SELECT JOB_TITLE AS NAME, JOB_ID
       FROM XX_DIGI_EMP_MASTER
      WHERE PERSON_ID = :personId AND CURRENT_EMP_FLAG = 'Y'`,
    { personId: ids.PERSON_ID },
    { JOB_ID: ID },
  );
  const [department] = await rows(
    connection,
    `SELECT ORGANIZATION_ID, ORGANIZATION_NAME AS NAME
       FROM XX_DIGI_EMP_MASTER
      WHERE PERSON_ID = :personId AND CURRENT_EMP_FLAG = 'Y'`,
    { personId: ids.PERSON_ID },
    { ORGANIZATION_ID: ID },
  );
  const [supervisor] = await rows(
    connection,
    // The appraiser: the signed-in user, by employee number.
    `SELECT FULL_NAME, PERSON_ID
       FROM XX_DIGI_EMP_MASTER
      WHERE EMPLOYEE_NUMBER = :employeeNumber AND CURRENT_EMP_FLAG = 'Y'
      FETCH FIRST 1 ROWS ONLY`,
    { employeeNumber },
    { PERSON_ID: ID },
  );
  const [position] = job
    ? await rows(
        connection,
        `SELECT TRUNC((SYSDATE - MIN(PAAF_EFFECTIVE_START_DATE)) / 365) AS YEARS_IN_POSITION
           FROM XX_DIGI_EMP_MASTER
          WHERE PERSON_ID = :personId AND JOB_ID = :jobId`,
        { personId: ids.PERSON_ID, jobId: job.JOB_ID },
      )
    : [];
  return {
    ids: { personId: ids.PERSON_ID, employeeNumber: ids.EMPLOYEE_NUMBER },
    hire: { startDate: hire?.START_DATE ?? null },
    job: { name: job?.NAME ?? null, jobId: job?.JOB_ID ?? null },
    dept: {
      organizationId: department?.ORGANIZATION_ID ?? null,
      name: department?.NAME ?? null,
    },
    sup: supervisor ? { fullName: supervisor.FULL_NAME, personId: supervisor.PERSON_ID } : null,
    pos_year_detail: { year: position?.YEARS_IN_POSITION ?? null },
  };
}
