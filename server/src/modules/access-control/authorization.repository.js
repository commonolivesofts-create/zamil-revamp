import oracledb from 'oracledb';
import { EVERY_UNIT, permissionBusinessUnits, withBusinessUnitColumn } from './businessUnits.js';

const ID_AS_STRING = { type: oracledb.STRING };
const NOT_EXPIRED = (alias) =>
  `(${alias}.expires_at IS NULL OR ${alias}.expires_at > SYSTIMESTAMP)`;

/*
 * Effective-permission building blocks for permission row `p` and user `:userId` (approved
 * precedence, rbac-schema/README): an active, unexpired DENY override always denies; an active,
 * unexpired ALLOW override or a role grant (active, unexpired membership of an active role with an
 * active role grant) allows; nothing else allows (default deny). Module, resource and permission
 * must all be active.
 */
// `user` is the SQL for the user id: the `:userId` bind by default, or a column (for example
// `u.user_id`) when listing every user who holds a permission.
export const overrideExistsSql = (effect, user = ':userId') => `EXISTS (
    SELECT 1 FROM xx_zrv_user_permission_overrides o
     WHERE o.user_id = ${user} AND o.permission_id = p.permission_id
       AND o.is_active = 1 AND o.override_effect = '${effect === 'DENY' ? 'DENY' : 'ALLOW'}'
       AND ${NOT_EXPIRED('o')})`;

export const roleGrantExistsSql = (user = ':userId') => `EXISTS (
    SELECT 1 FROM xx_zrv_user_roles ur
      JOIN xx_zrv_roles r ON r.role_id = ur.role_id
      JOIN xx_zrv_role_permissions rp ON rp.role_id = r.role_id AND rp.permission_id = p.permission_id
     WHERE ur.user_id = ${user} AND ur.is_active = 1 AND r.is_active = 1 AND rp.is_active = 1
       AND ${NOT_EXPIRED('ur')})`;

export const ROLE_GRANT_EXISTS_SQL = roleGrantExistsSql();

const CATALOG_JOIN = `
  FROM xx_zrv_permissions p
  JOIN xx_zrv_resources res ON res.resource_id = p.resource_id
  JOIN xx_zrv_app_modules m ON m.module_id = res.module_id`;

export const PERMISSION_DECISION_SQL = `
  SELECT p.permission_id,
         CASE WHEN p.is_active = 1 AND res.is_active = 1 AND m.is_active = 1 THEN 1 ELSE 0 END
           AS catalog_active,
         CASE WHEN ${overrideExistsSql('DENY')} THEN 1 ELSE 0 END AS denied,
         CASE WHEN ${overrideExistsSql('ALLOW')} THEN 1 ELSE 0 END AS allowed_by_override,
         CASE WHEN ${ROLE_GRANT_EXISTS_SQL} THEN 1 ELSE 0 END AS allowed_by_role
  ${CATALOG_JOIN}
   WHERE m.module_code = :moduleCode AND res.resource_code = :resourceCode
     AND p.action_code = :actionCode`;

/**
 * Facts needed to decide one permission for one user, evaluated in Oracle on every request (no
 * cache, so a revocation is effective on the next request). Null when the permission is unknown.
 */
export async function findPermissionDecision(
  connection,
  { userId, moduleCode, resourceCode, actionCode },
) {
  const result = await connection.execute(
    PERMISSION_DECISION_SQL,
    { userId, moduleCode, resourceCode, actionCode },
    { outFormat: oracledb.OUT_FORMAT_OBJECT, fetchInfo: { PERMISSION_ID: ID_AS_STRING } },
  );
  const [row] = result.rows;
  if (!row) return null;
  return {
    permissionId: row.PERMISSION_ID,
    catalogActive: row.CATALOG_ACTIVE === 1,
    denied: row.DENIED === 1,
    allowedByOverride: row.ALLOWED_BY_OVERRIDE === 1,
    allowedByRole: row.ALLOWED_BY_ROLE === 1,
  };
}

// LISTAGG joins the limits of every assignment that grants the permission; one without a limit
// ("*") makes it unlimited, and so does an ALLOW override (parseBusinessUnits).
const BUSINESS_UNITS_SQL = `CASE WHEN ${overrideExistsSql('ALLOW')} THEN NULL ELSE (
           SELECT LISTAGG(NVL(lur.business_units, '${EVERY_UNIT}'), ',') WITHIN GROUP (ORDER BY lur.role_id)
             FROM xx_zrv_user_roles lur
             JOIN xx_zrv_roles lr ON lr.role_id = lur.role_id AND lr.is_active = 1
             JOIN xx_zrv_role_permissions lrp ON lrp.role_id = lr.role_id
                  AND lrp.permission_id = p.permission_id AND lrp.is_active = 1
            WHERE lur.user_id = :userId AND lur.is_active = 1 AND ${NOT_EXPIRED('lur')}) END`;

