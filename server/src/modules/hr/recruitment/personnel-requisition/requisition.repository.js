import oracledb from 'oracledb';
import { countSets } from '../../../../database/conditionalCounts.js';
import { ORACLE_ID_COLUMN as ID, executeRows as rows } from '../../../../database/queryHelpers.js';
import { hasHrLookupTag } from '../../shared/hrAccess.repository.js';

/*
 * Personal Requisition Form SQL (README_personal_requisition_form.md §3–§8). Values are always
 * bound; sort columns and filter fragments come only from the fixed maps below. IDs
 * (NUMBER(19,0)) are read and bound as strings. Business dates are bound as legacy 'DD-Mon-YY'
 * strings and matched with TO_DATE, as the approved SQL specifies; filter dates are ISO
 * 'YYYY-MM-DD'. ATTRIBUTE14/15 are VARCHAR2 already holding 'DD-Mon-YY', so they are read raw.
 * `TO_CHAR(SYSDATE,'DD-Mon-YY')` plays the README's PHP-supplied :today (same clock as
 * SYSDATE audit columns). Every statement runs on the connection the service passes in —
 * repositories never commit or roll back. No workflow table (XXPHP_WORKFLOW, XX_REQ_WF_REC) is
 * read or written here (README §11).
 */

const HEADER_ID_FETCH = { REQUISITION_ID: ID, CREATED_BY: ID, REQUESTED_BY: ID };

const TODAY = "TO_CHAR(SYSDATE, 'DD-Mon-YY')";

const HEADER_COLUMNS = `
  REQUISITION_ID, REQUISITION_NUMBER, REQUISITION_STATUS, REQUESTED_BY, REQUESTER_NAME,
  REQUEST_DATE, JOB_ID, JOB_NAME, DEPT_ID, DEPT_NAME, DATE_NEEDED, REASON_OF_REQ,
  REPLACEMENT_FOR, REASON, BUDGETED, BUDGETED_SAL,
  HIGH_SCHOOL, DIPLOMA, HIGHER_DIPLOMA, DEGREE, MASTER_DEGREE,
  GCC_EXP, WORK_EXP, SKILLS, OTHER, REMARK, TOTAL_PACKAGE,
  HIRING_CASE_ID, REQUISITION_TYPE, HEADCOUNT, EMPLOYMENT_TYPE, JOB_GRADE,
  WORK_LOCATION, SALARY_MIN, SALARY_MAX, SAUDIZATION_REQUIRED, SAUDIZATION_JUSTIFICATION,
  ATTRIBUTE1, ATTRIBUTE14, ATTRIBUTE15`;

const mapHeader = (row) => ({
  requisitionId: row.REQUISITION_ID,
  requisitionNumber: row.REQUISITION_NUMBER,
  requisitionStatus: row.REQUISITION_STATUS,
  requestedBy: row.REQUESTED_BY,
  requesterName: row.REQUESTER_NAME,
  requestDate: row.REQUEST_DATE,
  jobId: row.JOB_ID,
  jobName: row.JOB_NAME,
  deptId: row.DEPT_ID,
  deptName: row.DEPT_NAME,
  dateNeeded: row.DATE_NEEDED,
  reasonOfReq: row.REASON_OF_REQ,
  replacementFor: row.REPLACEMENT_FOR,
  reason: row.REASON,
  budgeted: row.BUDGETED,
  budgetedSal: row.BUDGETED_SAL,
  highSchool: row.HIGH_SCHOOL,
  diploma: row.DIPLOMA,
  higherDiploma: row.HIGHER_DIPLOMA,
  degree: row.DEGREE,
  masterDegree: row.MASTER_DEGREE,
  gccExp: row.GCC_EXP,
  workExp: row.WORK_EXP,
  skills: row.SKILLS,
  other: row.OTHER,
  remark: row.REMARK,
  totalPackage: row.TOTAL_PACKAGE,
  hiringCaseId: row.HIRING_CASE_ID,
  requisitionType: row.REQUISITION_TYPE,
  headcount: row.HEADCOUNT,
  employmentType: row.EMPLOYMENT_TYPE,
  jobGrade: row.JOB_GRADE,
  workLocation: row.WORK_LOCATION,
  salaryMin: row.SALARY_MIN,
  salaryMax: row.SALARY_MAX,
  saudizationRequired: row.SAUDIZATION_REQUIRED,
  saudizationJustification: row.SAUDIZATION_JUSTIFICATION,
  ticketStatus: row.ATTRIBUTE1 ?? 'Open',
  acceptedDate: row.ATTRIBUTE14,
  closedDate: row.ATTRIBUTE15,
  createdBy: row.CREATED_BY,
  createdAt: row.CREATION_DATE,
  updatedBy: row.LAST_UPDATED_BY,
  updatedAt: row.LAST_UPDATE_DATE,
});

// --- Key generation & insert (README §3) --------------------------------------------------------

