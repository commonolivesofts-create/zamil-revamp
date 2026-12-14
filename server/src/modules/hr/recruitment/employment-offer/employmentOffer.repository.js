import { countSets } from '../../../../database/conditionalCounts.js';
import { ORACLE_ID_COLUMN as ID, executeRows as rows } from '../../../../database/queryHelpers.js';
import { AppError } from '../../../../shared/errors/AppError.js';
import { hasHrLookupTag } from '../../shared/hrAccess.repository.js';

/*
 * Employment Offer Form SQL (README_employment_offer_form.md §3–§8). Values are always bound;
 * sort columns and filter fragments come only from the fixed allowlists. IDs (NUMBER) are read
 * and bound as strings via fetchInfo. Business dates are bound as legacy 'DD-Mon-YYYY' strings
 * and matched with TO_DATE (§3.1); reads format them back to ISO 'YYYY-MM-DD' and filter dates
 * are ISO too. The PK columns are never written: the header is inserted without PK columns and
 * HEADER_ID is read back by the Node-generated UUID (§1.3, §3.1). Every statement runs on the
 * connection the service passes in — repositories never commit or roll back.
 */

// `TO` is a reserved SQL keyword, so it cannot be used as an Oracle bind name.
// Keep the service's `to` field and translate it to a safe SQL bind here.
const headerSqlBinds = (header) => {
  const { to, ...binds } = header;
  return { ...binds, recipientTitle: to };
};

// COMMENT is also an Oracle keyword; preserve the service field while using a safe SQL bind.
const lineSqlBinds = (line) => {
  const { comment, ...binds } = line;
  return { ...binds, offerComment: comment };
};

const ID_FETCH = { HEADER_ID: ID, OFFER_LINE_ID: ID, CREATED_BY: ID, LAST_UPDATED_BY: ID };

// --- Insert (README §3) --------------------------------------------------------------------------

/** Header insert without PK columns (DB trigger/identity produces HEADER_ID; §3.1). */
export async function insertHeader(connection, h) {
  await connection.execute(
    `INSERT INTO XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T
       (UUID, OFFER_DATE, EMPLOYEE_NAME, POSITION, STATUS, EMPLOYEE_NAME_AR,
        CREATED_BY, CREATION_DATE, ATTRIBUTE1, ATTRIBUTE2, ATTRIBUTE3, ATTRIBUTE4,
        ATTRIBUTE10, ATTRIBUTE11, ACCEPT_BY_DATE)
     VALUES
       (:uuid, TO_DATE(:offerDate, 'DD-Mon-YYYY', 'NLS_DATE_LANGUAGE=English'), :employeeName, :position, 'Draft',
        :employeeNameAr, :createdBy, SYSDATE, :division, NVL(:applicant, '-'),
        :recipientTitle, :toArabic, :intNo, NVL(:reqNo, 0), TO_DATE(:acceptByDate, 'YYYY-MM-DD'))`,
    headerSqlBinds(h),
  );
}

/** Read back the trigger-generated HEADER_ID by UUID, inside the caller's transaction. */
export async function findHeaderIdByUuid(connection, uuid) {
  const [row] = await rows(
    connection,
    `SELECT HEADER_ID FROM XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T WHERE UUID = :uuid`,
    { uuid },
    { HEADER_ID: ID },
  );
  return row ? row.HEADER_ID : null;
}

/** Exactly one line row, no PK column (DB trigger/identity produces OFFER_LINE_ID). */
export async function insertLine(connection, l) {
  await connection.execute(
    `INSERT INTO XXZP.XXZP_EMPLOYMENT_OFFER_LINES_T
       (HEADER_ID, BASIC_SALARY, BASIC_SALARY_AR,
        HOUSING_ALLOWANCE, HOUSING_ALLOWANCE_AR,
        TRANSPORTATION, TRANSPORTATION_AR,
        ANNUAL_VACATION, ANNUAL_VACATION_AR,
        TICKET, TICKET_AR, MEDICAL, MEDICAL_AR,
        CONTRACT_PERIOD, CONTRACT_PERIOD_AR,
        APPROXIMATE_STARTING_DATE, APPROXIMATE_STARTING_DATE_AR,
        PROBATIONARY_PERIOD, PROBATIONARY_PERIOD_AR,
        CREATED_BY, CREATION_DATE, ATTRIBUTE1, ATTRIBUTE2)
     VALUES
       (:headerId, NVL(:basicSalary, 0), :basicSalaryAr,
        :housingAllowance, :housingAllowanceAr,
        :transportation, :transportationAr,
        :annualVacation, :annualVacationAr,
        :ticket, :ticketAr, :medical, :medicalAr,
        :contractPeriod, :contractPeriodAr,
        TO_DATE(:approxStartingDate, 'DD-Mon-YYYY', 'NLS_DATE_LANGUAGE=English'), :approxStartingDateAr,
        NVL(:probationaryPeriod, '3 months with the possibility to be extend to 6 Months.'),
        NVL(:probationaryPeriodAr, 'ثلاثة أشهر مع قابلية تمديدها إلى ستة أشهر.'),
        :createdBy, SYSDATE, :offerComment, :basicSalaryAr)`,
    lineSqlBinds(l),
  );
}

