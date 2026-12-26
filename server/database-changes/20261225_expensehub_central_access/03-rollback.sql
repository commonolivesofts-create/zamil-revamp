-- Rollback of 01-migration.sql (02-drop-old-tables.sql cannot be undone): takes back the finance
-- approver role and the business-unit limits. Deploy the previous server version first.
DELETE FROM xx_zrv_user_roles
 WHERE role_id = (SELECT role_id FROM xx_zrv_roles WHERE role_code = 'EXPENSE_HUB_FIN_APPROVER');

UPDATE xx_zrv_user_roles SET business_units = NULL
 WHERE role_id = (SELECT role_id FROM xx_zrv_roles WHERE role_code = 'EXPENSE_HUB_ACCOUNTANT');

COMMIT;