const OUT_ID = { dir: oracledb.BIND_OUT, type: oracledb.STRING };

/**
 * Inserts the header and returns the REQUISITION_ID the identity column assigned (RETURNING INTO;
 * no MAX-based key, so concurrent creates cannot clash). REQUISITION_NUMBER is filled from that ID
 * by setRequisitionNumber in the same transaction. IDs step by 1 (audit §10.4), not the legacy 20.
 */
export async function insertHeader(connection, h) {
  const result = await connection.execute(
    `INSERT INTO XXZPI_PER_REQUISITIONS_ALL
       (${HEADER_COLUMNS.replace('REQUISITION_ID, REQUISITION_NUMBER, ', '')}, CREATION_DATE, CREATED_BY)
     VALUES
       ('Draft', :requestedBy, :requesterName,
        TO_DATE(:requestDate, 'DD-Mon-YY'), :jobId, :jobName, :deptId, :deptName,
        TO_DATE(:dateNeeded, 'DD-Mon-YY'), :reasonOfReq,
        :replacementFor, :reason, NVL(:budgeted, 'N'), NVL(:budgetedSal, 0),
        NVL(:highSchool, 'N'), NVL(:diploma, 'N'), NVL(:higherDiploma, 'N'),
        NVL(:degree, 'N'), NVL(:masterDegree, 'N'),
        NVL(:gccExp, '0 - 2'), NVL(:workExp, '0 - 2'),
        :skills, :other, :remark, :totalPackage,
        NULL, :requisitionType, :headcount, :employmentType, :jobGrade,
        :workLocation, :salaryMin, :salaryMax, :saudizationRequired, :saudizationJustification,
        NVL(:ticketStatus, 'Open'), NULL, NULL,
        SYSDATE, :createdBy)
     RETURNING REQUISITION_ID INTO :reqId`,
    { ...h, reqId: OUT_ID },
  );
  return result.outBinds.reqId[0];
}

/** README §3.1: REQUISITION_NUMBER is the same value as REQUISITION_ID. */
export async function setRequisitionNumber(connection, requisitionId) {
  await connection.execute(
    `UPDATE XXZPI_PER_REQUISITIONS_ALL
        SET REQUISITION_NUMBER = TO_CHAR(REQUISITION_ID),
            HIRING_CASE_ID = 'REQ-' || TO_CHAR(REQUISITION_ID)
      WHERE REQUISITION_ID = :requisitionId`,
    { requisitionId },
  );
}

// --- Read one (README §4) -----------------------------------------------------------------------

// Single-row read (README §4.1): the same projection with the DATE columns in stored form.
const READ_COLUMNS = HEADER_COLUMNS.replace(
  'REQUEST_DATE',
  "TO_CHAR(REQUEST_DATE, 'DD-Mon-YY') AS REQUEST_DATE",
).replace('DATE_NEEDED', "TO_CHAR(DATE_NEEDED, 'DD-Mon-YY') AS DATE_NEEDED");

export async function findHeader(connection, requisitionId, { forUpdate = false } = {}) {
  const [row] = await rows(
    connection,
    `SELECT ${READ_COLUMNS},
            CREATED_BY, TO_CHAR(CREATION_DATE, 'DD-Mon-YY') AS CREATION_DATE,
            LAST_UPDATED_BY, LAST_UPDATE_DATE
       FROM XXZPI_PER_REQUISITIONS_ALL
      WHERE REQUISITION_ID = :requisitionId${forUpdate ? ' FOR UPDATE' : ''}`,
    { requisitionId },
    { ...HEADER_ID_FETCH, LAST_UPDATED_BY: ID },
  );
  return row ? mapHeader(row) : null;
}

// --- Update (README §5.1) -----------------------------------------------------------------------

// Fixed SET fragments; only which of them run and their bound values come from the request.
const UPDATABLE = Object.freeze({
  jobId: 'JOB_ID = :jobId',
  jobName: 'JOB_NAME = :jobName',
  deptId: 'DEPT_ID = :deptId',
  deptName: 'DEPT_NAME = :deptName',
  dateNeeded: "DATE_NEEDED = TO_DATE(:dateNeeded, 'DD-Mon-YY')",
  reasonOfReq: 'REASON_OF_REQ = :reasonOfReq',
  replacementFor: 'REPLACEMENT_FOR = :replacementFor',
  reason: 'REASON = :reason',
  budgeted: "BUDGETED = NVL(:budgeted, 'N')",
  budgetedSal: 'BUDGETED_SAL = NVL(:budgetedSal, 0)',
  highSchool: "HIGH_SCHOOL = NVL(:highSchool, 'N')",
  diploma: "DIPLOMA = NVL(:diploma, 'N')",
  higherDiploma: "HIGHER_DIPLOMA = NVL(:higherDiploma, 'N')",
  degree: "DEGREE = NVL(:degree, 'N')",
  masterDegree: "MASTER_DEGREE = NVL(:masterDegree, 'N')",
  gccExp: "GCC_EXP = NVL(:gccExp, '0 - 2')",
  workExp: "WORK_EXP = NVL(:workExp, '0 - 2')",
  skills: 'SKILLS = :skills',
  other: 'OTHER = :other',
  remark: 'REMARK = :remark',
  totalPackage: 'TOTAL_PACKAGE = :totalPackage',
  requisitionType: 'REQUISITION_TYPE = :requisitionType',
  headcount: 'HEADCOUNT = :headcount',
  employmentType: 'EMPLOYMENT_TYPE = :employmentType',
  jobGrade: 'JOB_GRADE = :jobGrade',
  workLocation: 'WORK_LOCATION = :workLocation',
  salaryMin: 'SALARY_MIN = :salaryMin',
  salaryMax: 'SALARY_MAX = :salaryMax',
  saudizationRequired: 'SAUDIZATION_REQUIRED = :saudizationRequired',
  saudizationJustification: 'SAUDIZATION_JUSTIFICATION = :saudizationJustification',
});

