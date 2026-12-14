-- Rollback for HR.ORIENTATION_ACTIVITIES resource & permissions.
DELETE FROM xx_zrv_user_perm_overrides
 WHERE permission_id IN (
   SELECT p.permission_id
     FROM xx_zrv_permissions p
     JOIN xx_zrv_resources r ON r.resource_id = p.resource_id
     JOIN xx_zrv_app_modules m ON m.module_id = r.module_id
    WHERE m.module_code = 'HR' AND r.resource_code = 'ORIENTATION_ACTIVITIES'
 );

DELETE FROM xx_zrv_role_permissions
 WHERE permission_id IN (
   SELECT p.permission_id
     FROM xx_zrv_permissions p
     JOIN xx_zrv_resources r ON r.resource_id = p.resource_id
     JOIN xx_zrv_app_modules m ON m.module_id = r.module_id
    WHERE m.module_code = 'HR' AND r.resource_code = 'ORIENTATION_ACTIVITIES'
 );

DELETE FROM xx_zrv_permissions
 WHERE resource_id IN (
   SELECT r.resource_id
     FROM xx_zrv_resources r
     JOIN xx_zrv_app_modules m ON m.module_id = r.module_id
    WHERE m.module_code = 'HR' AND r.resource_code = 'ORIENTATION_ACTIVITIES'
 );

DELETE FROM xx_zrv_resources
 WHERE resource_code = 'ORIENTATION_ACTIVITIES'
   AND module_id IN (SELECT module_id FROM xx_zrv_app_modules WHERE module_code = 'HR');

COMMIT;
