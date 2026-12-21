-- Rollback for the Training Hub roles: removes their user assignments, grants and the roles
-- themselves. The TRAINING_HUB catalogue (registered by rbac-register) and TH_USER_ROLES are kept.
-- Roll back the Training Hub API first: the new API reads role members from these roles.
DELETE FROM xx_zrv_user_roles
 WHERE role_id IN (SELECT role_id FROM xx_zrv_roles
                    WHERE role_code LIKE 'TRAINING\_HUB\_%' ESCAPE '\');

DELETE FROM xx_zrv_role_permissions
 WHERE role_id IN (SELECT role_id FROM xx_zrv_roles
                    WHERE role_code LIKE 'TRAINING\_HUB\_%' ESCAPE '\');

DELETE FROM xx_zrv_roles
 WHERE role_code LIKE 'TRAINING\_HUB\_%' ESCAPE '\';

COMMIT;
