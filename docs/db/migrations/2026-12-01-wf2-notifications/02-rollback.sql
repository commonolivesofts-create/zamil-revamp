-- Roll back only the in-app notifications table introduced by this package.
-- This permanently deletes notification history; run only with explicit approval.
DROP TABLE xx_zrv_wf2_notifications CASCADE CONSTRAINTS PURGE;