// --- Read (README §4) ----------------------------------------------------------------------------

const mapHeader = (row) => ({
  headerId: row.HEADER_ID,
  uuid: row.UUID,
  offerDate: row.OFFER_DATE,
  acceptedDate: row.OFFER_ACCEPTED_DATE,
  employeeName: row.EMPLOYEE_NAME,
  employeeNameAr: row.EMPLOYEE_NAME_AR,
  position: row.POSITION,
  status: row.STATUS,
  division: row.ATTRIBUTE1,
  applicant: row.ATTRIBUTE2,
  to: row.ATTRIBUTE3,
  toArabic: row.ATTRIBUTE4,
  intNo: row.ATTRIBUTE10,
  reqNo: row.ATTRIBUTE11,
  candidateEmail: row.CANDIDATE_EMAIL ?? null,
  acceptByDate: row.ACCEPT_BY_DATE ?? null,
  candidateAcceptedAt: row.CANDIDATE_ACCEPTED_AT ?? null,
  createdBy: row.CREATED_BY,
  createdAt: row.CREATION_DATE,
  updatedBy: row.LAST_UPDATED_BY,
  updatedAt: row.LAST_UPDATE_DATE,
});

/** Full header row (README §4.1); OFFER_DATE formatted to ISO 'YYYY-MM-DD' for the API. */
export async function findHeader(connection, headerId, { forUpdate = false } = {}) {
  const [row] = await rows(
    connection,
    `SELECT HEADER_ID, UUID, TO_CHAR(OFFER_DATE, 'YYYY-MM-DD') AS OFFER_DATE,
            TO_CHAR(ACCEPTED_DATE, 'YYYY-MM-DD') AS OFFER_ACCEPTED_DATE,
            TO_CHAR(ACCEPT_BY_DATE, 'YYYY-MM-DD') AS ACCEPT_BY_DATE, CANDIDATE_ACCEPTED_AT,
            EMPLOYEE_NAME, EMPLOYEE_NAME_AR, POSITION, STATUS,
            ATTRIBUTE1, ATTRIBUTE2, ATTRIBUTE3, ATTRIBUTE4, ATTRIBUTE10, ATTRIBUTE11,
            -- The candidate e-mail is captured on the interview assessment. Alias the offer: the
            -- assessment table has its own ATTRIBUTE10, which an unqualified name would bind to.
            (SELECT MAX(IA.CANDIDATE_EMAIL) FROM XXZP.XXZP_INTERVW_ASSESMNT_HEADER_T IA
              WHERE TO_CHAR(IA.INT_NO) = TO_CHAR(OH.ATTRIBUTE10)) AS CANDIDATE_EMAIL,
            CREATED_BY, CREATION_DATE, LAST_UPDATED_BY, LAST_UPDATE_DATE
       FROM XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T OH
      WHERE OH.HEADER_ID = :headerId${forUpdate ? ' FOR UPDATE' : ''}`,
    { headerId },
    ID_FETCH,
  );
  return row ? mapHeader(row) : null;
}

/** Locks the linked requisition; acceptance and its date are committed with the offer. */
export async function findRequisitionsForAcceptance(
  connection,
  requisitionNo,
  { forUpdate = false } = {},
) {
  return rows(
    connection,
    `SELECT REQUISITION_ID, REQUISITION_STATUS AS APPROVAL_STATUS, NVL(ATTRIBUTE1, 'Open') AS RECRUITMENT_STATUS,
            ATTRIBUTE14 AS ACCEPTED_DATE, HEADCOUNT
       FROM XXZPI_PER_REQUISITIONS_ALL
      WHERE REQUISITION_NUMBER = :requisitionNo${forUpdate ? ' FOR UPDATE' : ''}`,
    { requisitionNo: String(requisitionNo) },
    { REQUISITION_ID: ID },
  );
}

export async function countAcceptedOffers(connection, requisitionNo) {
  const [row] = await rows(
    connection,
    `SELECT COUNT(*) AS ACCEPTED_COUNT
       FROM XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T
      WHERE ATTRIBUTE11 = :requisitionNo AND STATUS = 'Completed'`,
    { requisitionNo: String(requisitionNo) },
  );
  return row.ACCEPTED_COUNT;
}

/** Which optional compensation columns the requisition table has (a data-dictionary read). */
export async function compensationColumns(connection) {
  // Requisition fields roll out independently of offer forms.
  const metadata = await rows(
    connection,
    `SELECT COLUMN_NAME FROM ALL_TAB_COLUMNS
      WHERE OWNER = 'XXZP' AND TABLE_NAME = 'XXZPI_PER_REQUISITIONS_ALL'
        AND COLUMN_NAME IN ('SALARY_MIN', 'SALARY_MAX', 'HEADCOUNT') AND DATA_TYPE = 'NUMBER'`,
  );
  return metadata.map((row) => row.COLUMN_NAME);
}

