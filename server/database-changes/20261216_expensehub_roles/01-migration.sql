-- Expense Hub roles in Security Administration (idempotent; Phase 2 of the hub unification plan,
-- docs/server/rbac-hubs.md). Run 00-precheck.sql first: the EXPENSE_HUB catalogue must exist.
-- Every Expense Hub permission is granted here; Expense Hub keeps no roles of its own (2026-12-25,
-- docs/expensehub/merge/WORKFLOW-AND-ACCESS.md).
--   EXPENSE_HUB_USER          open Expense Hub: own claims
--   EXPENSE_HUB_ACCOUNTANT    claims, Finance dashboard, readiness, integrations, expense audit;
--                             also the Accountant level of the approval workflow
--   EXPENSE_HUB_FINANCE_AP    Finance pages, plus payables and Quick Pays
--   EXPENSE_HUB_ADMIN         setup (view and change), readiness, integrations and running jobs
--   EXPENSE_HUB_FIN_APPROVER  the Finance Manager level of the approval workflow
-- USER and the two approving roles also get WORKFLOW_MANAGER_V2.WORKLIST:VIEW: claims are decided, and
-- withdrawn by the claimant, through Workflow Manager V2.
-- The business units a holder covers are set on the role assignment. Run 01-migration.sql of
-- 20261225_role_business_units for that column.
MERGE INTO xx_zrv_roles dst
USING (
  SELECT 'EXPENSE_HUB_USER' AS role_code, 'Expense Hub user' AS role_name,
         'Opens Expense Hub: own expenses and claims.' AS description
    FROM dual
  UNION ALL
  SELECT 'EXPENSE_HUB_ACCOUNTANT', 'Expense Hub accountant',
         'Audits and approves claims, and sees claims, the Finance dashboard, employee readiness and integration status.'
    FROM dual
  UNION ALL
  SELECT 'EXPENSE_HUB_FINANCE_AP', 'Expense Hub Finance AP',
         'Sends claims to Fusion Payables and works the Quick Pay queue; sees claims, the Finance dashboard, employee readiness and integration status.'
    FROM dual
  UNION ALL
  SELECT 'EXPENSE_HUB_ADMIN', 'Expense Hub administrator',
         'Setup (expense types, options, audit rules), employee readiness, integrations and sync jobs.'
    FROM dual
  UNION ALL
  SELECT 'EXPENSE_HUB_FIN_APPROVER', 'Expense Hub finance approver',
         'Approves claims at the Finance Manager level of the approval workflow.'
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
   WHERE (ro.role_code IN ('EXPENSE_HUB_USER', 'EXPENSE_HUB_FIN_APPROVER')
          AND r.resource_code = 'HUB' AND p.action_code = 'VIEW')
      OR (ro.role_code = 'EXPENSE_HUB_ACCOUNTANT'
          AND r.resource_code || ':' || p.action_code IN
              ('HUB:VIEW', 'CLAIMS:VIEW', 'FINANCE_DASHBOARD:VIEW', 'PREREQUISITES:VIEW',
               'INTEGRATIONS:VIEW', 'AUDIT:MANAGE'))
      OR (ro.role_code = 'EXPENSE_HUB_FINANCE_AP'
          AND r.resource_code || ':' || p.action_code IN
              ('HUB:VIEW', 'CLAIMS:VIEW', 'FINANCE_DASHBOARD:VIEW', 'PREREQUISITES:VIEW',
               'INTEGRATIONS:VIEW', 'PAYABLES:MANAGE', 'QUICK_PAYS:MANAGE'))
      OR (ro.role_code = 'EXPENSE_HUB_ADMIN'
          AND r.resource_code || ':' || p.action_code IN
              ('HUB:VIEW', 'PREREQUISITES:VIEW', 'SETUP:VIEW', 'SETUP:MANAGE',
               'INTEGRATIONS:VIEW', 'INTEGRATIONS:RUN'))
  UNION ALL
  SELECT ro.role_id, p.permission_id
    FROM xx_zrv_roles ro
    JOIN xx_zrv_app_modules m ON m.module_code = 'WORKFLOW_MANAGER_V2'
    JOIN xx_zrv_resources r ON r.module_id = m.module_id AND r.resource_code = 'WORKLIST'
    JOIN xx_zrv_permissions p ON p.resource_id = r.resource_id AND p.action_code = 'VIEW'
   WHERE ro.role_code IN ('EXPENSE_HUB_USER', 'EXPENSE_HUB_ACCOUNTANT', 'EXPENSE_HUB_FIN_APPROVER')
) src
   ON (dst.role_id = src.role_id AND dst.permission_id = src.permission_id)
 WHEN NOT MATCHED THEN
   INSERT (role_id, permission_id, is_active)
   VALUES (src.role_id, src.permission_id, 1);

COMMIT;

-- Expected grants: USER 2, ACCOUNTANT 7, FINANCE_AP 7, ADMIN 6, FIN_APPROVER 2.
SELECT ro.role_code, COUNT(g.permission_id) AS grants,
       (SELECT COUNT(*) FROM xx_zrv_user_roles ur
         WHERE ur.role_id = ro.role_id AND ur.is_active = 1) AS members
  FROM xx_zrv_roles ro
  LEFT JOIN xx_zrv_role_permissions g ON g.role_id = ro.role_id AND g.is_active = 1
 WHERE ro.role_code LIKE 'EXPENSE\_HUB\_%' ESCAPE '\'
 GROUP BY ro.role_id, ro.role_code
 ORDER BY ro.role_code;
