-- Copies Expense Hub's own approver assignments to roles in Security Administration (idempotent).
-- Run after 20261225_role_business_units and a new run of 20261216_expensehub_roles.
--   APPROVER_FIN_MGR -> EXPENSE_HUB_FIN_APPROVER
--   ACCOUNTANT       -> EXPENSE_HUB_ACCOUNTANT, limited to the units of the old assignment
-- APPROVER_HR and APPROVER_CEO were assigned but no approval rule used them: not copied.
MERGE INTO xx_zrv_user_roles dst
USING (
  SELECT u.user_id, ro.role_id,
         CASE WHEN COUNT(CASE WHEN a.business_unit IS NULL THEN 1 END) = 0
              THEN LISTAGG(DISTINCT a.business_unit, ',') WITHIN GROUP (ORDER BY a.business_unit)
         END AS business_units
    FROM eh_role_assignments a
    JOIN eh_employees e ON e.person_id = a.person_id
    JOIN xx_zrv_users u ON u.employee_number = e.person_number AND u.account_status = 'ACTIVE'
    JOIN xx_zrv_roles ro
      ON ro.role_code = CASE a.role_code WHEN 'APPROVER_FIN_MGR' THEN 'EXPENSE_HUB_FIN_APPROVER'
                                         WHEN 'ACCOUNTANT' THEN 'EXPENSE_HUB_ACCOUNTANT' END
   WHERE a.start_date <= TRUNC(SYSDATE) AND (a.end_date IS NULL OR a.end_date >= TRUNC(SYSDATE))
   GROUP BY u.user_id, ro.role_id
) src
   ON (dst.user_id = src.user_id AND dst.role_id = src.role_id)
 WHEN MATCHED THEN
   UPDATE SET dst.business_units = src.business_units
    WHERE dst.is_active = 1 AND NVL(dst.business_units, '-') <> NVL(src.business_units, '-')
 WHEN NOT MATCHED THEN
   INSERT (user_id, role_id, is_active, business_units)
   VALUES (src.user_id, src.role_id, 1, src.business_units);

-- Role descriptions written before Expense Hub gave up its own settings.
UPDATE xx_zrv_roles SET description = 'Opens Expense Hub: own expenses and claims.'
 WHERE role_code = 'EXPENSE_HUB_USER';
UPDATE xx_zrv_roles
   SET description = 'Audits and approves claims, and sees claims, the Finance dashboard, employee readiness and integration status.'
 WHERE role_code = 'EXPENSE_HUB_ACCOUNTANT';
UPDATE xx_zrv_roles
   SET description = 'Sends claims to Fusion Payables and works the Quick Pay queue; sees claims, the Finance dashboard, employee readiness and integration status.'
 WHERE role_code = 'EXPENSE_HUB_FINANCE_AP';
UPDATE xx_zrv_roles
   SET description = 'Setup (expense types, options, audit rules), employee readiness, integrations and sync jobs.'
 WHERE role_code = 'EXPENSE_HUB_ADMIN';

COMMIT;

SELECT u.employee_number, ro.role_code, ur.business_units
  FROM xx_zrv_user_roles ur
  JOIN xx_zrv_users u ON u.user_id = ur.user_id
  JOIN xx_zrv_roles ro ON ro.role_id = ur.role_id
 WHERE ro.role_code LIKE 'EXPENSE\_HUB\_%' ESCAPE '\' AND ur.is_active = 1
 ORDER BY ro.role_code, u.employee_number;
