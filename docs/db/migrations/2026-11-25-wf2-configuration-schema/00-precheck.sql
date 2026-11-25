-- Workflow Manager V2 configuration schema — read-only precheck. Expected: connected to TEST as
-- XXZP, and ZERO rows in the collision queries below. Stop if either returns a row.
SELECT USER AS current_user, SYS_CONTEXT('USERENV', 'DB_NAME') AS db_name FROM dual;

SELECT object_name, object_type
  FROM user_objects
 WHERE object_name LIKE 'XX\_ZRV\_WF2\_%' ESCAPE '\'
    OR object_name LIKE 'ZWF2\_%' ESCAPE '\';

SELECT constraint_name
  FROM user_constraints
 WHERE constraint_name LIKE 'ZWF2\_%' ESCAPE '\';
