# 2026-12-12 — Workflow Manager V2: outbox SENDING status and worklist indexes

**Target:** Oracle TEST first, schema `XXZP`. PROD needs a separate approval. Apply **before**
deploying the application release that writes `SENDING`.

## 1. Outbox `SENDING` status (prevents duplicate e-mails)

A sender used to "claim" an outbox row without changing its status, so a second sender (the
background send after a step, the sweep, or an administrator's retry) could claim and send the
same e-mail again. The claim now moves the row `PENDING`/`FAILED` → `SENDING`, delivery moves it
`SENDING` → `SENT`/`FAILED`, and the sweep re-queues rows left `SENDING` by a crash. This adds
`SENDING` to `ZWF2_CK_OBX_1`; existing rows are unchanged.

## 2. Worklist indexes

| Index | Serves |
|---|---|
| `ZWF2_IX_INS_SUBMITTER` on `XX_ZRV_WF2_INSTANCES (submitted_by, submitted_at)` | "My requests" (`requester_user_id = :u OR submitted_by = :u`; the requester side is already indexed) |
| `ZWF2_IX_TSK_DONE` on `XX_ZRV_WF2_TASKS (completed_by, status, completed_at)` | "Decided by me" history |
| `ZWF2_IX_RFI_BY` on `XX_ZRV_WF2_RFIS (asked_by_user_id, status)` | "Waiting for information" (questions I asked) |

Without them each of these lists and its count full-scans its table for every user.

## Run order

1. Connect to TEST as `XXZP` and run `00-precheck.sql`.
2. Run `01-migration.sql` (idempotent for the indexes: an index that already exists is skipped).
3. Run `03-verify.sql`.
4. `02-rollback.sql` only after rolling the application back; it stops while any outbox row is
   `SENDING`.

Oracle DDL commits implicitly; inspect the data dictionary after a partial failure before retrying.
