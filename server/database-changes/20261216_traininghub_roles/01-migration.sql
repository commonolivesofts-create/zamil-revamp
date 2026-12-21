-- Training Hub roles in Security Administration (idempotent; Phase 2 of the hub unification plan,
-- docs/server/rbac-hubs.md). Run 00-precheck.sql first: the TRAINING_HUB catalogue must exist.
-- The grants match ROLE_PERMISSIONS in traininghub/packages/shared/src/permissions.ts.
--   TRAINING_HUB_USER       open Training Hub: own requests, skills and exams; managers their team
--   TRAINING_HUB_TRAINER    HUB:VIEW (a session's trainer runs it without a grant)
--   TRAINING_HUB_FINANCE    every request, reports and the export
--   TRAINING_HUB_HR_LEAD    directory, every request, skills, reports and the export
--   TRAINING_HUB_HR_ADMIN   everything (17)
--   TRAINING_HUB_SYS_ADMIN  everything except approving skill profiles (16)
-- Approval steps routed to a hub role (and Workflow Manager V2 role steps) go to these roles'
-- members. Step 3 copies the hub's own role assignments (TH_USER_ROLES), which the hub no longer
-- reads in Oracle mode; the table is kept as the rollback source.
MERGE INTO xx_zrv_roles dst
USING (
  SELECT 'TRAINING_HUB_USER' AS role_code, 'Training Hub user' AS role_name,
         'Opens Training Hub: own requests, skills and exams. Line managers also see their team.' AS description
    FROM dual
  UNION ALL
  SELECT 'TRAINING_HUB_TRAINER', 'Training Hub trainer',
         'Opens Training Hub. Trainers run the sessions they are assigned to.'
    FROM dual
  UNION ALL
  SELECT 'TRAINING_HUB_FINANCE', 'Training Hub finance',
         'Every training request, the reports and the requests export. Finance approval steps.'
    FROM dual
  UNION ALL
  SELECT 'TRAINING_HUB_HR_LEAD', 'Training Hub HR Lead',
         'Employee directory, every request, everyone''s skills, reports and export. HR Lead approval steps.'
    FROM dual
  UNION ALL
  SELECT 'TRAINING_HUB_HR_ADMIN', 'Training Hub HR administrator',
         'Everything in Training Hub: setup, sessions, skill profiles and their approval, requests for anyone.'
    FROM dual
  UNION ALL
  SELECT 'TRAINING_HUB_SYS_ADMIN', 'Training Hub system administrator',
         'Everything in Training Hub except approving skill profiles, which stays with HR.'
    FROM dual
) src
   ON (dst.role_code = src.role_code)
 WHEN NOT MATCHED THEN
   INSERT (role_code, role_name, description, is_active, created_by)
   VALUES (src.role_code, src.role_name, src.description, 1, NULL);

MERGE INTO xx_zrv_role_permissions dst
USING (
  SELECT ro.role_id, p.permission_id
    FROM xx_zrv_roles ro
    JOIN xx_zrv_app_modules m ON m.module_code = 'TRAINING_HUB'
    JOIN xx_zrv_resources r ON r.module_id = m.module_id
    JOIN xx_zrv_permissions p ON p.resource_id = r.resource_id
   WHERE (ro.role_code IN ('TRAINING_HUB_USER', 'TRAINING_HUB_TRAINER')
          AND r.resource_code = 'HUB' AND p.action_code = 'VIEW')
      OR (ro.role_code = 'TRAINING_HUB_FINANCE'
          AND r.resource_code || ':' || p.action_code IN
              ('HUB:VIEW', 'REQUESTS:VIEW', 'REPORTS:VIEW', 'REPORTS:EXPORT'))
      OR (ro.role_code = 'TRAINING_HUB_HR_LEAD'
          AND r.resource_code || ':' || p.action_code IN
              ('HUB:VIEW', 'DIRECTORY:VIEW', 'REQUESTS:VIEW', 'SKILLS:VIEW', 'REPORTS:VIEW',
               'REPORTS:EXPORT'))
      OR (ro.role_code = 'TRAINING_HUB_HR_ADMIN')
      OR (ro.role_code = 'TRAINING_HUB_SYS_ADMIN'
          AND r.resource_code || ':' || p.action_code <> 'POSITIONS:APPROVE')
) src
   ON (dst.role_id = src.role_id AND dst.permission_id = src.permission_id)
 WHEN NOT MATCHED THEN
   INSERT (role_id, permission_id, is_active)
   VALUES (src.role_id, src.permission_id, 1);

-- 3. Copy the hub's role assignments to their Zamil accounts (by Fusion person number).
MERGE INTO xx_zrv_user_roles dst
USING (
  SELECT DISTINCT u.user_id, ro.role_id
    FROM th_user_roles hr
    JOIN th_employees t ON t.person_id = hr.person_id AND t.active_flag = 'Y'
    JOIN xx_zrv_users u ON u.employee_number = t.person_number AND u.account_status = 'ACTIVE'
    JOIN xx_zrv_roles ro ON ro.role_code = 'TRAINING_HUB_' || hr.role_code
) src
   ON (dst.user_id = src.user_id AND dst.role_id = src.role_id)
 WHEN NOT MATCHED THEN
   INSERT (user_id, role_id, is_active, expires_at, created_by)
   VALUES (src.user_id, src.role_id, 1, NULL, NULL);

COMMIT;

-- Expected grants: USER 1, TRAINER 1, FINANCE 4, HR_LEAD 6, HR_ADMIN 17, SYS_ADMIN 16.
SELECT ro.role_code, COUNT(g.permission_id) AS grants,
       (SELECT COUNT(*) FROM xx_zrv_user_roles ur
         WHERE ur.role_id = ro.role_id AND ur.is_active = 1) AS members
  FROM xx_zrv_roles ro
  LEFT JOIN xx_zrv_role_permissions g ON g.role_id = ro.role_id AND g.is_active = 1
 WHERE ro.role_code LIKE 'TRAINING\_HUB\_%' ESCAPE '\'
 GROUP BY ro.role_id, ro.role_code
 ORDER BY ro.role_code;
