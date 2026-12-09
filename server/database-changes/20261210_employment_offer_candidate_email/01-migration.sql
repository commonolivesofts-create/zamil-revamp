-- Run on TEST after 00-precheck. Apply BEFORE deploying the code that reads/writes the column.
-- Nullable: existing offers and the legacy CI3 screens are unaffected.
-- For an app principal other than XXZP, existing grants on the table already cover the column.
ALTER TABLE XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T ADD (CANDIDATE_EMAIL VARCHAR2(240 BYTE));
