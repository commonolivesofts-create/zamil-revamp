-- Expense Hub roles in Security Administration (idempotent; Phase 2 of the hub unification plan,
-- docs/server/rbac-hubs.md). Run 00-precheck.sql first: the EXPENSE_HUB catalogue must exist.
-- The grants match ROLE_PERMISSIONS in expensehub/packages/shared/src/permissions.ts.
--   EXPENSE_HUB_USER        open Expense Hub: own claims; line managers and approvers their steps
--   EXPENSE_HUB_ACCOUNTANT  claims of the BUs in scope, Finance dashboard, readiness, integrations
--   EXPENSE_HUB_FINANCE_AP  as Accountant, plus payables and Quick Pays
--   EXPENSE_HUB_ADMIN       setup (view and change), readiness, integrations and running jobs
-- Which business units a holder covers is set in Expense Hub (Setup -> Roles & scope). Approval
-- roles (HR Manager, Finance Manager, CEO, Accountant steps) stay in Expense Hub's setup.
MERGE INTO xx_zrv_roles dst
USING (
  SELECT 'EXPENSE_HUB_USER' AS role_code, 'Expense Hub user' AS role_name,
         'Opens Expense Hub: own claims. Line managers and approvers act on their steps.' AS description
    FROM dual
  UNION ALL
  SELECT 'EXPENSE_HUB_ACCOUNTANT', 'Expense Hub accountant',
         'Claims of the business units in scope, Finance dashboard, employee readiness and integration status.'
    FROM dual
  UNION ALL
  SELECT 'EXPENSE_HUB_FINANCE_AP', 'Expense Hub Finance AP',
         'As Accountant, plus sending claims to Fusion Payables and the Quick Pay queue.'
    FROM dual
  UNION ALL
  SELECT 'EXPENSE_HUB_ADMIN', 'Expense Hub administrator',
         'Setup (expense types, options, rules, approval roles, business-unit scope), readiness, integrations and sync jobs.'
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
    JOIN xx_zrv_app_modules m ON m.module_code = 'EXPENSE_HUB'
    JOIN xx_zrv_resources r ON r.module_id = m.module_id
    JOIN xx_zrv_permissions p ON p.resource_id = r.resource_id
   WHERE (ro.role_code = 'EXPENSE_HUB_USER'
          AND r.resource_code = 'HUB' AND p.action_code = 'VIEW')
      OR (ro.role_code = 'EXPENSE_HUB_ACCOUNTANT'
          AND r.resource_code || ':' || p.action_code IN
              ('HUB:VIEW', 'CLAIMS:VIEW', 'FINANCE_DASHBOARD:VIEW', 'PREREQUISITES:VIEW',
               'INTEGRATIONS:VIEW'))
      OR (ro.role_code = 'EXPENSE_HUB_FINANCE_AP'
          AND r.resource_code || ':' || p.action_code IN
              ('HUB:VIEW', 'CLAIMS:VIEW', 'FINANCE_DASHBOARD:VIEW', 'PREREQUISITES:VIEW',
               'INTEGRATIONS:VIEW', 'PAYABLES:MANAGE', 'QUICK_PAYS:MANAGE'))
      OR (ro.role_code = 'EXPENSE_HUB_ADMIN'
          AND r.resource_code || ':' || p.action_code IN
              ('HUB:VIEW', 'PREREQUISITES:VIEW', 'SETUP:VIEW', 'SETUP:MANAGE',
               'INTEGRATIONS:VIEW', 'INTEGRATIONS:RUN'))
) src
   ON (dst.role_id = src.role_id AND dst.permission_id = src.permission_id)
 WHEN NOT MATCHED THEN
   INSERT (role_id, permission_id, is_active)
   VALUES (src.role_id, src.permission_id, 1);

COMMIT;

-- Expected grants: USER 1, ACCOUNTANT 5, FINANCE_AP 7, ADMIN 6.
SELECT ro.role_code, COUNT(g.permission_id) AS grants,
       (SELECT COUNT(*) FROM xx_zrv_user_roles ur
         WHERE ur.role_id = ro.role_id AND ur.is_active = 1) AS members
  FROM xx_zrv_roles ro
  LEFT JOIN xx_zrv_role_permissions g ON g.role_id = ro.role_id AND g.is_active = 1
 WHERE ro.role_code LIKE 'EXPENSE\_HUB\_%' ESCAPE '\'
 GROUP BY ro.role_id, ro.role_code
 ORDER BY ro.role_code;
