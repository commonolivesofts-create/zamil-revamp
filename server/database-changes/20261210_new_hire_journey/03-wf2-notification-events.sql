-- Run as the application schema that owns xx_zrv_wf2_notifications (not XXZP).
-- Allows the two Orientation Training activity events in the in-app notification bell:
--   ACTIVITY_ASSIGNED  a department head has activities on an approved schedule
--   ACTIVITIES_DONE    every activity of the schedule has an outcome (sent to the creator)
-- Precheck: the constraint exists with the original five events.
SELECT CONSTRAINT_NAME, SEARCH_CONDITION_VC
  FROM USER_CONSTRAINTS
 WHERE TABLE_NAME = 'XX_ZRV_WF2_NOTIFICATIONS' AND CONSTRAINT_NAME = 'ZWF2_CK_NTF_1';

ALTER TABLE xx_zrv_wf2_notifications DROP CONSTRAINT zwf2_ck_ntf_1;
ALTER TABLE xx_zrv_wf2_notifications ADD CONSTRAINT zwf2_ck_ntf_1 CHECK (
  event_code IN ('TASK_ASSIGNED', 'APPROVED', 'REJECTED', 'RETURNED', 'CANCELLED',
                 'ACTIVITY_ASSIGNED', 'ACTIVITIES_DONE')
);
