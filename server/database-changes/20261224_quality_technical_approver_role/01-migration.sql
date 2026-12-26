-- Role for the people who approve Quality & Technical requests: they open the requests, fill their
-- department's section while the approval waits for them, and decide in My Approvals.
-- It does not allow creating requests. Idempotent. Expected on a first run: 1 role, 8 grants.
-- Holders are not listed here; assign the role in Security Administration.
MERGE INTO xx_zrv_roles dst
USING (SELECT 'QUALITY_TECHNICAL_APPROVER' AS role_code FROM dual) src
   ON (dst.role_code = src.role_code)
 WHEN NOT MATCHED THEN
   INSERT (role_code, role_name, description, is_active, created_by)
   VALUES (src.role_code, 'Quality & Technical Approver',
           'Views tool trial, trial and validation requests, fills the department sections and decides approvals.',
           1, NULL);

MERGE INTO xx_zrv_role_permissions dst
USING (
  SELECT ro.role_id, p.permission_id
    FROM xx_zrv_roles ro
    CROSS JOIN xx_zrv_app_modules m
    JOIN xx_zrv_resources r ON r.module_id = m.module_id
    JOIN xx_zrv_permissions p ON p.resource_id = r.resource_id
   WHERE ro.role_code = 'QUALITY_TECHNICAL_APPROVER'
     AND m.module_code || '.' || r.resource_code || ':' || p.action_code IN
         ('QUALITY_TECHNICAL.DASHBOARD:VIEW',
          'QUALITY_TECHNICAL.TOOL_TRIAL_REQUESTS:VIEW', 'QUALITY_TECHNICAL.TOOL_TRIAL_REQUESTS:UPDATE',
          'QUALITY_TECHNICAL.TRIAL_REQUESTS:VIEW', 'QUALITY_TECHNICAL.TRIAL_REQUESTS:UPDATE',
          'QUALITY_TECHNICAL.VALIDATION_REQUESTS:VIEW', 'QUALITY_TECHNICAL.VALIDATION_REQUESTS:UPDATE',
          'WORKFLOW_MANAGER_V2.WORKLIST:VIEW')
) src
   ON (dst.role_id = src.role_id AND dst.permission_id = src.permission_id)
 WHEN NOT MATCHED THEN
   INSERT (role_id, permission_id, is_active)
   VALUES (src.role_id, src.permission_id, 1);

COMMIT;
