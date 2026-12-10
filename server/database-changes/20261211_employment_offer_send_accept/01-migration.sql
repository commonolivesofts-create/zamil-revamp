-- Employment offer: Draft -> Sent -> Accepted (candidate e-mail link) -> Completed (HR acceptance date).
-- Requires 20261208_employment_offer_sent_versions. Apply BEFORE deploying the code.
ALTER TABLE XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T ADD (
  ACCEPT_BY_DATE        DATE,
  CANDIDATE_ACCEPTED_AT TIMESTAMP WITH TIME ZONE
);

-- SHA-256 of the one-time accept token (the token itself is never stored).
ALTER TABLE XXZP.XXZP_EMPLOYMENT_OFFER_VERSION_T ADD (ACCEPT_TOKEN_HASH RAW(32));
CREATE UNIQUE INDEX XXZP.XXZP_EMP_OFFER_TOKEN_U1
  ON XXZP.XXZP_EMPLOYMENT_OFFER_VERSION_T (ACCEPT_TOKEN_HASH);

-- Existing rows: a saved offer becomes Draft; an HR-recorded acceptance (with its date) becomes Completed.
UPDATE XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T SET STATUS = 'Draft' WHERE STATUS = 'Complete';
UPDATE XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T SET STATUS = 'Completed' WHERE STATUS = 'Accepted';
COMMIT;