/** `known`: the column names from `compensationColumns`, when the caller already read them. */
export async function findApprovedCompensation(connection, requisitionNo, known) {
  const columns = new Set(known ?? (await compensationColumns(connection)));
  const hasBand = columns.has('SALARY_MIN') && columns.has('SALARY_MAX');
  const hasHeadcount = columns.has('HEADCOUNT');
  if (!hasBand && !hasHeadcount) return null;
  const salaryFields = hasBand
    ? 'SALARY_MIN, SALARY_MAX'
    : 'NULL AS SALARY_MIN, NULL AS SALARY_MAX';
  const headcountField = hasHeadcount ? 'HEADCOUNT' : 'NULL AS HEADCOUNT';
  const [requisition, duplicate] = await rows(
    connection,
    `SELECT REQUISITION_STATUS, ${salaryFields}, ${headcountField}
       FROM XXZP.XXZPI_PER_REQUISITIONS_ALL
      WHERE REQUISITION_NUMBER = :requisitionNo
      FETCH FIRST 2 ROWS ONLY`,
    { requisitionNo },
  );
  if (!requisition || duplicate || requisition.REQUISITION_STATUS !== 'Approved') return null;
  return { requisition, hasHeadcount };
}

export async function recordAcceptance(
  connection,
  { headerId, requisitionId, requisitionNo, acceptedDate, updatedBy, requisitionStatus },
) {
  if (requisitionStatus === 'Accepted') {
    const requisition = await connection.execute(
      `UPDATE XXZPI_PER_REQUISITIONS_ALL
        SET ATTRIBUTE1 = 'Accepted',
            ATTRIBUTE14 = TO_CHAR(TO_DATE(:acceptedDate, 'YYYY-MM-DD'), 'DD-Mon-YY', 'NLS_DATE_LANGUAGE=English'),
            LAST_UPDATE_DATE = SYSDATE, LAST_UPDATED_BY = :updatedBy, LAST_UPDATE_LOGIN = :updatedBy
      WHERE REQUISITION_ID = :requisitionId AND REQUISITION_NUMBER = :requisitionNo`,
      { requisitionId, requisitionNo: String(requisitionNo), acceptedDate, updatedBy },
    );
    if (requisition.rowsAffected !== 1) {
      throw new AppError(
        409,
        'REQUISITION_LINK_REQUIRED',
        'The offer must link to one requisition',
      );
    }
  }
  const offer = await connection.execute(
    `UPDATE XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T
        SET STATUS = 'Completed', ACCEPTED_DATE = TO_DATE(:acceptedDate, 'YYYY-MM-DD'),
            LAST_UPDATE_DATE = SYSDATE, LAST_UPDATED_BY = :updatedBy
      WHERE HEADER_ID = :headerId`,
    { headerId, acceptedDate, updatedBy },
  );
  if (offer.rowsAffected !== 1) {
    throw new AppError(409, 'OFFER_LINK_AMBIGUOUS', 'The offer could not be uniquely identified');
  }
}

/** HEADER_ID only — the existence check of README §5/§6 (404 before any write or delete). */
export async function findHeaderId(connection, headerId) {
  const [row] = await rows(
    connection,
    `SELECT HEADER_ID FROM XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T WHERE HEADER_ID = :headerId`,
    { headerId },
    { HEADER_ID: ID },
  );
  return row ? row.HEADER_ID : null;
}

const mapLine = (row) => ({
  offerLineId: row.OFFER_LINE_ID,
  headerId: row.HEADER_ID,
  basicSalary: row.BASIC_SALARY,
  basicSalaryAr: row.BASIC_SALARY_AR,
  housingAllowance: row.HOUSING_ALLOWANCE,
  housingAllowanceAr: row.HOUSING_ALLOWANCE_AR,
  transportation: row.TRANSPORTATION,
  transportationAr: row.TRANSPORTATION_AR,
  annualVacation: row.ANNUAL_VACATION,
  annualVacationAr: row.ANNUAL_VACATION_AR,
  ticket: row.TICKET,
  ticketAr: row.TICKET_AR,
  medical: row.MEDICAL,
  medicalAr: row.MEDICAL_AR,
  contractPeriod: row.CONTRACT_PERIOD,
  contractPeriodAr: row.CONTRACT_PERIOD_AR,
  approximateStartingDate: row.APPROXIMATE_STARTING_DATE,
  approximateStartingDateAr: row.APPROXIMATE_STARTING_DATE_AR,
  probationaryPeriod: row.PROBATIONARY_PERIOD,
  probationaryPeriodAr: row.PROBATIONARY_PERIOD_AR,
  comment: row.ATTRIBUTE1,
});

