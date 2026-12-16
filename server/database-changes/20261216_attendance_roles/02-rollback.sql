-- Rollback for the Attendance System starter roles: removes their user assignments, grants and
-- the roles themselves. The ATTENDANCE catalogue (registered by rbac-register) is kept.
DELETE FROM xx_zrv_user_roles
 WHERE role_id IN (SELECT role_id FROM xx_zrv_roles
                    WHERE role_code IN ('ATTENDANCE_USER', 'ATTENDANCE_HR', 'ATTENDANCE_ADMIN'));

DELETE FROM xx_zrv_role_permissions
 WHERE role_id IN (SELECT role_id FROM xx_zrv_roles
                    WHERE role_code IN ('ATTENDANCE_USER', 'ATTENDANCE_HR', 'ATTENDANCE_ADMIN'));

DELETE FROM xx_zrv_roles
 WHERE role_code IN ('ATTENDANCE_USER', 'ATTENDANCE_HR', 'ATTENDANCE_ADMIN');

COMMIT;
