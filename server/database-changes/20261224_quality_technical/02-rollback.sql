-- Rollback for 01-migration. Drops only the tables that 01-migration created (marked by their
-- table comment) and refuses, before dropping anything, when any of them holds a row.
-- Switch the three forms off in Workflow Manager V2 first. Once the forms are in use, fix
-- forward instead.
DECLARE
  L_COUNT NUMBER;
  L_USED  VARCHAR2(1000);
BEGIN
  FOR T IN (SELECT TABLE_NAME FROM ALL_TAB_COMMENTS
             WHERE OWNER = 'XXZP'
               AND TABLE_NAME IN ('XX_EXIST_TR_NEW', 'XX_EXIST_TR_NEW_LINES', 'XXZP_TRIAL_CONSUMPTION',
                                  'XX_VAL_IQ', 'XXZP_TRIAL_CONSUMPTION_NEW', 'NEW_TRAILS')
               AND COMMENTS = 'Created by 20261224_quality_technical') LOOP
    EXECUTE IMMEDIATE 'SELECT COUNT(*) FROM XXZP.' || T.TABLE_NAME INTO L_COUNT;
    IF L_COUNT > 0 THEN
      L_USED := L_USED || ' ' || T.TABLE_NAME || ' (' || L_COUNT || ')';
    END IF;
  END LOOP;
  IF L_USED IS NOT NULL THEN
    RAISE_APPLICATION_ERROR(-20001, 'Rollback refused, tables hold data:' || L_USED);
  END IF;
  FOR T IN (SELECT TABLE_NAME FROM ALL_TAB_COMMENTS
             WHERE OWNER = 'XXZP'
               AND TABLE_NAME IN ('XX_EXIST_TR_NEW', 'XX_EXIST_TR_NEW_LINES', 'XXZP_TRIAL_CONSUMPTION',
                                  'XX_VAL_IQ', 'XXZP_TRIAL_CONSUMPTION_NEW', 'NEW_TRAILS')
               AND COMMENTS = 'Created by 20261224_quality_technical') LOOP
    EXECUTE IMMEDIATE 'DROP TABLE XXZP.' || T.TABLE_NAME;
  END LOOP;
END;
/