/** Single line row (README §4.2), or null when the header was saved without a line.
 *  Line ATTRIBUTE2 (salary-arabic duplicate) is intentionally never read. */
export async function findLine(connection, headerId, { requireSingle = false } = {}) {
  const [row, duplicate] = await rows(
    connection,
    `SELECT OFFER_LINE_ID, HEADER_ID, BASIC_SALARY, BASIC_SALARY_AR,
            HOUSING_ALLOWANCE, HOUSING_ALLOWANCE_AR, TRANSPORTATION, TRANSPORTATION_AR,
            ANNUAL_VACATION, ANNUAL_VACATION_AR, TICKET, TICKET_AR, MEDICAL, MEDICAL_AR,
            CONTRACT_PERIOD, CONTRACT_PERIOD_AR,
            TO_CHAR(APPROXIMATE_STARTING_DATE, 'YYYY-MM-DD') AS APPROXIMATE_STARTING_DATE,
            APPROXIMATE_STARTING_DATE_AR, PROBATIONARY_PERIOD, PROBATIONARY_PERIOD_AR,
            ATTRIBUTE1
       FROM XXZP.XXZP_EMPLOYMENT_OFFER_LINES_T
      WHERE HEADER_ID = :headerId`,
    { headerId },
    ID_FETCH,
  );
  return row && !(requireSingle && duplicate) ? mapLine(row) : null;
}

// --- Update (README §5) --------------------------------------------------------------------------

/** A validated save completes the offer. Creation audit columns remain immutable. */
export async function updateHeader(connection, h) {
  const result = await connection.execute(
    `UPDATE XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T
        SET OFFER_DATE = TO_DATE(:offerDate, 'DD-Mon-YYYY', 'NLS_DATE_LANGUAGE=English'),
            STATUS = 'Draft',
            ACCEPT_BY_DATE = TO_DATE(:acceptByDate, 'YYYY-MM-DD'),
            EMPLOYEE_NAME = :employeeName,
            EMPLOYEE_NAME_AR = :employeeNameAr,
            POSITION = :position,
            ATTRIBUTE1 = :division,
            ATTRIBUTE2 = :applicant,
            ATTRIBUTE3 = :recipientTitle,
            ATTRIBUTE4 = :toArabic,
            ATTRIBUTE10 = :intNo,
            ATTRIBUTE11 = :reqNo,
            LAST_UPDATED_BY = :updatedBy,
            LAST_UPDATE_LOGIN = :updatedBy,
            LAST_UPDATE_DATE = SYSDATE
      WHERE HEADER_ID = :headerId`,
    headerSqlBinds(h),
  );
  return result.rowsAffected === 1;
}

/**
 * Line upsert (§5.2 MERGE, used because a header may exist without a line). The MATCHED branch
 * never writes PROBATIONARY_PERIOD(_AR) or line ATTRIBUTE2 — those are insert-only legacy
 * columns (§5 rules). The NOT MATCHED branch is the §3.3 line insert (CREATED_BY = :createdBy).
 */
export async function mergeLine(connection, l) {
  await connection.execute(
    `MERGE INTO XXZP.XXZP_EMPLOYMENT_OFFER_LINES_T d
      USING (SELECT :headerId AS HEADER_ID FROM DUAL) s
      ON (d.HEADER_ID = s.HEADER_ID)
      WHEN MATCHED THEN UPDATE SET
        BASIC_SALARY = NVL(:basicSalary, 0),
        BASIC_SALARY_AR = :basicSalaryAr,
        HOUSING_ALLOWANCE = :housingAllowance,
        HOUSING_ALLOWANCE_AR = :housingAllowanceAr,
        TRANSPORTATION = :transportation,
        TRANSPORTATION_AR = :transportationAr,
        ANNUAL_VACATION = :annualVacation,
        ANNUAL_VACATION_AR = :annualVacationAr,
        TICKET = :ticket,
        TICKET_AR = :ticketAr,
        MEDICAL = :medical,
        MEDICAL_AR = :medicalAr,
        CONTRACT_PERIOD = :contractPeriod,
        CONTRACT_PERIOD_AR = :contractPeriodAr,
        APPROXIMATE_STARTING_DATE = TO_DATE(:approxStartingDate, 'DD-Mon-YYYY', 'NLS_DATE_LANGUAGE=English'),
        APPROXIMATE_STARTING_DATE_AR = :approxStartingDateAr,
        ATTRIBUTE1 = :offerComment,
        LAST_UPDATED_BY = :updatedBy,
        LAST_UPDATE_LOGIN = :updatedBy,
        LAST_UPDATE_DATE = SYSDATE
      WHEN NOT MATCHED THEN INSERT
        (HEADER_ID, BASIC_SALARY, BASIC_SALARY_AR,
         HOUSING_ALLOWANCE, HOUSING_ALLOWANCE_AR,
         TRANSPORTATION, TRANSPORTATION_AR,
         ANNUAL_VACATION, ANNUAL_VACATION_AR,
         TICKET, TICKET_AR, MEDICAL, MEDICAL_AR,
         CONTRACT_PERIOD, CONTRACT_PERIOD_AR,
         APPROXIMATE_STARTING_DATE, APPROXIMATE_STARTING_DATE_AR,
         PROBATIONARY_PERIOD, PROBATIONARY_PERIOD_AR,
         CREATED_BY, CREATION_DATE, ATTRIBUTE1, ATTRIBUTE2)
        VALUES
        (:headerId, NVL(:basicSalary, 0), :basicSalaryAr,
         :housingAllowance, :housingAllowanceAr,
         :transportation, :transportationAr,
         :annualVacation, :annualVacationAr,
         :ticket, :ticketAr, :medical, :medicalAr,
         :contractPeriod, :contractPeriodAr,
         TO_DATE(:approxStartingDate, 'DD-Mon-YYYY', 'NLS_DATE_LANGUAGE=English'), :approxStartingDateAr,
         NVL(:probationaryPeriod, '3 months with the possibility to be extend to 6 Months.'),
         NVL(:probationaryPeriodAr, 'ثلاثة أشهر مع قابلية تمديدها إلى ستة أشهر.'),
         :createdBy, SYSDATE, :offerComment, :basicSalaryAr)`,
    lineSqlBinds(l),
  );
}

