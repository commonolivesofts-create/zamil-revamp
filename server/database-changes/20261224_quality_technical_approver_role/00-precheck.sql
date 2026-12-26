-- Precheck for the Quality & Technical approver role (application schema). Read only.
-- 1. Permissions the role needs. Expect 8 rows; run 20261224_quality_technical_permissions first.
SELECT m.module_code, r.resource_code, p.action_code
  FROM xx_zrv_permissions p
  JOIN xx_zrv_resources r ON r.resource_id = p.resource_id
  JOIN xx_zrv_app_modules m ON m.module_id = r.module_id
 WHERE p.is_active = 1 AND r.is_active = 1 AND m.is_active = 1
   AND m.module_code || '.' || r.resource_code || ':' || p.action_code IN
       ('QUALITY_TECHNICAL.DASHBOARD:VIEW',
        'QUALITY_TECHNICAL.TOOL_TRIAL_REQUESTS:VIEW', 'QUALITY_TECHNICAL.TOOL_TRIAL_REQUESTS:UPDATE',
        'QUALITY_TECHNICAL.TRIAL_REQUESTS:VIEW', 'QUALITY_TECHNICAL.TRIAL_REQUESTS:UPDATE',
        'QUALITY_TECHNICAL.VALIDATION_REQUESTS:VIEW', 'QUALITY_TECHNICAL.VALIDATION_REQUESTS:UPDATE',
        'WORKFLOW_MANAGER_V2.WORKLIST:VIEW')
 ORDER BY 1, 2, 3;

-- 2. Expect no row: the migration leaves an existing role unchanged.
SELECT role_id, role_name, is_active FROM xx_zrv_roles
 WHERE role_code = 'QUALITY_TECHNICAL_APPROVER';
