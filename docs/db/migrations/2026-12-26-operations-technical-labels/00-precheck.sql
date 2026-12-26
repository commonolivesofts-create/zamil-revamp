-- Read-only check before relabelling the Operations and Technical modules. Expected on a first run:
-- PRODUCTION_PLANNING = Production and Planning, QUALITY_TECHNICAL = Quality & Technical,
-- QUALITY_TECHNICAL.DASHBOARD = Quality Dashboard, QUALITY_TECHNICAL_APPROVER =
-- Quality & Technical Approver.
SELECT 'MODULE' AS kind, module_code AS code, module_name AS name
  FROM xx_zrv_app_modules
 WHERE module_code IN ('PRODUCTION_PLANNING', 'QUALITY_TECHNICAL')
UNION ALL
SELECT 'RESOURCE', r.resource_code, r.resource_name
  FROM xx_zrv_resources r
  JOIN xx_zrv_app_modules m ON m.module_id = r.module_id
 WHERE m.module_code = 'QUALITY_TECHNICAL' AND r.resource_code = 'DASHBOARD'
UNION ALL
SELECT 'ROLE', role_code, role_name
  FROM xx_zrv_roles
 WHERE role_code = 'QUALITY_TECHNICAL_APPROVER';
