# 2026-11-25 — Workflow Manager V2 configuration schema

**Gate:** G1 (DDL). **Target:** Oracle TEST, schema `XXZP`. **Owner approval:** granted by the feature owner for TEST on 2026-11-25; PROD needs a separate approval.

This package creates the nine configuration tables used by Workflow Manager V2 Phase 1. It adds no business data and touches no existing object. V1 (`XX_ZRV_WF_*`) and the business tables are not referenced.

| Table | Purpose |
|---|---|
| `XX_ZRV_WF2_FORMS` | Registered forms: code, module, detail route, supported trigger events, runtime switch |
| `XX_ZRV_WF2_FORM_MAPPINGS` | Versioned data mapping for each form: source objects, record key, lookups, lines, field catalogue, status values, scope |
| `XX_ZRV_WF2_WORKFLOWS` | Reusable workflow identities |
| `XX_ZRV_WF2_WORKFLOW_VERSIONS` | Versioned routing design: field contract, conditions, levels, policies, template pins |
| `XX_ZRV_WF2_BINDINGS` | Which forms and events a workflow version serves, so one workflow can serve many forms |
| `XX_ZRV_WF2_TEMPLATES` / `_TEMPLATE_VERSIONS` | Reusable, versioned email templates (EN/AR) |
| `XX_ZRV_WF2_REVIEWS` | Append-only maker/checker and publication history |
| `XX_ZRV_WF2_DELEGATIONS` | Delegation rules ("My Delegations") |

## Invariants

The database enforces these:
- There is at most one `PUBLISHED` version per form mapping, workflow or template. Unique function-based indexes `ZWF2_UX_*_PUB` enforce it.
- There is at most one open (`DRAFT`/`REVIEW`/`APPROVED`) version per form mapping, workflow or template (`ZWF2_UX_*_OPEN`).
- A delegation can never be to oneself, and its end must be after its start.

The service layer enforces the rest:
- Published versions never change.
- Routes never overlap.

## Run order

1. `00-precheck.sql`: must show user `XXZP` on the TEST database and **no** rows in the two collision queries.
2. `01-migration.sql`: creates the tables.
3. `03-verify.sql`: should report 9 tables, all constraints `ENABLED`/`VALIDATED` and all indexes `VALID`.
4. `02-rollback.sql`: undo. It drops these tables and their data. Roll back the V2 runtime package first, if it was applied.
