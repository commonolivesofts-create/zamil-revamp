import oracledb from 'oracledb';
import { randomUUID } from 'node:crypto';
import { executeRows } from '../../../database/queryHelpers.js';

// CI3 stores the APP_BU_INFO business-unit id (not the name) in XXPZ_OT_REQ_HEADER.DIVISION and
// XXPZ_OT_REQ_LINE.DIVISION. AAP and PKG were formerly IPP and FPP; only the names changed.
export const businessUnits = Object.freeze({ AAP: '300000003618177', PKG: '300000003618190' });
const OUT_ID = { dir: oracledb.BIND_OUT, type: oracledb.STRING };
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** CDATE is free text in CI3; its dominant stored form is DD-MON-YYYY (e.g. 05-MAR-2026). */
export function legacyDate(isoDate) {
  const [year, month, day] = isoDate.split('-');
  return `${day}-${MONTHS[Number(month) - 1]}-${year}`;
}

/** The signed-in user's single active legacy employee identity (same mapping as MDF). */
export async function requester(connection, userId) {
  const [row] = await executeRows(
    connection,
    `SELECT TO_CHAR(MAX(e.user_id)) AS OWNER_ID,
       MAX(e.full_name) AS REQUESTOR_NAME, MAX(e.email_address) AS REQUESTOR_EMAIL,
       MAX(e.supervisor_name) AS MANAGER_NAME
     FROM xx_digi_emp_master e
     JOIN xx_zrv_users u ON u.employee_number = e.employee_number
     WHERE u.user_id = :userId AND e.current_emp_flag = 'Y'
     HAVING COUNT(DISTINCT e.user_id) = 1
       AND COUNT(DISTINCT e.employee_number) = 1
       AND COUNT(DISTINCT e.full_name) = 1`,
    { userId },
  );
  return row?.OWNER_ID ? row : null;
}

/** Owner binds: revamp rows carry ATTRIBUTE4; legacy CI3 rows are matched by requester email. */
export const viewerOf = (profile) => ({
  owner: profile.OWNER_ID,
  email: profile.REQUESTOR_EMAIL ? String(profile.REQUESTOR_EMAIL).trim().toUpperCase() : null,
});

const OWNED = `(h.attribute4 = :owner
  OR (h.attribute4 IS NULL AND UPPER(TRIM(h.requestor_email)) = :email))`;

const EMPLOYEE_COLUMNS = `e.employee_number AS "employeeNumber", MAX(e.full_name) AS "name",
  MAX(e.department) AS "department", MAX(e.job_title) AS "jobTitle"`;

/** Active employees by number prefix or name fragment (at most 25), or one exact number. */
export async function employees(connection, { q, employeeNumber }) {
  if (employeeNumber) {
    return executeRows(
      connection,
      `SELECT ${EMPLOYEE_COLUMNS} FROM xx_digi_emp_master e
       WHERE e.current_emp_flag = 'Y' AND e.employee_number = :employeeNumber
       GROUP BY e.employee_number`,
      { employeeNumber },
    );
  }
  return executeRows(
    connection,
    `SELECT ${EMPLOYEE_COLUMNS} FROM xx_digi_emp_master e
     WHERE e.current_emp_flag = 'Y'
       AND (:q IS NULL OR INSTR(e.employee_number, :q) = 1
         OR INSTR(UPPER(e.full_name), UPPER(:q)) > 0)
     GROUP BY e.employee_number
     ORDER BY LENGTH(e.employee_number), e.employee_number
     FETCH FIRST 25 ROWS ONLY`,
    { q: q || null },
  );
}

/** Resolves each line's employee server-side; unknown or inactive numbers are rejected. */
export async function verifiedLines(connection, lines) {
  const numbers = [...new Set(lines.map((line) => line.employeeNumber))];
  const binds = Object.fromEntries(numbers.map((number, index) => [`e${index}`, number]));
  const rows = await executeRows(
    connection,
    `SELECT ${EMPLOYEE_COLUMNS} FROM xx_digi_emp_master e
     WHERE e.current_emp_flag = 'Y'
       AND e.employee_number IN (${numbers.map((_, index) => `:e${index}`).join(', ')})
     GROUP BY e.employee_number`,
    binds,
  );
  const found = new Map(rows.map((row) => [String(row.employeeNumber), row]));
  const result = [];
  for (const [index, line] of lines.entries()) {
    const employee = found.get(line.employeeNumber);
    if (!employee) {
      return {
        error: 'Employee number is not an active employee.',
        field: `lines[${index}].employeeNumber`,
      };
    }
    result.push({
      line: index + 1,
      employeeNumber: line.employeeNumber,
      name: employee.name,
      department: employee.department,
      jobAssignment: employee.jobTitle,
      workAssignment: line.workAssignment,
      date: legacyDate(line.date),
    });
  }
  return { lines: result };
}

