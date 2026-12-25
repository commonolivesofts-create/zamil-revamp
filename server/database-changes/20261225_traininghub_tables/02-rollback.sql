-- Rollback of 01-migration.sql: drops the Training Hub tables ONLY WHILE ALL OF THEM ARE EMPTY.
-- Connect as the owner of the tables, and switch TRAINING_HUB_MODULE_ENABLED off first.
-- It refuses, and changes nothing, when any table holds a row: requests, skill levels and exam
-- results exist nowhere else, and the tables may be those of the standalone hub. To remove them
-- all the same, export them and empty them by hand first.
SET SERVEROUTPUT ON
WHENEVER SQLERROR EXIT FAILURE

DECLARE
  TYPE names IS TABLE OF VARCHAR2(30);
  l_tables names := names(
    'TH_SYNC_RUNS',
    'TH_AUDIT_LOG',
    'TH_NOTIFICATIONS',
    'TH_EXAM_RESULTS',
    'TH_EXAM_QUESTIONS',
    'TH_EXAMS',
    'TH_ATTENDANCE',
    'TH_SETTINGS',
    'TH_ELIGIBILITY_RULES',
    'TH_DELEGATIONS',
    'TH_WORKFLOW_STEPS',
    'TH_APPROVAL_STEPS',
    'TH_REQUESTS',
    'TH_SESSIONS',
    'TH_SKILL_LEVEL_HISTORY',
    'TH_EMPLOYEE_SKILLS',
    'TH_POSITION_SKILLS_APPR',
    'TH_POSITION_SKILLS',
    'TH_POSITION_JOBS',
    'TH_POSITIONS',
    'TH_SKILLS',
    'TH_SKILL_CATEGORIES',
    'TH_EMPLOYEE_EXT',
    'TH_EMPLOYEES'
  );
  l_filled VARCHAR2(4000);
  l_count  PLS_INTEGER;

  FUNCTION is_there(p_table VARCHAR2) RETURN BOOLEAN IS
    l_found PLS_INTEGER;
  BEGIN
    SELECT COUNT(*) INTO l_found FROM user_tables WHERE table_name = p_table;
    RETURN l_found > 0;
  END;
BEGIN
  FOR i IN 1 .. l_tables.COUNT LOOP
    IF is_there(l_tables(i)) THEN
      EXECUTE IMMEDIATE 'SELECT COUNT(*) FROM ' || l_tables(i) || ' WHERE ROWNUM = 1' INTO l_count;
      IF l_count > 0 THEN
        l_filled := l_filled || ' ' || l_tables(i);
      END IF;
    END IF;
  END LOOP;
  IF l_filled IS NOT NULL THEN
    RAISE_APPLICATION_ERROR(-20000, 'Nothing was dropped. These tables hold data:' || l_filled);
  END IF;
  FOR i IN 1 .. l_tables.COUNT LOOP
    IF is_there(l_tables(i)) THEN
      EXECUTE IMMEDIATE 'DROP TABLE ' || l_tables(i) || ' PURGE';
      DBMS_OUTPUT.PUT_LINE(l_tables(i) || ' dropped');
    END IF;
  END LOOP;
END;
/