/*
 * Recruitment status is HR-owned and independent of approval. Acceptance dates are written
 * only by the offer acceptance transaction. Re-saving status never replaces either date.
 */
const TICKET_SET = `
    ATTRIBUTE1 = :ticketStatus,
    ATTRIBUTE15 = CASE WHEN :ticketStatus = 'Close' THEN NVL(ATTRIBUTE15, ${TODAY})
                       ELSE ATTRIBUTE15 END`;

/**
 * Updates the header columns present in `values` plus the audit trio. `ticket` is
 * `{ ticketStatus }` when the HR caller sent ticketStatus, else null
 * (the ATTRIBUTE1/14/15 group is then left untouched). REQUISITION_STATUS, REQUEST_DATE,
 * REQUESTER_NAME, REQUESTED_BY and REQUISITION_NUMBER are never in the SET list (README §5.1).
 */
/**
 * `formEdit` (a form save, by anyone) also requires the stored status to still allow it (not
 * Inprocess/Approved), so a submit committed in between cannot be overwritten. HR recruitment
 * actions on Approved requests (ticket status) are not form edits and pass `formEdit: false`.
 */
export async function updateHeader(
  connection,
  { requisitionId, values, ticket, updatedBy, formEdit = false },
) {
  const sets = [];
  const binds = { requisitionId, updatedBy };
  for (const [key, fragment] of Object.entries(UPDATABLE)) {
    if (!(key in values)) continue;
    sets.push(fragment);
    binds[key] = values[key];
  }
  if (ticket) {
    sets.push(TICKET_SET.trim());
    binds.ticketStatus = ticket.ticketStatus;
  }
  const result = await connection.execute(
    `UPDATE XXZPI_PER_REQUISITIONS_ALL
        SET ${sets.join(',\n            ')},
            LAST_UPDATE_DATE = SYSDATE,
            LAST_UPDATED_BY = :updatedBy,
            LAST_UPDATE_LOGIN = :updatedBy
      WHERE REQUISITION_ID = :requisitionId${
        formEdit
          ? `
        AND (REQUISITION_STATUS IS NULL OR REQUISITION_STATUS NOT IN ('Inprocess', 'Approved'))`
          : ''
      }`,
    binds,
  );
  return result.rowsAffected > 0;
}

// --- Attachments (README §1.2, §6) --------------------------------------------------------------

/** One attachment row; HEADER_ID comes from the identity column and is returned (RETURNING INTO). */
export async function insertAttachment(connection, { requisitionId, fileName }) {
  const result = await connection.execute(
    `INSERT INTO xxzp_all_attachments
       (FORM_HEADER_ID, FORM_NAME, FILE_NAME, ATTACHED_ON)
     VALUES
       (:requisitionId, 'Requisition', :fileName, SYSDATE)
     RETURNING HEADER_ID INTO :attachmentId`,
    { requisitionId, fileName, attachmentId: OUT_ID },
  );
  return result.outBinds.attachmentId[0];
}

const ATTACHMENT_FETCH = { HEADER_ID: ID, FORM_HEADER_ID: ID };

const mapAttachment = (row) => ({
  attachmentId: row.HEADER_ID,
  fileName: row.FILE_NAME,
  attachedOn: row.ATTACHED_ON,
});

export async function listAttachments(connection, requisitionId) {
  const result = await rows(
    connection,
    `SELECT HEADER_ID, FORM_HEADER_ID, FORM_NAME, FILE_NAME,
            TO_CHAR(ATTACHED_ON, 'DD-Mon-YYYY') AS ATTACHED_ON
       FROM xxzp_all_attachments
      WHERE FORM_HEADER_ID = :requisitionId AND FORM_NAME = 'Requisition'
      ORDER BY HEADER_ID`,
    { requisitionId },
    ATTACHMENT_FETCH,
  );
  return result.map(mapAttachment);
}