export async function insertHeader(connection, { profile, division }) {
  const result = await connection.execute(
    `INSERT INTO XXZP.XXPZ_OT_REQ_HEADER
       (UUID, DIVISION, REQUEST_FROM, REQUSTED_TO, CREATION_BY, CREATION_ON,
        REQUESTOR_EMAIL, ATTRIBUTE4)
     VALUES (:uuid, :division, :requester, :manager, :requester, TRUNC(SYSDATE),
        :email, :owner)
     RETURNING HEADER_ID INTO :headerId`,
    {
      uuid: randomUUID(),
      division: businessUnits[division],
      requester: profile.REQUESTOR_NAME,
      manager: profile.MANAGER_NAME ?? null,
      email: profile.REQUESTOR_EMAIL ?? null,
      owner: profile.OWNER_ID,
      headerId: OUT_ID,
    },
  );
  return result.outBinds.headerId[0];
}

/** Locks an owned header for update; the caller checks that it is still a draft. */
export async function lockDraft(connection, viewer, id) {
  const [row] = await executeRows(
    connection,
    `SELECT TO_CHAR(h.header_id) AS "id", h.status AS "status"
     FROM XXZP.XXPZ_OT_REQ_HEADER h
     WHERE h.header_id = :id AND ${OWNED}
     FOR UPDATE`,
    { id, owner: viewer.owner, email: viewer.email },
  );
  return row ?? null;
}

/** Persists the header division (CI3 did not) and removes the lines to be replaced. */
export async function updateHeader(connection, { id, division, profile }) {
  await connection.execute(
    `UPDATE XXZP.XXPZ_OT_REQ_HEADER
     SET DIVISION = :division, UPDATED_BY = :updatedBy, UPDATED_ON = SYSDATE
     WHERE HEADER_ID = :id AND STATUS IS NULL`,
    { id, division: businessUnits[division], updatedBy: profile.REQUESTOR_NAME },
  );
  await connection.execute('DELETE FROM XXZP.XXPZ_OT_REQ_LINE WHERE HEADER_ID = :id', { id });
}

export async function insertLines(connection, { headerId, division, profile, lines }) {
  for (const line of lines) {
    await connection.execute(
      `INSERT INTO XXZP.XXPZ_OT_REQ_LINE
         (HEADER_ID, UUID, SERIAL_NO, EMP_NO, RNAME, DEPARTMENT, JOB_ASS, WORK_ASS, CDATE,
          DIVISION, CREATION_BY, CREATION_ON)
       VALUES (:headerId, :uuid, :serial, :employeeNumber, :name, :department, :jobAssignment,
          :workAssignment, :cdate, :division, :createdBy, SYSDATE)`,
      {
        headerId,
        uuid: randomUUID(),
        serial: line.line,
        employeeNumber: line.employeeNumber,
        name: line.name,
        department: line.department,
        jobAssignment: line.jobAssignment,
        workAssignment: line.workAssignment,
        cdate: line.date,
        division: businessUnits[division],
        createdBy: profile.REQUESTOR_NAME,
      },
    );
  }
}

// Older CI3 rows store the payroll code instead of the BU id: IBM = AAP BU, Z3P = PKG BU (owner
// confirmed). New rows store the BU id, as CI3 does today.
const legacyDivisions = Object.freeze({ AAP: 'IBM', PKG: 'Z3P' });
const DIVISION = `DECODE(h.division,'${businessUnits.AAP}','AAP','${legacyDivisions.AAP}','AAP',
  '${businessUnits.PKG}','PKG','${legacyDivisions.PKG}','PKG')`;
const HEADER = `TO_CHAR(h.header_id) AS "id", 'OTR-' || h.header_id AS "reference",
  h.request_from AS "from", h.requsted_to AS "to", h.creation_by AS "createdBy",
  TO_CHAR(h.creation_on,'YYYY-MM-DD') AS "created", NVL(TRIM(h.status),'Draft') AS "status",
  ${DIVISION} AS "division"`;

