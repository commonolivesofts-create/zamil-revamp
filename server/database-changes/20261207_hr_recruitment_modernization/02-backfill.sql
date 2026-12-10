-- One-time backfill after 01-migration.sql. Re-running only fills rows still missing an ID.
UPDATE XXZPI_PER_REQUISITIONS_ALL
   SET HIRING_CASE_ID = 'REQ-' || TO_CHAR(REQUISITION_ID)
 WHERE HIRING_CASE_ID IS NULL;

COMMIT;
