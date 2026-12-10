-- Precheck: run as XXZP. Read-only.
SELECT SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA') AS current_schema FROM DUAL;

-- Expect one row: ZWF2_CK_INS_1 on XX_ZRV_WF2_INSTANCES with the five baseline statuses.
SELECT constraint_name, search_condition_vc
  FROM user_constraints
 WHERE table_name = 'XX_ZRV_WF2_INSTANCES'
   AND constraint_name = 'ZWF2_CK_INS_1';

-- Current status distribution (for the record).
SELECT status, COUNT(*) AS cnt FROM xx_zrv_wf2_instances GROUP BY status ORDER BY status;
