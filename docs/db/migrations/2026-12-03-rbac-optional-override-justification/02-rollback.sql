-- Restore the original required and nonblank justification rule.
-- Stops if any override has a NULL justification; do not invent historical reasons to force rollback.

DECLARE
  v_schema_name       VARCHAR2(128);
  v_nullable_column   PLS_INTEGER;
  v_reason_constraint PLS_INTEGER;
  v_null_rows         PLS_INTEGER;
BEGIN
  v_schema_name := SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA');
  IF v_schema_name <> 'XXZP' THEN
    RAISE_APPLICATION_ERROR(-20211, 'Connect as XXZP before rolling back this migration');
  END IF;

  SELECT COUNT(*)
    INTO v_nullable_column
    FROM ALL_TAB_COLUMNS
   WHERE OWNER = 'XXZP'
     AND TABLE_NAME = 'XX_ZRV_USER_PERMISSION_OVERRIDES'
     AND COLUMN_NAME = 'JUSTIFICATION'
     AND DATA_TYPE = 'VARCHAR2'
     AND CHAR_USED = 'C'
     AND CHAR_LENGTH = 500
     AND NULLABLE = 'Y';

  IF v_nullable_column <> 1 THEN
    RAISE_APPLICATION_ERROR(-20212, 'JUSTIFICATION is not in the expected nullable state');
  END IF;

  SELECT COUNT(*)
    INTO v_reason_constraint
    FROM ALL_CONSTRAINTS
   WHERE OWNER = 'XXZP'
     AND TABLE_NAME = 'XX_ZRV_USER_PERMISSION_OVERRIDES'
     AND CONSTRAINT_NAME = 'CK_ZRV_UPO_REASON';

  IF v_reason_constraint <> 0 THEN
    RAISE_APPLICATION_ERROR(-20213, 'CK_ZRV_UPO_REASON already exists; inspect before rollback');
  END IF;

  SELECT COUNT(*)
    INTO v_null_rows
    FROM XXZP.XX_ZRV_USER_PERMISSION_OVERRIDES
   WHERE JUSTIFICATION IS NULL;

  IF v_null_rows <> 0 THEN
    RAISE_APPLICATION_ERROR(-20214, 'Rollback stopped: override rows have NULL JUSTIFICATION');
  END IF;
END;
/

ALTER TABLE XXZP.XX_ZRV_USER_PERMISSION_OVERRIDES
  MODIFY (JUSTIFICATION NOT NULL);

ALTER TABLE XXZP.XX_ZRV_USER_PERMISSION_OVERRIDES
  ADD CONSTRAINT CK_ZRV_UPO_REASON CHECK (TRIM(JUSTIFICATION) IS NOT NULL);
