-- Rollback for 01-migration. Removes every recorded candidate e-mail address.
ALTER TABLE XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T DROP (CANDIDATE_EMAIL);
