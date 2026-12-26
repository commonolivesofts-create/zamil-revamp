-- User-facing labels only: module and resource names, the approver-role name and the dashboard
-- permission description. Codes, resources and grants are unchanged, so existing permissions
-- and routes keep working. Idempotent.
UPDATE xx_zrv_app_modules
   SET module_name = 'Operations'
 WHERE module_code = 'PRODUCTION_PLANNING' AND module_name <> 'Operations';

UPDATE xx_zrv_app_modules
   SET module_name = 'Technical'
 WHERE module_code = 'QUALITY_TECHNICAL' AND module_name <> 'Technical';

UPDATE xx_zrv_resources
   SET resource_name = 'Technical Dashboard',
       description = 'Figures of the forms the user may view'
 WHERE resource_code = 'DASHBOARD'
   AND module_id = (SELECT module_id FROM xx_zrv_app_modules WHERE module_code = 'QUALITY_TECHNICAL');

UPDATE xx_zrv_permissions
   SET description = 'View technical dashboard'
 WHERE action_code = 'VIEW'
   AND resource_id = (
     SELECT r.resource_id
       FROM xx_zrv_resources r
       JOIN xx_zrv_app_modules m ON m.module_id = r.module_id
      WHERE m.module_code = 'QUALITY_TECHNICAL' AND r.resource_code = 'DASHBOARD'
   );

UPDATE xx_zrv_roles
   SET role_name = 'Technical Approver'
 WHERE role_code = 'QUALITY_TECHNICAL_APPROVER'
   AND role_name = 'Quality & Technical Approver';

COMMIT;
