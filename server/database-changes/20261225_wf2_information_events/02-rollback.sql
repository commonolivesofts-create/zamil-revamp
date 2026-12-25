-- Removes the two information events and their notifications.
DELETE FROM xx_zrv_wf2_notifications WHERE event_code IN ('INFO_REQUESTED', 'INFO_ANSWERED');
COMMIT;
ALTER TABLE xx_zrv_wf2_notifications DROP CONSTRAINT zwf2_ck_ntf_1;
ALTER TABLE xx_zrv_wf2_notifications ADD CONSTRAINT zwf2_ck_ntf_1 CHECK (
  event_code IN ('TASK_ASSIGNED', 'APPROVED', 'REJECTED', 'RETURNED', 'CANCELLED',
                 'ACTIVITY_ASSIGNED', 'ACTIVITIES_DONE')
);