/** One attachment row scoped to its requisition; used before removing the physical file. */
export async function findAttachment(connection, { requisitionId, attachmentId }) {
  const [row] = await rows(
    connection,
    `SELECT HEADER_ID, FORM_HEADER_ID, FILE_NAME
       FROM xxzp_all_attachments
      WHERE HEADER_ID = :attachmentId
        AND FORM_HEADER_ID = :requisitionId
        AND FORM_NAME = 'Requisition'`,
    { attachmentId, requisitionId },
    ATTACHMENT_FETCH,
  );
  return row ? mapAttachment(row) : null;
}

export async function deleteAttachment(connection, { requisitionId, attachmentId }) {
  const result = await connection.execute(
    `DELETE FROM xxzp_all_attachments
      WHERE HEADER_ID = :attachmentId
        AND FORM_HEADER_ID = :requisitionId
        AND FORM_NAME = 'Requisition'`,
    { attachmentId, requisitionId },
  );
  return result.rowsAffected > 0;
}

export async function deleteAttachmentsByHeader(connection, requisitionId) {
  const result = await connection.execute(
    `DELETE FROM xxzp_all_attachments
      WHERE FORM_HEADER_ID = :requisitionId AND FORM_NAME = 'Requisition'`,
    { requisitionId },
  );
  return result.rowsAffected;
}

/** Deletes a Draft requisition only (the status is part of the statement, not just checked first). */
export async function deleteHeader(connection, requisitionId) {
  const result = await connection.execute(
    `DELETE FROM XXZPI_PER_REQUISITIONS_ALL
      WHERE REQUISITION_ID = :requisitionId AND REQUISITION_STATUS = 'Draft'`,
    { requisitionId },
  );
  return result.rowsAffected > 0;
}

/** Interview references (README §6 guard): ATTRIBUTE4 of the interview header holds the number. */
export async function countInterviewReferences(connection, requisitionNumber) {
  const [row] = await rows(
    connection,
    `SELECT COUNT(*) AS CNT
       FROM XXZP.XXZP_INTERVW_ASSESMNT_HEADER_T
      WHERE ATTRIBUTE4 = :requisitionNumber`,
    { requisitionNumber },
  );
  return Number(row.CNT);
}

// --- Listing (README §7) ------------------------------------------------------------------------

const SORT_COLUMNS = Object.freeze({
  requisitionId: 'REQUISITION_ID',
  requestDate: 'REQUEST_DATE',
  dateNeeded: 'DATE_NEEDED',
  requesterName: 'REQUESTER_NAME',
  creationDate: 'CREATION_DATE',
});

// Fixed fragments; only their values come from the validated request.
const FILTERS = Object.freeze({
  requisitionStatus: () => 'REQUISITION_STATUS = :requisitionStatus',
  ticketStatus: () => "NVL(ATTRIBUTE1, 'Open') = :ticketStatus",
  requisitionId: () => 'TO_CHAR(REQUISITION_ID) = :requisitionId',
  requesterName: () => "UPPER(REQUESTER_NAME) LIKE '%'||UPPER(:requesterName)||'%'",
  jobName: () => "UPPER(JOB_NAME) LIKE '%'||UPPER(:jobName)||'%'",
  deptName: () => "UPPER(DEPT_NAME) LIKE '%'||UPPER(:deptName)||'%'",
  reasonOfReq: () => 'REASON_OF_REQ = :reasonOfReq',
  requisitionType: () => 'REQUISITION_TYPE = :requisitionType',
  workLocation: () => 'WORK_LOCATION = :workLocation',
  saudizationRequired: () => 'SAUDIZATION_REQUIRED = :saudizationRequired',
  dateFrom: () => "REQUEST_DATE >= TO_DATE(:dateFrom, 'YYYY-MM-DD')",
  dateTo: () => "REQUEST_DATE < TO_DATE(:dateTo, 'YYYY-MM-DD') + 1",
  search: () => `(UPPER(REQUESTER_NAME) LIKE :search ESCAPE '\\'
                 OR UPPER(JOB_NAME)       LIKE :search ESCAPE '\\'
                 OR UPPER(DEPT_NAME)      LIKE :search ESCAPE '\\'
                 OR UPPER(REQUISITION_NUMBER) LIKE :search ESCAPE '\\')`,
  createdBy: () => 'CREATED_BY = :createdBy',
});

/*
 * §7.4 scope: the actor's recursively supervised employees. The semi-join over the CTE returns
 * no rows on an empty hierarchy — avoiding the legacy empty `IN ()` bug. USER_ID is compared
 * directly (both sides are the employee-master identifier).
 */