// --- Delete (README §6) --------------------------------------------------------------------------

/** Removes both rows of one offer, line first (FK); returns the number of header rows deleted. */
export async function deleteOffer(connection, headerId) {
  await connection.execute(
    `DELETE FROM XXZP.XXZP_EMPLOYMENT_OFFER_LINES_T WHERE HEADER_ID = :headerId`,
    { headerId },
  );
  const result = await connection.execute(
    `DELETE FROM XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T WHERE HEADER_ID = :headerId`,
    { headerId },
  );
  return result.rowsAffected;
}

// --- Listing (README §7) -------------------------------------------------------------------------

const SORT_COLUMNS = Object.freeze({
  HEADER_ID: 'H.HEADER_ID',
  OFFER_DATE: 'H.OFFER_DATE',
  EMPLOYEE_NAME: 'H.EMPLOYEE_NAME',
  CREATION_DATE: 'H.CREATION_DATE',
});

// Fixed fragments; only their values come from the validated request. The search pattern is
// already upper-cased and LIKE-escaped by the service (matches the interview module's ESCAPE
// form of the README's '%'||UPPER(:search)||'%' contains-search).
const FILTERS = Object.freeze({
  search: () => `(UPPER(H.EMPLOYEE_NAME) LIKE :search ESCAPE '\\'
                 OR UPPER(H.POSITION) LIKE :search ESCAPE '\\'
                 OR UPPER(H.EMPLOYEE_NAME_AR) LIKE :search ESCAPE '\\'
                 OR UPPER(H.ATTRIBUTE10) LIKE :search ESCAPE '\\'
                 OR UPPER(H.ATTRIBUTE11) LIKE :search ESCAPE '\\')`,
  intNo: () => 'UPPER(H.ATTRIBUTE10) = UPPER(:intNo)',
  requisitionNo: () => 'UPPER(H.ATTRIBUTE11) = UPPER(:requisitionNo)',
  division: () => 'H.ATTRIBUTE1 = :division',
  status: () => 'UPPER(H.STATUS) = UPPER(:status)',
  dateFrom: () => "H.OFFER_DATE >= TO_DATE(:dateFrom, 'YYYY-MM-DD')",
  dateTo: () => "H.OFFER_DATE < TO_DATE(:dateTo, 'YYYY-MM-DD') + 1",
});

const LIST_COLUMNS = `
  H.HEADER_ID,
  TO_CHAR(H.OFFER_DATE, 'YYYY-MM-DD') AS OFFER_DATE,
  H.EMPLOYEE_NAME, H.EMPLOYEE_NAME_AR, H.POSITION, H.STATUS,
  H.ATTRIBUTE1 AS DIVISION,
  H.ATTRIBUTE2 AS APPLICANT,
  H.ATTRIBUTE10 AS INT_NO,
  H.ATTRIBUTE11 AS REQUISITION_NO,
  H.CREATED_BY, TO_CHAR(H.CREATION_DATE, 'YYYY-MM-DD') AS CREATION_DATE,
  TO_CHAR(H.LAST_UPDATE_DATE, 'YYYY-MM-DD') AS LAST_UPDATE_DATE`;

const mapListItem = (row) => ({
  headerId: row.HEADER_ID,
  offerDate: row.OFFER_DATE,
  employeeName: row.EMPLOYEE_NAME,
  employeeNameAr: row.EMPLOYEE_NAME_AR,
  position: row.POSITION,
  division: row.DIVISION,
  applicant: row.APPLICANT,
  intNo: row.INT_NO,
  requisitionNo: row.REQUISITION_NO,
  status: row.STATUS,
  createdBy: row.CREATED_BY,
  creationDate: row.CREATION_DATE,
  lastUpdateDate: row.LAST_UPDATE_DATE,
});

