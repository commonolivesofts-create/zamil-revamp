-- Registers the QUALITY_TECHNICAL module with its resources and permissions, exactly as defined in
-- client/src/config/registry/modules/qualityTechnical.module.js, and grants them to
-- SUPER_ADMINISTRATOR only. Idempotent: existing rows are not changed.
-- Expected on a first run: 1 module, 4 resources, 10 permissions, 10 grants.
MERGE INTO xx_zrv_app_modules dst
USING (SELECT 'QUALITY_TECHNICAL' AS code FROM dual) src
   ON (dst.module_code = src.code)
 WHEN NOT MATCHED THEN
   INSERT (module_code, module_name, description, display_order, is_active, created_by)
   VALUES (src.code, 'Quality & Technical', 'Tool trial, trial and validation requests', 10, 1, NULL);

MERGE INTO xx_zrv_resources dst
USING (
  SELECT mo.module_id, s.code, s.name, s.descr
    FROM xx_zrv_app_modules mo
    CROSS JOIN (
      SELECT 'DASHBOARD' AS code, 'Quality Dashboard' AS name, 'Figures of the forms the user may view' AS descr FROM dual
      UNION ALL
      SELECT 'TOOL_TRIAL_REQUESTS' AS code, 'New Tool Trial Requests' AS name, CAST(NULL AS VARCHAR2(500)) AS descr FROM dual
      UNION ALL
      SELECT 'TRIAL_REQUESTS' AS code, 'Trial Requests' AS name, CAST(NULL AS VARCHAR2(500)) AS descr FROM dual
      UNION ALL
      SELECT 'VALIDATION_REQUESTS' AS code, 'Validation Requests' AS name, CAST(NULL AS VARCHAR2(500)) AS descr FROM dual
    ) s
   WHERE mo.module_code = 'QUALITY_TECHNICAL'
) src
   ON (dst.module_id = src.module_id AND dst.resource_code = src.code)
 WHEN NOT MATCHED THEN
   INSERT (module_id, resource_code, resource_name, description, is_active, created_by)
   VALUES (src.module_id, src.code, src.name, src.descr, 1, NULL);

MERGE INTO xx_zrv_permissions dst
USING (
  SELECT r.resource_id, s.action_code, s.descr
    FROM xx_zrv_app_modules mo
    JOIN xx_zrv_resources r ON r.module_id = mo.module_id
    JOIN (
      SELECT 'DASHBOARD' AS res, 'VIEW' AS action_code, 'View quality dashboard' AS descr FROM dual
      UNION ALL
      SELECT 'TOOL_TRIAL_REQUESTS' AS res, 'VIEW' AS action_code, 'View new tool trial requests' AS descr FROM dual
      UNION ALL
      SELECT 'TOOL_TRIAL_REQUESTS' AS res, 'CREATE' AS action_code, 'Create new tool trial requests' AS descr FROM dual
      UNION ALL
      SELECT 'TOOL_TRIAL_REQUESTS' AS res, 'UPDATE' AS action_code, 'Update new tool trial requests' AS descr FROM dual
      UNION ALL
      SELECT 'TRIAL_REQUESTS' AS res, 'VIEW' AS action_code, 'View trial requests' AS descr FROM dual
      UNION ALL
      SELECT 'TRIAL_REQUESTS' AS res, 'CREATE' AS action_code, 'Create trial requests' AS descr FROM dual
      UNION ALL
      SELECT 'TRIAL_REQUESTS' AS res, 'UPDATE' AS action_code, 'Update trial requests' AS descr FROM dual
      UNION ALL
      SELECT 'VALIDATION_REQUESTS' AS res, 'VIEW' AS action_code, 'View validation requests' AS descr FROM dual
      UNION ALL
      SELECT 'VALIDATION_REQUESTS' AS res, 'CREATE' AS action_code, 'Create validation requests' AS descr FROM dual
      UNION ALL
      SELECT 'VALIDATION_REQUESTS' AS res, 'UPDATE' AS action_code, 'Update validation requests' AS descr FROM dual
    ) s ON s.res = r.resource_code
   WHERE mo.module_code = 'QUALITY_TECHNICAL'
) src
   ON (dst.resource_id = src.resource_id AND dst.action_code = src.action_code)
 WHEN NOT MATCHED THEN
   INSERT (resource_id, action_code, description, is_active, created_by)
   VALUES (src.resource_id, src.action_code, src.descr, 1, NULL);

MERGE INTO xx_zrv_role_permissions dst
USING (
  SELECT ro.role_id, p.permission_id
    FROM xx_zrv_roles ro
    JOIN xx_zrv_app_modules mo ON mo.module_code = 'QUALITY_TECHNICAL'
    JOIN xx_zrv_resources r ON r.module_id = mo.module_id
    JOIN xx_zrv_permissions p ON p.resource_id = r.resource_id
   WHERE ro.role_code = 'SUPER_ADMINISTRATOR'
) src
   ON (dst.role_id = src.role_id AND dst.permission_id = src.permission_id)
 WHEN NOT MATCHED THEN
   INSERT (role_id, permission_id, is_active)
   VALUES (src.role_id, src.permission_id, 1);

COMMIT;
