import { searchPattern } from '../../../database/queryHelpers.js';
import { rows } from '../forms/forms.repository.js';

/*
 * Read-only people and role directory for the workflow designer: current employees
 * (XX_DIGI_EMP_MASTER, CURRENT_EMP_FLAG = 'Y') with whether they hold an active application
 * account (XX_ZRV_USERS) — only account holders can act on tasks — and active RBAC roles.
 */
const EMPLOYEE_COLUMNS = `e.employee_number, e.full_name, e.job_title, e.department, e.division,
       CASE WHEN EXISTS (SELECT 1 FROM xx_zrv_users u WHERE u.employee_number = e.employee_number
                          AND u.account_status = 'ACTIVE') THEN 'Y' ELSE 'N' END AS has_account`;

const mapEmployee = (row) => ({
  employeeNumber: row.EMPLOYEE_NUMBER,
  fullName: row.FULL_NAME ?? null,
  jobTitle: row.JOB_TITLE ?? null,
  department: row.DEPARTMENT ?? null,
  division: row.DIVISION ?? null,
  hasAccount: row.HAS_ACCOUNT === 'Y',
});

export async function searchEmployees(connection, { search, limit }) {
  const result = await rows(
    connection,
    `SELECT ${EMPLOYEE_COLUMNS} FROM xx_digi_emp_master e
      WHERE e.current_emp_flag = 'Y'
        AND (e.employee_number = :exact OR UPPER(e.full_name) LIKE :pattern ESCAPE '\\')
      ORDER BY e.full_name
      FETCH FIRST :limit ROWS ONLY`,
    {
      exact: search,
      pattern: searchPattern(search),
      limit,
    },
  );
  return result.map(mapEmployee);
}

/** Current employees among the given numbers (to check named approvers). */
export async function findEmployees(connection, employeeNumbers) {
  if (!employeeNumbers.length) return [];
  const binds = Object.fromEntries(employeeNumbers.map((n, i) => [`e${i}`, n]));
  const result = await rows(
    connection,
    `SELECT ${EMPLOYEE_COLUMNS} FROM xx_digi_emp_master e
      WHERE e.current_emp_flag = 'Y'
        AND e.employee_number IN (${employeeNumbers.map((_, i) => `:e${i}`).join(', ')})`,
    binds,
  );
  return result.map(mapEmployee);
}

export async function listRoles(connection) {
  const result = await rows(
    connection,
    `SELECT r.role_code, r.role_name,
            (SELECT COUNT(*) FROM xx_zrv_user_roles ur
              WHERE ur.role_id = r.role_id AND ur.is_active = 1
                AND (ur.expires_at IS NULL OR ur.expires_at > SYSTIMESTAMP)) AS member_count
       FROM xx_zrv_roles r
      WHERE r.is_active = 1
      ORDER BY r.role_name`,
  );
  return result.map((row) => ({
    roleCode: row.ROLE_CODE,
    roleName: row.ROLE_NAME,
    memberCount: row.MEMBER_COUNT,
  }));
}

/** Lookup types of XX_DIGI_LOOKUP_VALUES that exist with at least one enabled value. */
export async function existingLookupTypes(connection, lookupTypes) {
  if (!lookupTypes.length) return [];
  const binds = Object.fromEntries(lookupTypes.map((t, i) => [`t${i}`, t]));
  const result = await rows(
    connection,
    `SELECT DISTINCT lookup_type FROM xx_digi_lookup_values
      WHERE lookup_type IN (${lookupTypes.map((_, i) => `:t${i}`).join(', ')})
        AND NVL(enabled_flag, 'Y') = 'Y'`,
    binds,
  );
  return result.map((row) => row.LOOKUP_TYPE);
}

/** Active lookup rows among the configured (type, code) pairs. */
export async function existingLookupEntries(connection, entries) {
  if (!entries.length) return [];
  const binds = {};
  const predicates = entries.map(({ lookupType, lookupCode }, i) => {
    binds[`t${i}`] = lookupType;
    binds[`c${i}`] = lookupCode;
    return `(lookup_type = :t${i} AND lookup_code = :c${i})`;
  });
  const result = await rows(
    connection,
    `SELECT DISTINCT lookup_type, lookup_code FROM xx_digi_lookup_values
      WHERE (${predicates.join(' OR ')})
        AND NVL(enabled_flag, 'Y') = 'Y'
        AND (start_date_active IS NULL OR start_date_active <= SYSDATE)
        AND (end_date_active IS NULL OR end_date_active >= TRUNC(SYSDATE))`,
    binds,
  );
  return result.map((row) => ({
    lookupType: row.LOOKUP_TYPE,
    lookupCode: String(row.LOOKUP_CODE),
  }));
}