/**
 * Paginated, filtered listing (README §7.2). `search` is an upper-case LIKE pattern already
 * escaped by the caller; `sortBy` must be a key of SORT_COLUMNS; `createdBy` is the server-side
 * scope resolved by the service (HR: optional filter; non-HR: always the actor's own userId).
 * The HEADER_ID tie-breaker keeps OFFSET/FETCH pages stable (docs/02 §7).
 */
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
 * The list total of each filter set (as `listOffers` would report it) in one statement, for the
 * recruitment dashboard. `createdBy` as in `listOffers`.
 */
export async function countOffers(connection, { queries, createdBy, legacyCreatedBy }) {
  const scoped = createdBy !== undefined && createdBy !== null;
  return countSets((sql, binds) => rows(connection, sql, binds), {
    from: 'FROM XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T H',
    where: scoped ? ['(H.CREATED_BY = :createdBy OR H.CREATED_BY = :legacyCreatedBy)'] : [],
    binds: scoped ? { createdBy, legacyCreatedBy: legacyCreatedBy ?? createdBy } : {},
    sets: queries.map((filters) => {
      const binds = {};
      return { conditions: filterConditions(filters, binds), binds };
    }),
  });
}

export async function listOffers(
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
  const direction = sortDir === 'desc' ? 'DESC' : 'ASC';

  const [{ TOTAL: total }] = await rows(
    connection,
    `SELECT COUNT(*) AS TOTAL FROM XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T H ${where}`,
    binds,
  );
  const result = await rows(
    connection,
    `SELECT ${LIST_COLUMNS}
       FROM XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T H
       ${where}
      ORDER BY ${column} ${direction}, H.HEADER_ID
      OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY`,
    { ...binds, offset, limit },
    ID_FETCH,
  );
  return { total, items: result.map(mapListItem) };
}

// --- HR membership (README §7.4) ------------------------------------------------------------------

/** Whether the user is an HR user (XXZP_HR lookup tag) — decides listing scope. */
export const isHrUser = hasHrLookupTag;

// --- Lookups (README §8) -------------------------------------------------------------------------

/** Approved + passed interview candidates for the form datalist (README §8.1; §8.5 of the
 *  Interview README is the contract). `excludeOffered` adds the legacy commented-out dedupe. */
export async function listCandidates(connection, { excludeOffered = false } = {}) {
  const result = await rows(
    connection,
    `SELECT IAHT.HEADER_ID, IAHT.INT_NO, IAHT.CANDIDATE_NAME, IAHT.POSITION_NAME, IAHT.ATTRIBUTE4,
            IAHT.CANDIDATE_EMAIL
       FROM XXZP.XXZP_INTERVW_ASSESMNT_HEADER_T IAHT,
            XXZP.XXZP_INTERVIEW_EVAL_T IVT
      WHERE IAHT.HEADER_ID = IVT.HEADER_ID
        AND IAHT.STATUS = 'Approved'
        AND IVT.STATUS = 'Passed'
        ${
          excludeOffered
            ? `AND IAHT.INT_NO NOT IN (SELECT NVL(ATTRIBUTE10, 0)
                                FROM XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T)`
            : ''
        }
      ORDER BY IAHT.ATTRIBUTE4 DESC`,
    {},
    { HEADER_ID: ID },
  );
  return result.map((row) => ({
    headerId: row.HEADER_ID,
    intNo: row.INT_NO,
    candidateName: row.CANDIDATE_NAME,
    positionName: row.POSITION_NAME,
    requisitionNo: row.ATTRIBUTE4,
    candidateEmail: row.CANDIDATE_EMAIL ?? null,
  }));
}

/** Mr/Mrs titles (README §8.2). */
export async function listTitles(connection) {
  const result = await rows(
    connection,
    `SELECT MEANING, DESCRIPTION
       FROM XX_DIGI_LOOKUP_VALUES
      WHERE LOOKUP_TYPE = 'XXZP_TITLE'`,
    {},
  );
  return result.map((row) => ({ meaning: row.MEANING, description: row.DESCRIPTION }));
}

