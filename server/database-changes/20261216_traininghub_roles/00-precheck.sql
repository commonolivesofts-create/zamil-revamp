-- Precheck for the Training Hub roles (application schema, where the TH_* tables also live).
-- 1. The TRAINING_HUB catalogue must be registered first:
--      npm run db:rbac-register -- --target=TEST --module=TRAINING_HUB   (preview, then apply)
--    Expect 17 active permissions.
SELECT COUNT(*) AS training_hub_permissions
  FROM xx_zrv_permissions p
  JOIN xx_zrv_resources r ON r.resource_id = p.resource_id
  JOIN xx_zrv_app_modules m ON m.module_id = r.module_id
 WHERE m.module_code = 'TRAINING_HUB'
   AND p.is_active = 1 AND r.is_active = 1 AND m.is_active = 1;

-- 2. Roles that already exist (the migration leaves existing roles and grants unchanged).
SELECT role_id, role_code, role_name, is_active
  FROM xx_zrv_roles
 WHERE role_code LIKE 'TRAINING\_HUB\_%' ESCAPE '\';

-- 3. Hub role assignments that will be copied (holder has an active Zamil account) ...
SELECT r.role_code, COUNT(*) AS assignments
  FROM th_user_roles r
  JOIN th_employees t ON t.person_id = r.person_id AND t.active_flag = 'Y'
  JOIN xx_zrv_users u ON u.employee_number = t.person_number AND u.account_status = 'ACTIVE'
 GROUP BY r.role_code
 ORDER BY r.role_code;

-- 4. ... and those that cannot be (no active Zamil account): create the account first, or note
--    them for HR. They keep no access in Training Hub after the switch.
SELECT r.role_code, t.person_number, t.full_name, t.active_flag
  FROM th_user_roles r
  JOIN th_employees t ON t.person_id = r.person_id
 WHERE t.active_flag <> 'Y'
    OR NOT EXISTS (SELECT 1 FROM xx_zrv_users u
                    WHERE u.employee_number = t.person_number AND u.account_status = 'ACTIVE')
 ORDER BY r.role_code, t.full_name;
