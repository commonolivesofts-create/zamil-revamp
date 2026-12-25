import oracledb from 'oracledb';
import {
  EVERY_UNIT,
  parseBusinessUnits,
  withBusinessUnitColumn,
} from '../../access-control/businessUnits.js';
import { rows } from '../forms/forms.repository.js';

/*
 * Read-only people resolution for approver rules (A05). A person is a current employee of
 * XX_DIGI_EMP_MASTER (CURRENT_EMP_FLAG = 'Y'); `userId` is their ACTIVE application account in
 * XX_ZRV_USERS (null = cannot act in the portal). Supervisors follow SUPERVISOR_ID → PERSON_ID
 * (verified on Oracle TEST). Approver lists (XX_DIGI_LOOKUP_VALUES) are matched to employees only
 * by employee number (MEANING) or exact e-mail (DESCRIPTION) — never by name.
 */
const ID = { type: oracledb.STRING };
const PERSON = `e.employee_number, e.full_name, e.email_address, e.job_title, e.department,
       e.person_id, e.supervisor_id,
       (SELECT MAX(u.user_id) FROM xx_zrv_users u
         WHERE u.employee_number = e.employee_number AND u.account_status = 'ACTIVE') AS user_id`;
const FETCH = { USER_ID: ID };

const mapPerson = (row) => ({
  employeeNumber: row.EMPLOYEE_NUMBER,
  fullName: row.FULL_NAME ?? null,
  email: row.EMAIL_ADDRESS ?? null,
  jobTitle: row.JOB_TITLE ?? null,
  department: row.DEPARTMENT ?? null,
  personId: row.PERSON_ID ?? null,
  supervisorPersonId: row.SUPERVISOR_ID ?? null,
  userId: row.USER_ID ?? null,
});

/** Current employees with these numbers (duplicates are returned so callers can detect them). */
export async function employeesByNumber(connection, employeeNumber) {
  const result = await rows(
    connection,
    `SELECT ${PERSON} FROM xx_digi_emp_master e
      WHERE e.current_emp_flag = 'Y' AND e.employee_number = :employeeNumber`,
    { employeeNumber: String(employeeNumber) },
    FETCH,
  );
  return result.map(mapPerson);
}

/** Current employee identified by the creator value stored by legacy or current HR forms. */
export async function employeesByCreatorIdentity(connection, creatorIdentity) {
  const identity = String(creatorIdentity).trim();
  const result = await rows(
    connection,
    `SELECT ${PERSON} FROM xx_digi_emp_master e
      WHERE e.current_emp_flag = 'Y'
        AND (
          TRIM(TO_CHAR(e.employee_number)) = :identity
          OR TRIM(TO_CHAR(e.user_id)) = :identity
          OR EXISTS (
            SELECT 1 FROM xx_zrv_users u
             WHERE TRIM(TO_CHAR(u.user_id)) = :identity
               AND u.employee_number = e.employee_number)
        )
      ORDER BY e.employee_number`,
    { identity },
    FETCH,
  );
  return result.map(mapPerson);
}

export async function employeesByPersonId(connection, personId) {
  const result = await rows(
    connection,
    `SELECT ${PERSON} FROM xx_digi_emp_master e
      WHERE e.current_emp_flag = 'Y' AND e.person_id = :personId`,
    { personId },
    FETCH,
  );
  return result.map(mapPerson);
}

/**
 * The current employees from this person up the line of supervisors, in one round trip. A loop in
 * the line ends it; so does someone who is not a current employee.
 */
export async function supervisorLine(connection, personId) {
  const result = await rows(
    connection,
    `SELECT ${PERSON} FROM xx_digi_emp_master e
      WHERE e.current_emp_flag = 'Y' AND e.person_id IN (
              SELECT x.person_id FROM xx_digi_emp_master x
               START WITH x.person_id = :personId AND x.current_emp_flag = 'Y'
             CONNECT BY NOCYCLE x.person_id = PRIOR x.supervisor_id
                    AND x.current_emp_flag = 'Y' AND LEVEL <= 10)`,
    { personId },
    FETCH,
  );
  return result.map(mapPerson);
}