// §8.3–8.8: fixed SQL per validated type (medical/ticket keep the documented UNIONs verbatim).
const ALLOWANCE_SQL = Object.freeze({
  housing: `SELECT MEANING, DESCRIPTION
              FROM XX_DIGI_LOOKUP_VALUES
             WHERE LOOKUP_TYPE = 'XXZP_HOUSING_ALLOWANCE'
             ORDER BY LOOKUP_CODE`,
  transportation: `SELECT MEANING, DESCRIPTION
                     FROM XX_DIGI_LOOKUP_VALUES
                    WHERE LOOKUP_TYPE = 'XXZP_TRANSPORTATION'
                    ORDER BY LOOKUP_CODE`,
  'contract-period': `SELECT MEANING, DESCRIPTION
                        FROM XX_DIGI_LOOKUP_VALUES
                       WHERE LOOKUP_TYPE = 'XXZP_CONTRACT_PERIOD'
                       ORDER BY LOOKUP_CODE`,
  'annual-vacation': `SELECT MEANING, DESCRIPTION
                        FROM XX_DIGI_LOOKUP_VALUES
                       WHERE LOOKUP_TYPE = 'XXZP_ANNUAL_VACATION'
                       ORDER BY LOOKUP_CODE`,
  medical: `SELECT MEANING || ' qualified dependents (as per Company policy)' AS MEANING, DESCRIPTION
              FROM XX_DIGI_LOOKUP_VALUES
             WHERE LOOKUP_TYPE = 'XXZP_MEDICAL' AND LOOKUP_CODE = 1
            UNION
            SELECT MEANING, DESCRIPTION
              FROM XX_DIGI_LOOKUP_VALUES
             WHERE LOOKUP_TYPE = 'XXZP_MEDICAL' AND LOOKUP_CODE = 2`,
  ticket: `SELECT MEANING || ' to point of origin.' AS MEANING, DESCRIPTION
             FROM XX_DIGI_LOOKUP_VALUES
            WHERE LOOKUP_TYPE = 'XXZP_TICKET' AND LOOKUP_CODE = 1
           UNION
           SELECT MEANING, DESCRIPTION
             FROM XX_DIGI_LOOKUP_VALUES
            WHERE LOOKUP_TYPE = 'XXZP_TICKET' AND LOOKUP_CODE = 2
           UNION
           SELECT MEANING, DESCRIPTION
             FROM XX_DIGI_LOOKUP_VALUES
            WHERE LOOKUP_TYPE = 'XXZP_TICKET' AND LOOKUP_CODE = 3
           UNION
           SELECT MEANING, DESCRIPTION
             FROM XX_DIGI_LOOKUP_VALUES
            WHERE LOOKUP_TYPE = 'XXZP_TICKET' AND LOOKUP_CODE = 4`,
});

/** Benefit option list for one validated allowance type (README §8.3–§8.8). */
export async function listAllowances(connection, type) {
  const sql = ALLOWANCE_SQL[type];
  if (!sql) throw new Error(`Unsupported allowance type ${type}`);
  const result = await rows(connection, sql, {});
  return result.map((row) => ({ meaning: row.MEANING, description: row.DESCRIPTION }));
}

/** Salary in Arabic words (README §8.10). */
export async function numberToArabic(connection, number) {
  const [row] = await rows(
    connection,
    `SELECT CON_NUM_TO_ARABIC(:number) AS OUTPUT_STRING FROM DUAL`,
    { number },
  );
  return row.OUTPUT_STRING;
}

/** Gregorian → Hijri date via the NLS Arabic Hijrah calendar (README §8.11). */
export async function hijriDate(connection, date) {
  const [row] = await rows(
    connection,
    `SELECT TO_CHAR(TO_DATE(:gregorianDate, 'YYYY-MM-DD'), 'YYYY/MM/DD',
               'NLS_CALENDAR=''Arabic Hijrah''') AS HIJRI
       FROM DUAL`,
    { gregorianDate: date },
  );
  return row.HIJRI;
}

// --- New-hire journey (offer -> orientation -> probation) ------------------------------------------
// Requires server/database-changes/20261210_new_hire_journey (OFFER_HEADER_ID, ACTIVITY_STATUS).

