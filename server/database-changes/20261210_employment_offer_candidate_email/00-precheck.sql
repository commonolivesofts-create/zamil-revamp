-- Employment offer: candidate e-mail (the offer letter is e-mailed when HR marks it as sent).
-- Confirm the header table exists and CANDIDATE_EMAIL is absent.
SELECT COLUMN_NAME, DATA_TYPE, DATA_LENGTH, NULLABLE
  FROM ALL_TAB_COLUMNS
 WHERE OWNER = 'XXZP'
   AND TABLE_NAME = 'XXZP_EMPLOYMENT_OFFER_HEADER_T'
   AND COLUMN_NAME IN ('HEADER_ID', 'EMPLOYEE_NAME', 'CANDIDATE_EMAIL');
-- Expected: HEADER_ID and EMPLOYEE_NAME present; CANDIDATE_EMAIL absent.
