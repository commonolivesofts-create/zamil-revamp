-- Read-only check after the migration. Expected: PRODUCTION_PLANNING = Operations,
-- QUALITY_TECHNICAL = Technical, QUALITY_TECHNICAL.DASHBOARD = Technical Dashboard,
-- QUALITY_TECHNICAL_APPROVER = Technical Approver, and the DASHBOARD VIEW permission
-- description is 'View technical dashboard'.
SELECT 'MODULE' AS kind, module_code AS code, module_name AS name
  FROM xx_zrv_app_modules
 WHERE module_code IN ('PRODUCTION_PLANNING', 'QUALITY_TECHNICAL')
UNION ALL
SELECT 'RESOURCE', r.resource_code, r.resource_name
  FROM xx_zrv_resources r
  JOIN xx_zrv_app_modules m ON m.module_id = r.module_id
 WHERE m.module_code = 'QUALITY_TECHNICAL' AND r.resource_code = 'DASHBOARD'
UNION ALL
SELECT 'PERMISSION', p.action_code, p.description
  FROM xx_zrv_permissions p
  JOIN xx_zrv_resources r ON r.resource_id = p.resource_id
  JOIN xx_zrv_app_modules m ON m.module_id = r.module_id
 WHERE m.module_code = 'QUALITY_TECHNICAL' AND r.resource_code = 'DASHBOARD'
UNION ALL
SELECT 'ROLE', role_code, role_name
  FROM xx_zrv_roles
 WHERE role_code = 'QUALITY_TECHNICAL_APPROVER';