/** Collapses whitespace and upper-cases a name, matching the SQL normalisation below. */
export const normalizePersonName = (name) =>
  String(name ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();

/**
 * Current employees who look like the offer's candidate. EBS keeps no applicant link, so the
 * match is the normalised English name plus a joining date no earlier than 30 days before the
 * offer date. Several rows are returned as-is for HR to choose from.
 */
export async function findEmployeeMatches(connection, { name, offerDate }) {
  const normalized = normalizePersonName(name);
  if (!normalized) return [];
  const result = await rows(
    connection,
    `SELECT EMPLOYEE_NUMBER, FULL_NAME, TO_CHAR(JOINING_DATE, 'YYYY-MM-DD') AS START_DATE,
            POSITION_NAME, DIVISION
       FROM XX_DIGI_EMP_MASTER
      WHERE CURRENT_EMP_FLAG = 'Y'
        AND UPPER(REGEXP_REPLACE(TRIM(FULL_NAME), '[[:space:]]+', ' ')) = :normalized
        AND (:offerDate IS NULL OR JOINING_DATE >= TO_DATE(:offerDate, 'YYYY-MM-DD') - 30)
      ORDER BY JOINING_DATE DESC
      FETCH FIRST 10 ROWS ONLY`,
    { normalized, offerDate: offerDate ?? null },
    { EMPLOYEE_NUMBER: ID },
  );
  return result.map((row) => ({
    empNo: row.EMPLOYEE_NUMBER,
    fullName: row.FULL_NAME,
    startDate: row.START_DATE,
    position: row.POSITION_NAME,
    division: row.DIVISION,
  }));
}

/** The latest non-cancelled orientation linked to the offer, with its activity progress. */
export async function findLinkedOrientation(connection, offerId) {
  const [row] = await rows(
    connection,
    `SELECT H.HEADER_ID, H.EMPLOYEE_NUMBER, H.STATUS,
            (SELECT COUNT(*) FROM XXZP.XXZP_NEW_HIRETRA_PROD_LINES_T L
              WHERE L.HEADER_ID = H.HEADER_ID) AS TOTAL,
            (SELECT COUNT(*) FROM XXZP.XXZP_NEW_HIRETRA_PROD_LINES_T L
              WHERE L.HEADER_ID = H.HEADER_ID AND L.ACTIVITY_STATUS = 'COMPLETED') AS COMPLETED,
            (SELECT COUNT(*) FROM XXZP.XXZP_NEW_HIRETRA_PROD_LINES_T L
              WHERE L.HEADER_ID = H.HEADER_ID AND L.ACTIVITY_STATUS = 'NOT_COMPLETED') AS NOT_COMPLETED
       FROM XXZP.XXZP_NEW_HIRETRAIN_PROD_HDR_T H
      WHERE H.OFFER_HEADER_ID = :offerId
        AND UPPER(NVL(H.STATUS, 'Draft')) <> 'CANCELLED'
      ORDER BY H.HEADER_ID DESC
      FETCH FIRST 1 ROWS ONLY`,
    { offerId },
    { HEADER_ID: ID, EMPLOYEE_NUMBER: ID },
  );
  if (!row) return null;
  return {
    headerId: row.HEADER_ID,
    empNo: row.EMPLOYEE_NUMBER,
    status: row.STATUS,
    progress: {
      total: Number(row.TOTAL),
      completed: Number(row.COMPLETED),
      notCompleted: Number(row.NOT_COMPLETED),
    },
  };
}

/** The employee's latest probation evaluation, if any. */
export async function findLatestProbation(connection, empNo) {
  const [row] = await rows(
    connection,
    `SELECT HEADER_ID, REQUEST_STATUS, TOTAL_RATING, TO_CHAR(TO_DATE, 'YYYY-MM-DD') AS TO_DATE
       FROM XXZP.XXZP_PAF_PROBATION_HEADER
      WHERE EMP_NUMBER = :empNo
      ORDER BY HEADER_ID DESC
      FETCH FIRST 1 ROWS ONLY`,
    { empNo },
    { HEADER_ID: ID },
  );
  return row
    ? {
        evaluationId: row.HEADER_ID,
        status: row.REQUEST_STATUS,
        totalRating: row.TOTAL_RATING === null ? null : Number(row.TOTAL_RATING),
        toDate: row.TO_DATE,
      }
    : null;
}

/** The candidate e-mail lives on the interview assessment; HR may correct it from the offer form. */
export async function setAssessmentEmail(connection, { intNo, candidateEmail }) {
  await connection.execute(
    `UPDATE XXZP.XXZP_INTERVW_ASSESMNT_HEADER_T
        SET CANDIDATE_EMAIL = :candidateEmail
      WHERE TO_CHAR(INT_NO) = TO_CHAR(:intNo)`,
    { intNo: String(intNo), candidateEmail },
  );
}

/**
 * Offer lifecycle: Draft (saved) -> Sent (e-mailed) -> Accepted (candidate used the e-mail link)
 * -> Completed (HR recorded the acceptance date when the candidate reported in person).
 */
export async function setStatus(connection, { headerId, status }) {
  await connection.execute(
    `UPDATE XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T SET STATUS = :status WHERE HEADER_ID = :headerId`,
    { headerId, status },
  );
}

/** The candidate accepted through the e-mailed link; only a Sent offer moves to Accepted. */
export async function markCandidateAccepted(connection, { headerId }) {
  const result = await connection.execute(
    `UPDATE XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T
        SET STATUS = 'Accepted', CANDIDATE_ACCEPTED_AT = SYSTIMESTAMP
      WHERE HEADER_ID = :headerId AND STATUS = 'Sent'`,
    { headerId },
  );
  return result.rowsAffected === 1;
}

/** Send with an explicit accept-by date: the offer keeps the date the e-mail and link use. */
export async function setAcceptByDate(connection, { headerId, acceptByDate }) {
  await connection.execute(
    `UPDATE XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T
        SET ACCEPT_BY_DATE = TO_DATE(:acceptByDate, 'YYYY-MM-DD')
      WHERE HEADER_ID = :headerId`,
    { headerId, acceptByDate },
  );
}
