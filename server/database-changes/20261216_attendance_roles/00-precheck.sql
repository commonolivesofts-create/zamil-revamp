-- Precheck for the Attendance System starter roles (application schema).
-- 1. The ATTENDANCE catalogue must be registered first:
--      npm run db:rbac-register -- --target=TEST --module=ATTENDANCE   (preview, then apply)
--    Expect 31 active permissions.
SELECT COUNT(*) AS attendance_permissions
  FROM xx_zrv_permissions p
  JOIN xx_zrv_resources r ON r.resource_id = p.resource_id
  JOIN xx_zrv_app_modules m ON m.module_id = r.module_id
 WHERE m.module_code = 'ATTENDANCE'
   AND p.is_active = 1 AND r.is_active = 1 AND m.is_active = 1;

-- 2. Roles that already exist (the migration leaves existing roles and grants unchanged).
SELECT role_id, role_code, role_name, is_active
  FROM xx_zrv_roles
 WHERE role_code IN ('ATTENDANCE_USER', 'ATTENDANCE_HR', 'ATTENDANCE_ADMIN');
