-- Workflow Manager V2 runtime schema — read-only precheck. Expected: connected to TEST as XXZP;
-- the 9 configuration tables exist (first count = 9); ZERO rows in the two collision queries.
SELECT USER AS current_user, SYS_CONTEXT('USERENV', 'DB_NAME') AS db_name FROM dual;

SELECT COUNT(*) AS wf2_configuration_tables
  FROM user_tables
 WHERE table_name IN ('XX_ZRV_WF2_FORMS', 'XX_ZRV_WF2_FORM_MAPPINGS', 'XX_ZRV_WF2_WORKFLOWS',
                      'XX_ZRV_WF2_WORKFLOW_VERSIONS', 'XX_ZRV_WF2_BINDINGS', 'XX_ZRV_WF2_TEMPLATES',
                      'XX_ZRV_WF2_TEMPLATE_VERSIONS', 'XX_ZRV_WF2_REVIEWS', 'XX_ZRV_WF2_DELEGATIONS');

SELECT object_name, object_type
  FROM user_objects
 WHERE object_name IN ('XX_ZRV_WF2_INSTANCES', 'XX_ZRV_WF2_STAGES', 'XX_ZRV_WF2_TASKS',
                       'XX_ZRV_WF2_ACTIONS', 'XX_ZRV_WF2_RFIS', 'XX_ZRV_WF2_FYIS',
                       'XX_ZRV_WF2_OUTBOX', 'XX_ZRV_WF2_EXCEPTIONS');

SELECT constraint_name
  FROM user_constraints
 WHERE REGEXP_LIKE(constraint_name, '^ZWF2_(PK|FK|UQ|CK)_(INS|STG|TSK|ACT|RFI|FYI|OBX|EXC)(_|$)');
