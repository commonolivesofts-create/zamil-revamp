# 2026-11-26 — Workflow Manager V2 runtime schema

**Gate:** G1 (DDL). **Target:** Oracle TEST, schema `XXZP`. **Owner approval:** granted by the feature owner for TEST (Claude applies V2 DDL to TEST only); PROD needs a separate approval.

This package creates the eight tables that live approvals use: submission (E1), decisions (E2), transfers (E3), requests for information and FYI (E4), mail and timing (E5), and cycles and monitoring (E6). All are created now, so later slices need no further DDL. The package adds no data and touches no existing object. V1 (`XX_ZRV_WF_*`) and the business tables are not referenced.

| Table | Purpose |
|---|---|
| `XX_ZRV_WF2_INSTANCES` | One approval **cycle** of a business record. It pins the binding, workflow version and mapping version used, and holds a snapshot of the values and the resolved hierarchy. |
| `XX_ZRV_WF2_STAGES` | The levels of a cycle, including return-for-correction iterations. |
| `XX_ZRV_WF2_TASKS` | Who must act: the original approver, the current holder and who they act on behalf of. |
| `XX_ZRV_WF2_ACTIONS` | Append-only history: every submission, assignment, decision, transfer, RFI, status change and exception. |
| `XX_ZRV_WF2_RFIS` | Requests for information. At most one can be open per request. |
| `XX_ZRV_WF2_FYIS` | Information-only recipients of an activated stage. |
| `XX_ZRV_WF2_OUTBOX` | Emails, rendered when written and sent right after commit. Failures stay visible for a manual retry. |
| `XX_ZRV_WF2_EXCEPTIONS` | Recoverable problems, for example a submission that could not be routed. |

## Invariants

The database enforces these:
- A business record has at most one running cycle, either in approval or returned for correction (`ZWF2_UX_INS_ACTIVE`). A double submission cannot create two.
- Cycle numbers are unique per record (`ZWF2_UQ_INS_1`).
- There is one open task per stage and original approver (`ZWF2_UX_TSK_OPEN`).
- At most one request for information is open per request (`ZWF2_UX_RFI_OPEN`).
- One email per dedupe key (`ZWF2_UQ_OBX_1`). A retry never produces a second copy.

The service layer enforces the rest, under row locks:
- Only the current holder of an open task may act.
- History rows are never updated.

## Run order

1. `00-precheck.sql`: must show user `XXZP` on the TEST database, **9** configuration tables, and **no** rows in the two collision queries.
2. `01-migration.sql`: creates the tables.
3. `03-verify.sql`: should report **17** WF2 tables, all runtime constraints `ENABLED`/`VALIDATED` and all indexes `VALID`.
4. `02-rollback.sql`: undo. It drops only these eight tables, and all runtime data with them. Roll this package back **before** the configuration package.
