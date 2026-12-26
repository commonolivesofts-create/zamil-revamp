-- Read-only check after the migration. Expected:
--   modules OPERATIONS = Operations and TECHNICAL = Technical;
--   TECHNICAL.DASHBOARD:VIEW present;
--   role TECHNICAL_APPROVER = Technical Approver;
--   V2 workflow forms carry OPERATIONS / TECHNICAL, not the old module codes;
--   OLD_CODE_LEFT = 0.
SELECT 'MODULE' AS kind, module_code AS code, module_name AS name
  FROM xx_zrv_app_modules
 WHERE module_code IN ('OPERATIONS', 'TECHNICAL')
UNION ALL
SELECT 'PERMISSION_KEY',
       m.module_code || '.' || r.resource_code || ':' || p.action_code,
       p.description
  FROM xx_zrv_permissions p
  JOIN xx_zrv_resources r ON r.resource_id = p.resource_id
  JOIN xx_zrv_app_modules m ON m.module_id = r.module_id
 WHERE m.module_code = 'TECHNICAL' AND r.resource_code = 'DASHBOARD' AND p.action_code = 'VIEW'
UNION ALL
SELECT 'ROLE', role_code, role_name
  FROM xx_zrv_roles
 WHERE role_code = 'TECHNICAL_APPROVER'
UNION ALL
SELECT 'WF2_FORM', form_code, module_code
  FROM xx_zrv_wf2_forms
 WHERE module_code IN ('OPERATIONS', 'TECHNICAL')
UNION ALL
SELECT 'OLD_CODE_LEFT',
       TO_CHAR(
         (SELECT COUNT(*) FROM xx_zrv_app_modules
           WHERE module_code IN ('PRODUCTION_PLANNING', 'QUALITY_TECHNICAL')) +
         (SELECT COUNT(*) FROM xx_zrv_wf2_forms
           WHERE module_code IN ('PRODUCTION_PLANNING', 'QUALITY_TECHNICAL')) +
         (SELECT COUNT(*) FROM xx_zrv_roles
           WHERE role_code = 'QUALITY_TECHNICAL_APPROVER')
       ),
       'expected 0'
  FROM dual;
