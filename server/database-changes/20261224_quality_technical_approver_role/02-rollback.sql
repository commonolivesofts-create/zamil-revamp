-- Removes the Quality & Technical approver role, its grants and its assignments. The accounts, the
-- module's permissions and the published workflows are kept; submitted requests then wait for
-- people who can no longer open My Approvals, so switch the three forms off first.
DELETE FROM xx_zrv_user_roles
 WHERE role_id IN (SELECT role_id FROM xx_zrv_roles WHERE role_code = 'QUALITY_TECHNICAL_APPROVER');

DELETE FROM xx_zrv_role_permissions
 WHERE role_id IN (SELECT role_id FROM xx_zrv_roles WHERE role_code = 'QUALITY_TECHNICAL_APPROVER');

DELETE FROM xx_zrv_roles WHERE role_code = 'QUALITY_TECHNICAL_APPROVER';

COMMIT;
