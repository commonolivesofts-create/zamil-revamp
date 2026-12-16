-- OPTIONAL, run only if HR agrees: keeps today's behaviour (every employee can open Training Hub
-- and raise requests) by giving TRAINING_HUB_USER to every active Zamil account whose employee is
-- active in Training Hub. Accounts created later need the role assigned in Security
-- Administration (or include TRAINING_HUB.HUB:VIEW in the default employee role instead).
-- Preview first:
SELECT COUNT(*) AS accounts_to_add
  FROM xx_zrv_users u
  JOIN th_employees t ON t.person_number = u.employee_number AND t.active_flag = 'Y'
 WHERE u.account_status = 'ACTIVE'
   AND NOT EXISTS (SELECT 1 FROM xx_zrv_user_roles ur
                    JOIN xx_zrv_roles ro ON ro.role_id = ur.role_id
                   WHERE ur.user_id = u.user_id AND ro.role_code = 'TRAINING_HUB_USER');

MERGE INTO xx_zrv_user_roles dst
USING (
  SELECT u.user_id, ro.role_id
    FROM xx_zrv_users u
    JOIN th_employees t ON t.person_number = u.employee_number AND t.active_flag = 'Y'
    JOIN xx_zrv_roles ro ON ro.role_code = 'TRAINING_HUB_USER'
   WHERE u.account_status = 'ACTIVE'
) src
   ON (dst.user_id = src.user_id AND dst.role_id = src.role_id)
 WHEN NOT MATCHED THEN
   INSERT (user_id, role_id, is_active, expires_at, created_by)
   VALUES (src.user_id, src.role_id, 1, NULL, NULL);

COMMIT;
