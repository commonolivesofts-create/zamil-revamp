-- Drops the five tables Expense Hub no longer uses, with their data. DESTRUCTIVE: run only after
-- 01-migration.sql, after the new server version is deployed, and with the owner's approval.
-- Also removes four options the approval workflow replaced.
SET SERVEROUTPUT ON

DECLARE
  TYPE names IS TABLE OF VARCHAR2(30);
  l_tables names := names('EH_APPROVAL_STEPS', 'EH_APPROVAL_RULES', 'EH_DELEGATIONS', 'EH_USER_BU_SCOPE', 'EH_ROLE_ASSIGNMENTS');
  l_open   NUMBER;
  l_count  NUMBER;
BEGIN
  SELECT COUNT(*) INTO l_count FROM user_tables WHERE table_name = 'EH_APPROVAL_STEPS';
  IF l_count > 0 THEN
    EXECUTE IMMEDIATE q'[SELECT COUNT(*) FROM eh_approval_steps WHERE status IN ('WAITING','PENDING')]' INTO l_open;
    IF l_open > 0 THEN
      RAISE_APPLICATION_ERROR(-20000, l_open || ' old approval steps are still open');
    END IF;
  END IF;
  FOR i IN 1 .. l_tables.COUNT LOOP
    SELECT COUNT(*) INTO l_count FROM user_tables WHERE table_name = l_tables(i);
    IF l_count > 0 THEN
      EXECUTE IMMEDIATE 'DROP TABLE ' || l_tables(i) || ' CASCADE CONSTRAINTS PURGE';
      DBMS_OUTPUT.PUT_LINE(l_tables(i) || ' dropped');
    END IF;
  END LOOP;
END;
/

DELETE FROM eh_system_options WHERE option_key IN ('CEO_THRESHOLD_SAR', 'APPROVAL_MAX_LEVELS', 'REMINDER_DAYS', 'ESCALATION_DAYS');
COMMIT;
