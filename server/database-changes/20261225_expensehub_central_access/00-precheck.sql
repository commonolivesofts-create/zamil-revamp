-- Precheck: Expense Hub gives up its own roles, scopes and approval settings.
-- Only for a database that ran the first version of 20261224_expensehub_tables (TEST). A new
-- database never had these tables: skip this folder there.
-- 1. EXPENSE_HUB.AUDIT:MANAGE is registered (npm run db:rbac-register … --module=EXPENSE_HUB):
SELECT COUNT(*) AS audit_permission
  FROM xx_zrv_permissions p
  JOIN xx_zrv_resources r ON r.resource_id = p.resource_id
  JOIN xx_zrv_app_modules m ON m.module_id = r.module_id
 WHERE m.module_code = 'EXPENSE_HUB' AND r.resource_code = 'AUDIT' AND p.action_code = 'MANAGE'
   AND p.is_active = 1 AND r.is_active = 1;

-- 2. 20261216_expensehub_roles was run again after that (5 roles, ACCOUNTANT with 6 grants).
SELECT role_code FROM xx_zrv_roles WHERE role_code LIKE 'EXPENSE\_HUB\_%' ESCAPE '\' ORDER BY 1;

-- 3. The old assignments and scopes that 01-migration.sql copies:
SELECT e.person_number, a.role_code, a.business_unit, a.is_backup, a.end_date
  FROM eh_role_assignments a JOIN eh_employees e ON e.person_id = a.person_id
 ORDER BY a.role_code, e.person_number;

-- 4. No claim is in approval with the old steps. Expect 0:
SELECT COUNT(*) AS claims_in_old_approval FROM eh_reports
 WHERE status IN ('PENDING_APPROVAL', 'PENDING_AUDIT');
