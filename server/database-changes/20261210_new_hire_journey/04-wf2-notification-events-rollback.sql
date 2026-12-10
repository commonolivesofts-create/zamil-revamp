-- Rollback for 03-wf2-notification-events.sql (application schema).
-- Remove any orientation activity notifications first, or the original constraint will not validate.
DELETE FROM xx_zrv_wf2_notifications WHERE event_code IN ('ACTIVITY_ASSIGNED', 'ACTIVITIES_DONE');
ALTER TABLE xx_zrv_wf2_notifications DROP CONSTRAINT zwf2_ck_ntf_1;
ALTER TABLE xx_zrv_wf2_notifications ADD CONSTRAINT zwf2_ck_ntf_1 CHECK (
  event_code IN ('TASK_ASSIGNED', 'APPROVED', 'REJECTED', 'RETURNED', 'CANCELLED')
);
