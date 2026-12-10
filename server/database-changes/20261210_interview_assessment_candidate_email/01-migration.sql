-- Candidate e-mail is captured on the interview assessment; the employment offer reads it through
-- INT_NO (offer ATTRIBUTE10) and e-mails the letter there when HR marks the offer as sent.
-- Apply BEFORE deploying the code. Nullable: existing rows and the legacy CI3 screens are unaffected.
ALTER TABLE XXZP.XXZP_INTERVW_ASSESMNT_HEADER_T ADD (CANDIDATE_EMAIL VARCHAR2(240 BYTE));
