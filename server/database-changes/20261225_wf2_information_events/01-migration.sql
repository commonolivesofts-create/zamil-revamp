-- Run as the application schema that owns xx_zrv_wf2_notifications (not XXZP). Can be run again.
-- Allows the two notification-bell events of a request for information:
--   INFO_REQUESTED  an approver asked this person a question
--   INFO_ANSWERED   the question this approver asked was answered
-- Until it has run, questions and answers are saved as before, without a message in the bell.
BEGIN
  EXECUTE IMMEDIATE 'ALTER TABLE xx_zrv_wf2_notifications DROP CONSTRAINT zwf2_ck_ntf_1';
EXCEPTION
  WHEN OTHERS THEN
    IF SQLCODE <> -2443 THEN RAISE; END IF; -- the constraint does not exist
END;
/
ALTER TABLE xx_zrv_wf2_notifications ADD CONSTRAINT zwf2_ck_ntf_1 CHECK (
  event_code IN ('TASK_ASSIGNED', 'APPROVED', 'REJECTED', 'RETURNED', 'CANCELLED',
                 'ACTIVITY_ASSIGNED', 'ACTIVITIES_DONE', 'INFO_REQUESTED', 'INFO_ANSWERED')
);
