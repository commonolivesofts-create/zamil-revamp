-- Precheck for the Expense Hub roles (application schema).
-- 1. The EXPENSE_HUB catalogue must be registered first:
--      npm run db:rbac-register -- --target=TEST --module=EXPENSE_HUB   (preview, then apply)
--    Expect 10 active permissions.
SELECT COUNT(*) AS expense_hub_permissions
  FROM xx_zrv_permissions p
  JOIN xx_zrv_resources r ON r.resource_id = p.resource_id
  JOIN xx_zrv_app_modules m ON m.module_id = r.module_id
 WHERE m.module_code = 'EXPENSE_HUB'
   AND p.is_active = 1 AND r.is_active = 1 AND m.is_active = 1;

-- 2. Roles that already exist (the migration leaves existing roles and grants unchanged).
SELECT role_id, role_code, role_name, is_active
  FROM xx_zrv_roles
 WHERE role_code LIKE 'EXPENSE\_HUB\_%' ESCAPE '\';

-- No assignments are copied: ExpenseHub still keeps its data in memory (D-33), so its old
-- FINANCE_AP / SYS_ADMIN holders are not in Oracle. Assign the roles in Security Administration.
