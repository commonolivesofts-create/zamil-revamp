-- Workflow Manager V2 runtime schema — rollback. Drops ONLY the eight runtime tables created by
-- 01-migration.sql (children first). All requests, tasks, history and queued emails are lost:
-- export them first if they matter. The configuration schema is left in place.
DROP TABLE xx_zrv_wf2_exceptions PURGE;
DROP TABLE xx_zrv_wf2_outbox PURGE;
DROP TABLE xx_zrv_wf2_fyis PURGE;
DROP TABLE xx_zrv_wf2_rfis PURGE;
DROP TABLE xx_zrv_wf2_actions PURGE;
DROP TABLE xx_zrv_wf2_tasks PURGE;
DROP TABLE xx_zrv_wf2_stages PURGE;
DROP TABLE xx_zrv_wf2_instances PURGE;