// The explicit column alias list is mandatory for a recursive (self-referencing) subquery in
// Oracle: without it the database rejects the statement with ORA-32039.
// The hierarchy is joined on names, so a self-supervisor or two same-named people in a loop form
// a cycle. Without the CYCLE clause Oracle raises ORA-32044 and every list, count and detail call
// of everyone above that loop fails; with it, recursion stops at the repeated name (the same
// behaviour as CONNECT BY NOCYCLE used by probation and appraisal).
const SCOPE_CTE = `
WITH emp (FULL_NAME, USER_ID, SUPERVISOR_NAME, EMPLOYEE_NUMBER) AS (
  SELECT FULL_NAME, USER_ID, SUPERVISOR_NAME, EMPLOYEE_NUMBER
    FROM XX_DIGI_EMP_MASTER
   WHERE USER_ID = :scopeUserId
  UNION ALL
  SELECT e.FULL_NAME, e.USER_ID, e.SUPERVISOR_NAME, e.EMPLOYEE_NUMBER
    FROM XX_DIGI_EMP_MASTER e
    JOIN emp p ON e.SUPERVISOR_NAME = p.FULL_NAME
) CYCLE FULL_NAME SET IS_CYCLE TO 'Y' DEFAULT 'N'`;

const LIST_COLUMNS = `
  REQUISITION_ID, REQUISITION_NUMBER, REQUISITION_STATUS, REQUESTER_NAME, REQUESTED_BY,
  TO_CHAR(REQUEST_DATE, 'DD-Mon-YY')  AS REQUEST_DATE,
  TO_CHAR(DATE_NEEDED, 'DD-Mon-YY')   AS DATE_NEEDED,
  JOB_NAME, DEPT_NAME, REASON_OF_REQ, REPLACEMENT_FOR,
  BUDGETED, TOTAL_PACKAGE, HIRING_CASE_ID, REQUISITION_TYPE, HEADCOUNT,
  EMPLOYMENT_TYPE, JOB_GRADE, WORK_LOCATION, SALARY_MIN, SALARY_MAX,
  SAUDIZATION_REQUIRED, SAUDIZATION_JUSTIFICATION,
  NVL(ATTRIBUTE1, 'Open')             AS TICKET_STATUS,
  ATTRIBUTE14                         AS ACCEPTED_DATE,
  ATTRIBUTE15                         AS CLOSED_DATE,
  CREATED_BY, TO_CHAR(CREATION_DATE, 'DD-Mon-YY') AS CREATION_DATE, LAST_UPDATE_DATE`;

const mapListItem = (row) => ({
  requisitionId: row.REQUISITION_ID,
  requisitionNumber: row.REQUISITION_NUMBER,
  requisitionStatus: row.REQUISITION_STATUS,
  requesterName: row.REQUESTER_NAME,
  requestedBy: row.REQUESTED_BY,
  requestDate: row.REQUEST_DATE,
  dateNeeded: row.DATE_NEEDED,
  jobName: row.JOB_NAME,
  deptName: row.DEPT_NAME,
  reasonOfReq: row.REASON_OF_REQ,
  replacementFor: row.REPLACEMENT_FOR,
  budgeted: row.BUDGETED,
  totalPackage: row.TOTAL_PACKAGE,
  hiringCaseId: row.HIRING_CASE_ID,
  requisitionType: row.REQUISITION_TYPE,
  headcount: row.HEADCOUNT,
  employmentType: row.EMPLOYMENT_TYPE,
  jobGrade: row.JOB_GRADE,
  workLocation: row.WORK_LOCATION,
  salaryMin: row.SALARY_MIN,
  salaryMax: row.SALARY_MAX,
  saudizationRequired: row.SAUDIZATION_REQUIRED,
  saudizationJustification: row.SAUDIZATION_JUSTIFICATION,
  ticketStatus: row.TICKET_STATUS,
  acceptedDate: row.ACCEPTED_DATE,
  closedDate: row.CLOSED_DATE,
  createdBy: row.CREATED_BY,
  creationDate: row.CREATION_DATE,
  lastUpdateDate: row.LAST_UPDATE_DATE,
});

const buildWhere = (filters, binds) => {
  const conditions = ['1 = 1'];
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null || value === '') continue;
    if (!FILTERS[key]) throw new Error(`Unsupported filter ${key}`);
    conditions.push(FILTERS[key](value));
    binds[key] = value;
  }
  return conditions;
};

// §7.4 scope of a non-HR actor (null for HR: no predicate), shared by the list and the counts.
const scopeOf = (scopeUserId) =>
  scopeUserId !== undefined && scopeUserId !== null
    ? {
        prefix: SCOPE_CTE,
        conditions: [
          `(CREATED_BY IN (SELECT USER_ID FROM emp)
          OR TO_CHAR(CREATED_BY) IN (SELECT EMPLOYEE_NUMBER FROM emp))`,
        ],
        binds: { scopeUserId },
      }
    : { prefix: '', conditions: [], binds: {} };

/**
 * The list total of each filter set (as `listRequisitions` would report it) in one statement,
 * for the recruitment dashboard. `scopeUserId` as in `listRequisitions`.
 */