const effectivePermissionsSql = (withBusinessUnits) => `
  SELECT m.module_code, res.resource_code, p.action_code, p.permission_id,
         CASE WHEN ${ROLE_GRANT_EXISTS_SQL} THEN 1 ELSE 0 END AS via_role,
         CASE WHEN ${overrideExistsSql('ALLOW')} THEN 1 ELSE 0 END AS via_override,
         ${withBusinessUnits ? BUSINESS_UNITS_SQL : 'NULL'} AS business_units
  ${CATALOG_JOIN}
   WHERE p.is_active = 1 AND res.is_active = 1 AND m.is_active = 1
     AND NOT ${overrideExistsSql('DENY')}
     AND (${ROLE_GRANT_EXISTS_SQL} OR ${overrideExistsSql('ALLOW')})
   ORDER BY m.module_code, res.resource_code, p.action_code
   FETCH FIRST 1000 ROWS ONLY`;

/**
 * Every permission the user effectively holds (bounded to 1,000). `businessUnits` is null when the
 * permission covers all of them, otherwise the units its role assignments are limited to.
 */
export async function listEffectivePermissions(connection, userId) {
  const result = await withBusinessUnitColumn((withBusinessUnits) =>
    connection.execute(
      effectivePermissionsSql(withBusinessUnits),
      { userId },
      { outFormat: oracledb.OUT_FORMAT_OBJECT, fetchInfo: { PERMISSION_ID: ID_AS_STRING } },
    ),
  );
  return result.rows.map((row) => ({
    permissionId: row.PERMISSION_ID,
    moduleCode: row.MODULE_CODE,
    resourceCode: row.RESOURCE_CODE,
    actionCode: row.ACTION_CODE,
    viaRole: row.VIA_ROLE === 1,
    viaOverride: row.VIA_OVERRIDE === 1,
    businessUnits: permissionBusinessUnits(row.MODULE_CODE, row.BUSINESS_UNITS),
  }));
}

const permissionHoldersSql = (keys, withBusinessUnits) => `
  WITH wanted AS (
    SELECT p.permission_id, m.module_code,
           m.module_code || '.' || res.resource_code || ':' || p.action_code AS permission_key
    ${CATALOG_JOIN}
     WHERE p.is_active = 1 AND res.is_active = 1 AND m.is_active = 1
       AND m.module_code || '.' || res.resource_code || ':' || p.action_code IN (${keys})),
  grants (permission_id, module_code, permission_key, user_id, business_units) AS (
    SELECT w.permission_id, w.module_code, w.permission_key, ur.user_id,
           ${withBusinessUnits ? `NVL(ur.business_units, '${EVERY_UNIT}')` : `'${EVERY_UNIT}'`}
      FROM wanted w
      JOIN xx_zrv_role_permissions rp ON rp.permission_id = w.permission_id AND rp.is_active = 1
      JOIN xx_zrv_roles r ON r.role_id = rp.role_id AND r.is_active = 1
      JOIN xx_zrv_user_roles ur ON ur.role_id = r.role_id AND ur.is_active = 1
           AND ${NOT_EXPIRED('ur')}
     UNION ALL
    SELECT w.permission_id, w.module_code, w.permission_key, o.user_id, '${EVERY_UNIT}'
      FROM wanted w
      JOIN xx_zrv_user_permission_overrides o ON o.permission_id = w.permission_id
           AND o.is_active = 1 AND o.override_effect = 'ALLOW' AND ${NOT_EXPIRED('o')})
  SELECT p.module_code, p.permission_key, u.user_id, u.employee_number, p.business_units
    FROM grants p
    JOIN xx_zrv_users u ON u.user_id = p.user_id AND u.account_status = 'ACTIVE'
   WHERE NOT ${overrideExistsSql('DENY', 'u.user_id')}
   ORDER BY p.permission_key, u.user_id`;

/**
 * The active accounts that hold each permission (`MODULE.RESOURCE:ACTION`), by the same rules as
 * every access check. One row per permission and person; `businessUnits` as above.
 */
export async function listPermissionHolders(connection, permissionKeys) {
  const wanted = [...new Set(permissionKeys)];
  if (!wanted.length) return [];
  const binds = Object.fromEntries(wanted.map((key, i) => [`k${i}`, key]));
  const keys = wanted.map((_, i) => `:k${i}`).join(', ');
  const result = await withBusinessUnitColumn((withBusinessUnits) =>
    connection.execute(permissionHoldersSql(keys, withBusinessUnits), binds, {
      outFormat: oracledb.OUT_FORMAT_OBJECT,
      fetchInfo: { USER_ID: ID_AS_STRING },
    }),
  );
  const holders = new Map();
  for (const row of result.rows) {
    const key = `${row.PERMISSION_KEY}|${row.USER_ID}`;
    const known = holders.get(key);
    if (known) known.list += `,${row.BUSINESS_UNITS}`;
    else holders.set(key, { row, list: row.BUSINESS_UNITS });
  }
  return [...holders.values()].map(({ row, list }) => ({
    permission: row.PERMISSION_KEY,
    employeeNumber: row.EMPLOYEE_NUMBER,
    userId: row.USER_ID,
    businessUnits: permissionBusinessUnits(row.MODULE_CODE, list),
  }));
}
