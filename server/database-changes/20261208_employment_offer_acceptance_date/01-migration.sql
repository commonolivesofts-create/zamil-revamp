-- Run after the approved requisition HEADCOUNT migration and TEST precheck.
-- Existing accepted offers keep using their linked requisition's legacy date.
-- This column can be dropped before first use. After recording dates, fix forward.
ALTER TABLE XXZP.XXZP_EMPLOYMENT_OFFER_HEADER_T ADD (ACCEPTED_DATE DATE);
