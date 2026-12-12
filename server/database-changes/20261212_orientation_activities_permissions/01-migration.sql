-- Register HR.ORIENTATION_ACTIVITIES and its standard actions in Security Administration (idempotent).
MERGE INTO xx_zrv_app_modules dst
USING (SELECT 'HR' AS module_code FROM dual) src
   ON (dst.module_code = src.module_code)
 WHEN NOT MATCHED THEN
   INSERT (module_code, module_name, description, display_order, is_active, created_by)
   VALUES ('HR', 'Human Resources', 'HR recruitment, onboarding, and employee services permissions.', 0, 1, NULL);

MERGE INTO xx_zrv_resources dst
USING (
  SELECT m.module_id, 'ORIENTATION_ACTIVITIES' AS resource_code
    FROM xx_zrv_app_modules m
   WHERE m.module_code = 'HR'
) src
   ON (dst.module_id = src.module_id AND dst.resource_code = src.resource_code)
 WHEN NOT MATCHED THEN
   INSERT (module_id, resource_code, resource_name, description, is_active, created_by)
   VALUES (src.module_id, 'ORIENTATION_ACTIVITIES', 'Orientation Activities',
           'Department-head orientation activity queue, outcomes, rescheduling, and trainer delegation.',
           1, NULL);

MERGE INTO xx_zrv_permissions dst
USING (
  SELECT r.resource_id, src.action_code, src.description
    FROM xx_zrv_resources r
    JOIN xx_zrv_app_modules m ON m.module_id = r.module_id
    CROSS JOIN (
      SELECT 'VIEW' AS action_code, 'Open and read records or pages.' AS description FROM dual
      UNION ALL
      SELECT 'COMPLETE', 'Mark work as complete.' FROM dual
      UNION ALL
      SELECT 'SCHEDULE', 'Schedule production or work orders.' FROM dual
      UNION ALL
      SELECT 'ASSIGN', 'Assign a role or responsibility.' FROM dual
    ) src
   WHERE m.module_code = 'HR'
     AND r.resource_code = 'ORIENTATION_ACTIVITIES'
) src
   ON (dst.resource_id = src.resource_id AND dst.action_code = src.action_code)
 WHEN NOT MATCHED THEN
   INSERT (resource_id, action_code, description, is_active, created_by)
   VALUES (src.resource_id, src.action_code, src.description, 1, NULL);

COMMIT;
