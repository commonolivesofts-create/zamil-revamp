-- 007 — Business-unit scope (hub unification Phase 2, 2026-12-16). EXPENSE_HUB permissions come
-- from Security Administration (Zamil RBAC), which has no business-unit dimension; this table says
-- which business units a user's Finance and setup permissions cover. Edited in Setup →
-- Business-unit scope by holders of EXPENSE_HUB.SETUP:MANAGE. Design deliverable (D-33), run in M8.
CREATE TABLE eh_user_bu_scope (
  scope_id       NUMBER GENERATED ALWAYS AS IDENTITY,
  person_id      NUMBER(18)                NOT NULL,
  business_unit  VARCHAR2(10),             -- NULL = all business units
  created_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by     NUMBER(18),
  updated_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by     NUMBER(18),
  version        NUMBER        DEFAULT 1   NOT NULL,
  CONSTRAINT eh_user_bu_scope_pk PRIMARY KEY (scope_id),
  CONSTRAINT eh_user_bu_scope_uk UNIQUE (person_id, business_unit),
  CONSTRAINT eh_user_bu_scope_person_fk FOREIGN KEY (person_id) REFERENCES eh_employees (person_id),
  CONSTRAINT eh_user_bu_scope_bu_ck CHECK (business_unit IN ('AAP','PKG','APP','IPP','FPP'))
);

