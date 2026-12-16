-- Rollback for the Expense Hub roles: removes their user assignments, grants and the roles
-- themselves. The EXPENSE_HUB catalogue (registered by rbac-register) is kept.
-- Roll back the Expense Hub API first: the new API reads functions from these grants.
DELETE FROM xx_zrv_user_roles
 WHERE role_id IN (SELECT role_id FROM xx_zrv_roles
                    WHERE role_code LIKE 'EXPENSE\_HUB\_%' ESCAPE '\');

DELETE FROM xx_zrv_role_permissions
 WHERE role_id IN (SELECT role_id FROM xx_zrv_roles
                    WHERE role_code LIKE 'EXPENSE\_HUB\_%' ESCAPE '\');

DELETE FROM xx_zrv_roles
 WHERE role_code LIKE 'EXPENSE\_HUB\_%' ESCAPE '\';

COMMIT;