export async function countRequisitions(connection, { queries, scopeUserId }) {
  const scope = scopeOf(scopeUserId);
  return countSets((sql, binds) => rows(connection, sql, binds), {
    with: scope.prefix,
    from: 'FROM XXZPI_PER_REQUISITIONS_ALL',
    where: scope.conditions,
    binds: scope.binds,
    sets: queries.map((filters) => {
      const binds = {};
      return { conditions: buildWhere(filters, binds).slice(1), binds };
    }),
  });
}

/**
 * Paginated, filtered listing (README §7.2). `search` is an upper-case LIKE pattern already
 * escaped by the caller; `sortBy` must be a key of SORT_COLUMNS. `scopeUserId` is the non-HR
 * actor (null for HR: no predicate); `createdBy` is only passed for HR callers (the server-side
 * scope wins for everyone else).
 */
export async function listRequisitions(
  connection,
  { limit, offset, filters = {}, createdBy, scopeUserId, sortBy, sortDir },
) {
  const binds = {};
  const conditions = buildWhere(filters, binds);
  if (createdBy !== undefined && createdBy !== null) {
    conditions.push('CREATED_BY = :createdBy');
    binds.createdBy = createdBy;
  }
  const scope = scopeOf(scopeUserId);
  conditions.push(...scope.conditions);
  Object.assign(binds, scope.binds);
  const prefix = scope.prefix;
  const where = `WHERE ${conditions.join(' AND ')}`;
  const column = SORT_COLUMNS[sortBy];
  if (!column) throw new Error(`Unsupported sort ${sortBy}`);
  const direction = sortDir === 'desc' ? 'DESC' : 'ASC';

  const [{ TOTAL: total }] = await rows(
    connection,
    `${prefix}
     SELECT COUNT(*) AS TOTAL
       FROM XXZPI_PER_REQUISITIONS_ALL
      ${where}`,
    binds,
  );
  const result = await rows(
    connection,
    `${prefix}
     SELECT ${LIST_COLUMNS}
       FROM XXZPI_PER_REQUISITIONS_ALL
      ${where}
      ORDER BY ${column} ${direction}, REQUISITION_ID ${direction}
      OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY`,
    { ...binds, offset, limit },
    HEADER_ID_FETCH,
  );
  return { total, items: result.map(mapListItem) };
}

/** Soft duplicate warning candidates, restricted to the same record scope as the report. */
export async function findDuplicateRequisitions(
  connection,
  { jobName, deptName, workLocation, excludeId, limit = 5, scopeUserId },
) {
  const scope = scopeOf(scopeUserId);
  const conditions = [
    'UPPER(TRIM(JOB_NAME)) = UPPER(TRIM(:jobName))',
    "REQUISITION_STATUS IN ('Draft', 'Inprocess', 'Approved')",
    ...scope.conditions,
  ];
  const binds = { jobName, limit, ...scope.binds };
  if (deptName) {
    conditions.push('UPPER(TRIM(DEPT_NAME)) = UPPER(TRIM(:deptName))');
    binds.deptName = deptName;
  }
  if (workLocation) {
    conditions.push('WORK_LOCATION = :workLocation');
    binds.workLocation = workLocation;
  }
  if (excludeId) {
    conditions.push('TO_CHAR(REQUISITION_ID) <> :excludeId');
    binds.excludeId = excludeId;
  }
  return rows(
    connection,
    `${scope.prefix}
     SELECT REQUISITION_ID, REQUISITION_NUMBER, JOB_NAME, DEPT_NAME, WORK_LOCATION,
            TO_CHAR(REQUEST_DATE, 'DD-Mon-YY') AS REQUEST_DATE, REQUISITION_STATUS
       FROM XXZPI_PER_REQUISITIONS_ALL
      WHERE ${conditions.join(' AND ')}
      ORDER BY REQUISITION_ID DESC
      FETCH FIRST :limit ROWS ONLY`,
    binds,
    { REQUISITION_ID: ID },
  );
}

// --- HR membership & scope (README §7.4) --------------------------------------------------------

/** Whether the user is an HR user (XXZP_HR lookup tag) — decides listing scope and ticket rights. */
export const isHrUser = hasHrLookupTag;

/** Whether the creator is the actor or one of their (recursive) supervised employees. */
export async function createdByInScope(connection, { scopeUserId, createdBy }) {
  const [row] = await rows(
    connection,
    `${SCOPE_CTE}
     SELECT COUNT(*) AS CNT FROM emp
      WHERE USER_ID = :createdBy OR EMPLOYEE_NUMBER = TO_CHAR(:createdBy)`,
    { scopeUserId, createdBy },
  );
  return Number(row.CNT) > 0;
}

// --- Lookups (README §8) ------------------------------------------------------------------------

