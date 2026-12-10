-- Back to the legacy statuses. Only an HR-recorded acceptance (Completed, which has ACCEPTED_DATE)
-- becomes the legacy 'Accepted'. A candidate-link acceptance (Accepted without an acceptance date)
-- goes back to 'Complete' with Draft and Sent, so the old code neither locks it nor counts it
-- toward the requisition headcount.
UPDATE XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T SET STATUS = 'Complete' WHERE STATUS IN ('Draft', 'Sent', 'Accepted');
UPDATE XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T SET STATUS = 'Accepted' WHERE STATUS = 'Completed';
COMMIT;
DROP INDEX XXZP.XXZP_EMP_OFFER_TOKEN_U1;
ALTER TABLE XXZP.XXZP_EMPLOYMENT_OFFER_VERSION_T DROP COLUMN ACCEPT_TOKEN_HASH;
ALTER TABLE XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T DROP (ACCEPT_BY_DATE, CANDIDATE_ACCEPTED_AT);