/**
 * Active application users holding an active role (role members with an employee record), each
 * with the business units their assignment is limited to (`businessUnits`, null = every unit).
 */
// TrainingHub roles (TRAINING_HUB_HR_LEAD and the others) are ordinary Zamil roles granted in
// Security Administration (server/database-changes/20261216_traininghub_roles).
export async function roleMembers(connection, roleCode) {
  const result = await withBusinessUnitColumn((withBusinessUnits) =>
    rows(
      connection,
      `SELECT ${PERSON}, m.business_units
         FROM xx_digi_emp_master e
         JOIN (SELECT u.employee_number,
                      LISTAGG(${withBusinessUnits ? `NVL(ur.business_units, '${EVERY_UNIT}')` : `'${EVERY_UNIT}'`}, ',')
                        WITHIN GROUP (ORDER BY u.user_id) AS business_units
                 FROM xx_zrv_users u
                 JOIN xx_zrv_user_roles ur ON ur.user_id = u.user_id AND ur.is_active = 1
                      AND (ur.expires_at IS NULL OR ur.expires_at > SYSTIMESTAMP)
                 JOIN xx_zrv_roles r ON r.role_id = ur.role_id AND r.is_active = 1
                WHERE r.role_code = :roleCode AND u.account_status = 'ACTIVE'
                GROUP BY u.employee_number) m ON m.employee_number = e.employee_number
        WHERE e.current_emp_flag = 'Y'
        ORDER BY e.full_name`,
      { roleCode },
      FETCH,
    ),
  );
  return result.map((row) => ({
    ...mapPerson(row),
    businessUnits: parseBusinessUnits(row.BUSINESS_UNITS),
  }));
}

/**
 * Entries of an approver list in step order, each with the current employee it identifies
 * (`person`, or null when it identifies nobody) and how it was matched.
 */
export async function lookupListEntries(connection, lookupType, lookupCode = null) {
  const exactCode =
    lookupCode === null || lookupCode === undefined || String(lookupCode).trim() === ''
      ? null
      : String(lookupCode).trim();
  const codeFilter = exactCode === null ? '' : 'AND lookup_code = :lookupCode';
  const binds = exactCode === null ? { lookupType } : { lookupType, lookupCode: exactCode };
  const entries = await rows(
    connection,
    `SELECT lookup_code, meaning, description FROM xx_digi_lookup_values
      WHERE lookup_type = :lookupType
        ${codeFilter}
        AND NVL(enabled_flag, 'Y') = 'Y'
        AND (start_date_active IS NULL OR start_date_active <= SYSDATE)
        AND (end_date_active IS NULL OR end_date_active >= TRUNC(SYSDATE))
      ORDER BY CASE WHEN REGEXP_LIKE(lookup_code, '^[0-9]+$') THEN TO_NUMBER(lookup_code) END, lookup_code`,
    binds,
  );
  const out = [];
  for (const entry of entries) {
    const meaning = entry.MEANING?.trim() ?? '';
    const email = entry.DESCRIPTION?.trim() ?? '';
    let matched = /^[A-Za-z0-9-]{1,60}$/.test(meaning)
      ? await employeesByNumber(connection, meaning)
      : [];
    let by = matched.length ? 'EMPLOYEE_NUMBER' : null;
    if (!matched.length && /^[^\s@]+@[^\s@]+$/.test(email)) {
      const result = await rows(
        connection,
        `SELECT ${PERSON} FROM xx_digi_emp_master e
          WHERE e.current_emp_flag = 'Y' AND LOWER(e.email_address) = LOWER(:email)`,
        { email },
        FETCH,
      );
      matched = result.map(mapPerson);
      by = matched.length ? 'EMAIL' : null;
    }
    out.push({ code: entry.LOOKUP_CODE, label: meaning || email, matchedBy: by, people: matched });
  }
  return out;
}