/** Current title assignments with their Department/Section mapping (§8.1). */
export async function listJobTitles(connection) {
  return rows(
    connection,
    `SELECT DISTINCT JOB_ID,
            JOB_TITLE AS NAME,
            ORGANIZATION_ID AS DEPARTMENT_ID,
            DEPARTMENT AS DEPARTMENT_NAME,
            COST_CENTER AS SECTION_ID,
            COST_CENTER AS SECTION_NAME
       FROM XX_DIGI_EMP_MASTER
      WHERE CURRENT_EMP_FLAG = 'Y'
        AND JOB_ID IS NOT NULL
        AND ORGANIZATION_ID IS NOT NULL
        AND DEPARTMENT IS NOT NULL
        AND COST_CENTER IS NOT NULL
      ORDER BY NAME, JOB_ID, DEPARTMENT_NAME, SECTION_NAME`,
    {},
    { JOB_ID: ID, DEPARTMENT_ID: ID },
  );
}

/** Department/Section pairs come from the actual DEPARTMENT → COST_CENTER assignment mapping. */
export async function listSections(connection, departmentId, departmentName) {
  return rows(
    connection,
    `SELECT DISTINCT COST_CENTER AS SECTION
       FROM XX_DIGI_EMP_MASTER
      WHERE CURRENT_EMP_FLAG = 'Y'
        AND ORGANIZATION_ID = :departmentId
        AND UPPER(TRIM(DEPARTMENT)) = UPPER(TRIM(:departmentName))
        AND COST_CENTER IS NOT NULL
      ORDER BY SECTION`,
    { departmentId, departmentName },
  );
}

/** Current job assignments for the exact department and section organizations. */
export async function listJobTitlesForOrganization(connection, departmentId, sectionId) {
  return rows(
    connection,
    `SELECT DISTINCT JOB_ID,
            JOB_TITLE AS NAME,
            ORGANIZATION_ID AS DEPARTMENT_ID,
            DEPARTMENT AS DEPARTMENT_NAME,
            COST_CENTER AS SECTION_ID,
            COST_CENTER AS SECTION_NAME
       FROM XX_DIGI_EMP_MASTER
      WHERE CURRENT_EMP_FLAG = 'Y'
        AND JOB_ID IS NOT NULL
        AND ORGANIZATION_ID = :departmentId
        AND UPPER(TRIM(COST_CENTER)) = UPPER(TRIM(:sectionId))
      ORDER BY NAME`,
    { departmentId, sectionId },
    { JOB_ID: ID, DEPARTMENT_ID: ID },
  );
}

/** Optional grade lookup; callers must keep job-title selection usable when this query fails. */
export async function listJobGrades(connection) {
  return rows(
    connection,
    `SELECT NAME, APPROVAL_AUTHORITY AS JOB_GRADE
       FROM XX_DIGI_JOB_MASTER
      WHERE NAME IS NOT NULL AND APPROVAL_AUTHORITY IS NOT NULL`,
    {},
  );
}

export async function requisitionOrganizationMatch(
  connection,
  { departmentId, departmentName, sectionId, sectionName, jobId, jobName },
) {
  const [row] = await rows(
    connection,
    `SELECT COUNT(*) AS CNT
       FROM XX_DIGI_EMP_MASTER e
      WHERE e.CURRENT_EMP_FLAG = 'Y'
        AND e.ORGANIZATION_ID = :departmentId
        AND UPPER(TRIM(e.DEPARTMENT)) = UPPER(TRIM(:departmentName))
        AND UPPER(TRIM(e.COST_CENTER)) = UPPER(TRIM(:sectionId))
        AND UPPER(TRIM(:sectionName)) = UPPER(TRIM(:sectionId))
        AND e.JOB_ID = :jobId
        AND UPPER(TRIM(e.JOB_TITLE)) = UPPER(TRIM(:jobName))`,
    { departmentId, departmentName, sectionId, sectionName, jobId, jobName },
  );
  return Number(row?.CNT ?? 0) > 0;
}

/** A legacy requisition has no section column; restore it when its job maps to one section only. */
export async function findRequisitionSection(connection, { departmentId, jobId }) {
  const [row] = await rows(
    connection,
    `SELECT MIN(e.COST_CENTER) AS SECTION_ID,
            MIN(e.COST_CENTER) AS SECTION_NAME
       FROM XX_DIGI_EMP_MASTER e
      WHERE e.CURRENT_EMP_FLAG = 'Y'
        AND e.ORGANIZATION_ID = :departmentId
        AND e.JOB_ID = :jobId
      HAVING COUNT(DISTINCT e.COST_CENTER) = 1`,
    { departmentId, jobId },
    { SECTION_ID: ID },
  );
  return row?.SECTION_ID === null || row?.SECTION_ID === undefined
    ? null
    : { sectionId: String(row.SECTION_ID), sectionName: row.SECTION_NAME };
}

/** The logged-in requestor (§8.2). */
export async function findRequestor(connection, employeeNumber) {
  const [row] = await rows(
    connection,
    `SELECT FULL_NAME, EMAIL_ADDRESS, EMPLOYEE_NUMBER
       FROM XX_DIGI_EMP_MASTER
      WHERE EMPLOYEE_NUMBER = :employeeNumber AND CURRENT_EMP_FLAG = 'Y'
      FETCH FIRST 1 ROWS ONLY`,
    { employeeNumber },
    { EMPLOYEE_NUMBER: ID },
  );
  return row
    ? {
        fullName: row.FULL_NAME,
        emailAddress: row.EMAIL_ADDRESS,
        employeeNumber: row.EMPLOYEE_NUMBER,
      }
    : null;
}