export async function report(connection, viewer, query) {
  const { page, limit, q, division, status, dateFrom, dateTo } = query;
  const conditions = [OWNED];
  const binds = { owner: viewer.owner, email: viewer.email };
  if (q) {
    conditions.push(`(INSTR(UPPER(h.request_from),UPPER(:q)) > 0
      OR INSTR(UPPER(h.requsted_to),UPPER(:q)) > 0
      OR INSTR(UPPER(h.creation_by),UPPER(:q)) > 0
      OR TO_CHAR(h.header_id) = REGEXP_REPLACE(UPPER(:q),'^OTR-',''))`);
    binds.q = q;
  }
  if (division) {
    conditions.push('h.division IN (:division, :legacyDivision)');
    binds.division = businessUnits[division];
    binds.legacyDivision = legacyDivisions[division];
  }
  if (status) {
    conditions.push("NVL(TRIM(h.status),'Draft') = :status");
    binds.status = status;
  }
  if (dateFrom) {
    conditions.push("h.creation_on >= TO_DATE(:dateFrom,'YYYY-MM-DD')");
    binds.dateFrom = dateFrom;
  }
  if (dateTo) {
    conditions.push("h.creation_on < TO_DATE(:dateTo,'YYYY-MM-DD') + 1");
    binds.dateTo = dateTo;
  }
  const source = `FROM XXZP.XXPZ_OT_REQ_HEADER h WHERE ${conditions.join(' AND ')}`;
  const [count] = await executeRows(connection, `SELECT COUNT(*) AS TOTAL ${source}`, binds);
  const items = await executeRows(
    connection,
    `
    WITH selected AS (SELECT ${HEADER}, h.header_id
      ${source} ORDER BY h.header_id DESC OFFSET :skip ROWS FETCH NEXT :pageSize ROWS ONLY)
    SELECT s."id",s."reference",s."from",s."to",s."createdBy",s."created",s."status",s."division",
      (SELECT COUNT(*) FROM XXZP.XXPZ_OT_REQ_LINE l WHERE l.header_id = s.header_id) AS "employees",
      w.pending AS "pending", w.started AS "started", w.finished AS "finished", w.last_action AS "lastAction"
    FROM selected s OUTER APPLY (
      SELECT MAX(CASE WHEN status='Open' AND type_param IS NULL THEN to_user END) pending,
        TO_CHAR(MIN(begin_date),'YYYY-MM-DD') started,
        CASE WHEN COUNT(CASE WHEN status='Open' THEN 1 END)=0 THEN TO_CHAR(MAX(end_date),'YYYY-MM-DD') END finished,
        MAX(CASE WHEN status='Close' THEN CASE mail_status WHEN 'Accept' THEN from_user || ' - Approved'
          WHEN 'Reject' THEN to_user || ' - Rejected' ELSE from_user END END)
          KEEP (DENSE_RANK LAST ORDER BY CASE WHEN status='Close' THEN notification_id END NULLS FIRST) last_action
      FROM XXPHP_WORKFLOW WHERE msg_type='OTR' AND user_key=TO_CHAR(s.header_id)
    ) w ORDER BY s.header_id DESC`,
    { ...binds, skip: (page - 1) * limit, pageSize: limit },
  );
  return { items, total: count.TOTAL, page, limit };
}

/**
 * One request. With `scoped` false it is read for a verified Workflow Manager V2 participant
 * (no owner filter); `isOwner` is still computed against the viewer.
 */
export async function detail(connection, viewer, id, { scoped = true } = {}) {
  const from = `FROM XXZP.XXPZ_OT_REQ_HEADER h WHERE h.header_id = :id${scoped ? ` AND ${OWNED}` : ''}`;
  const scopeBinds = scoped ? { id, owner: viewer.owner, email: viewer.email } : { id };
  const [record] = await executeRows(
    connection,
    `SELECT ${HEADER},
       CASE WHEN ${OWNED} THEN 1 ELSE 0 END AS "isOwner",
       NVL(TRIM(h.production_manager),'Draft') AS "productionManager",
       NVL(TRIM(h.operation_manager),'Draft') AS "operationManager",
       NVL(TRIM(h.admin_manager),'Draft') AS "adminManager"
     ${from}`,
    { id, owner: viewer.owner, email: viewer.email },
  );
  if (!record) return null;
  const { isOwner, productionManager, operationManager, adminManager, ...header } = record;
  const lines = await executeRows(
    connection,
    `SELECT l.serial_no AS "line", TO_CHAR(l.emp_no) AS "employeeNumber", l.rname AS "name",
       l.department AS "department", l.job_ass AS "jobAssignment",
       l.work_ass AS "workAssignment", l.cdate AS "date"
     FROM XXZP.XXPZ_OT_REQ_LINE l
     WHERE l.header_id IN (SELECT h.header_id ${from}) ORDER BY l.serial_no`,
    scopeBinds,
  );
  const history = await executeRows(
    connection,
    `SELECT w.to_user AS "recipient", w.mail_status AS "action",
       w.status AS "status", TO_CHAR(w.begin_date,'YYYY-MM-DD HH24:MI') AS "started",
       TO_CHAR(w.end_date,'YYYY-MM-DD HH24:MI') AS "finished"
     FROM XXPHP_WORKFLOW w
     WHERE w.msg_type='OTR' AND w.user_key IN (SELECT TO_CHAR(h.header_id) ${from})
     ORDER BY w.notification_id`,
    scopeBinds,
  );
  return {
    ...header,
    isOwner: Number(isOwner) === 1,
    lines,
    approvals: { productionManager, operationManager, adminManager },
    history,
  };
}
