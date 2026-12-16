-- Attendance System starter roles and their grants (idempotent; Phase 2 of the hub unification
-- plan, docs/server/rbac-hubs.md). Run 00-precheck.sql first: the ATTENDANCE catalogue must exist.
--   ATTENDANCE_USER   open the system: Manager View for line managers (own team only)
--   ATTENDANCE_HR     every page and export, no changes (VIEW and EXPORT actions)
--   ATTENDANCE_ADMIN  everything: setup changes, processing, uploads, payroll adjustments
-- Assign users to these roles in Security Administration (User roles).
MERGE INTO xx_zrv_roles dst
USING (
  SELECT 'ATTENDANCE_USER' AS role_code, 'Attendance user' AS role_name,
         'Opens the Attendance System. Line managers see their own team in the Manager View.' AS description
    FROM dual
  UNION ALL
  SELECT 'ATTENDANCE_HR', 'Attendance HR',
         'Every Attendance System page and export, without changing data.'
    FROM dual
  UNION ALL
  SELECT 'ATTENDANCE_ADMIN', 'Attendance administrator',
         'Everything in the Attendance System: setup, processing, uploads and payroll adjustments.'
    FROM dual
) src
   ON (dst.role_code = src.role_code)
 WHEN NOT MATCHED THEN
   INSERT (role_code, role_name, description, is_active, created_by)
   VALUES (src.role_code, src.role_name, src.description, 1, NULL);

MERGE INTO xx_zrv_role_permissions dst
USING (
  SELECT ro.role_id, p.permission_id
    FROM xx_zrv_roles ro
    JOIN xx_zrv_app_modules m ON m.module_code = 'ATTENDANCE'
    JOIN xx_zrv_resources r ON r.module_id = m.module_id
    JOIN xx_zrv_permissions p ON p.resource_id = r.resource_id
   WHERE (ro.role_code = 'ATTENDANCE_USER' AND r.resource_code = 'HUB' AND p.action_code = 'VIEW')
      OR (ro.role_code = 'ATTENDANCE_HR' AND p.action_code IN ('VIEW', 'EXPORT'))
      OR (ro.role_code = 'ATTENDANCE_ADMIN')
) src
   ON (dst.role_id = src.role_id AND dst.permission_id = src.permission_id)
 WHEN NOT MATCHED THEN
   INSERT (role_id, permission_id, is_active)
   VALUES (src.role_id, src.permission_id, 1);

COMMIT;

-- Expected: ATTENDANCE_USER 1, ATTENDANCE_HR 24, ATTENDANCE_ADMIN 31 active grants.
SELECT ro.role_code, COUNT(g.permission_id) AS grants
  FROM xx_zrv_roles ro
  LEFT JOIN xx_zrv_role_permissions g ON g.role_id = ro.role_id AND g.is_active = 1
 WHERE ro.role_code IN ('ATTENDANCE_USER', 'ATTENDANCE_HR', 'ATTENDANCE_ADMIN')
 GROUP BY ro.role_code
 ORDER BY ro.role_code;