/** Departments for the datalist (§8.3), using the employee-master organization mapping. */
export async function listDepartments(connection) {
  return rows(
    connection,
    `SELECT DISTINCT ORGANIZATION_ID, DEPARTMENT AS NAME
       FROM XX_DIGI_EMP_MASTER
      WHERE CURRENT_EMP_FLAG = 'Y'
        AND ORGANIZATION_ID IS NOT NULL
        AND DEPARTMENT IS NOT NULL
      ORDER BY 1`,
    {},
    { ORGANIZATION_ID: ID },
  );
}

/** Employees supervised by the requestor — REPLACEMENT_FOR candidates (§8.4). */
export async function listReplacementCandidates(connection, employeeNumber, search = '') {
  const result = await rows(
    connection,
    `SELECT FULL_NAME
       FROM XX_DIGI_EMP_MASTER
      WHERE SUPERVISOR_NAME IN (
        SELECT FULL_NAME
          FROM XX_DIGI_EMP_MASTER
         WHERE EMPLOYEE_NUMBER = :employeeNumber)
        AND (:search IS NULL OR INSTR(UPPER(FULL_NAME), UPPER(:search)) > 0)
      ORDER BY FULL_NAME`,
    { employeeNumber, search: search || null },
  );
  return result.map((row) => row.FULL_NAME);
}

/**
 * Basic salary for the readonly "Basic Salary" field (§8.5). `supervisorEmployeeNumber` limits the
 * answer to that requestor's direct reports (the replacement candidates of §8.4); HR passes none.
 * Names are not unique, so the current employee (then the lowest employee number) is preferred and
 * one row is returned. Former employees stay reachable: they are who a replacement is for.
 */
export async function findBudget(connection, fullName, { supervisorEmployeeNumber = null } = {}) {
  const scoped = supervisorEmployeeNumber !== null;
  const [row] = await rows(
    connection,
    `SELECT BASIC_SALARY AS TOTAL_PACKAGE
       FROM XX_DIGI_EMP_MASTER
      WHERE FULL_NAME = :fullName${
        scoped
          ? `
        AND SUPERVISOR_NAME IN (
          SELECT FULL_NAME
            FROM XX_DIGI_EMP_MASTER
           WHERE EMPLOYEE_NUMBER = :supervisorEmployeeNumber)`
          : ''
      }
      ORDER BY CASE WHEN CURRENT_EMP_FLAG = 'Y' THEN 0 ELSE 1 END, EMPLOYEE_NUMBER
      FETCH FIRST 1 ROWS ONLY`,
    scoped ? { fullName, supervisorEmployeeNumber } : { fullName },
  );
  return row ? row.TOTAL_PACKAGE : null;
}

/** Distinct filter-dropdown values (§8.6), bounded and §7.4-scoped like the listing. */
export async function listFilterOptions(connection, { scopeUserId }) {
  const prefix = scopeUserId ? SCOPE_CTE : '';
  const scoped = scopeUserId
    ? ` AND (CREATED_BY IN (SELECT USER_ID FROM emp)
        OR TO_CHAR(CREATED_BY) IN (SELECT EMPLOYEE_NUMBER FROM emp))`
    : '';
  const binds = scopeUserId ? { scopeUserId } : {};
  const distinct = async (expression) => {
    const result = await rows(
      connection,
      `${prefix}
       SELECT DISTINCT ${expression} AS VALUE
         FROM XXZPI_PER_REQUISITIONS_ALL
        WHERE ${expression} IS NOT NULL${scoped}
        FETCH FIRST 500 ROWS ONLY`,
      binds,
    );
    return result.map((row) => row.VALUE);
  };
  return {
    requisitionIds: await distinct('REQUISITION_ID'),
    requesterNames: await distinct('REQUESTER_NAME'),
    jobNames: await distinct('JOB_NAME'),
    deptNames: await distinct('DEPT_NAME'),
    reasons: await distinct('REASON_OF_REQ'),
  };
}

// --- Approval status (Workflow Manager V2 handler) ----------------------------------------------

/**
 * Writes the approval status chosen by the workflow (README §11 values: Draft, Inprocess,
 * Approved, Rejected). Runs on the workflow's connection, inside its transaction.
 */
export async function setRequisitionStatus(connection, { requisitionId, status }) {
  const result = await connection.execute(
    `UPDATE XXZPI_PER_REQUISITIONS_ALL
        SET REQUISITION_STATUS = :status,
            LAST_UPDATE_DATE = SYSDATE
      WHERE REQUISITION_ID = :requisitionId`,
    { status, requisitionId },
  );
  return result.rowsAffected === 1;
}
