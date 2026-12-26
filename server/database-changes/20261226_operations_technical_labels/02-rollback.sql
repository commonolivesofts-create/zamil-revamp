-- Restores the earlier labels. Codes, resources and grants are untouched by the migration.
UPDATE xx_zrv_app_modules
   SET module_name = 'Production and Planning'
 WHERE module_code = 'PRODUCTION_PLANNING' AND module_name = 'Operations';

UPDATE xx_zrv_app_modules
   SET module_name = 'Quality & Technical'
 WHERE module_code = 'QUALITY_TECHNICAL' AND module_name = 'Technical';

UPDATE xx_zrv_resources
   SET resource_name = 'Quality Dashboard'
 WHERE resource_code = 'DASHBOARD'
   AND module_id = (SELECT module_id FROM xx_zrv_app_modules WHERE module_code = 'QUALITY_TECHNICAL')
   AND resource_name = 'Technical Dashboard';

UPDATE xx_zrv_permissions
   SET description = 'View quality dashboard'
 WHERE action_code = 'VIEW'
   AND description = 'View technical dashboard'
   AND resource_id = (
     SELECT r.resource_id
       FROM xx_zrv_resources r
       JOIN xx_zrv_app_modules m ON m.module_id = r.module_id
      WHERE m.module_code = 'QUALITY_TECHNICAL' AND r.resource_code = 'DASHBOARD'
   );

UPDATE xx_zrv_roles
   SET role_name = 'Quality & Technical Approver'
 WHERE role_code = 'QUALITY_TECHNICAL_APPROVER'
   AND role_name = 'Technical Approver';

COMMIT;
