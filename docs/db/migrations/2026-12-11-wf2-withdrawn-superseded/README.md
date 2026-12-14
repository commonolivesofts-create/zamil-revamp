# 2026-12-11 — Workflow Manager V2: withdrawn and superseded rounds

**Target:** Oracle TEST first, schema `XXZP`. PROD needs a separate approval.

Adds two terminal values to the approval-cycle status of `XX_ZRV_WF2_INSTANCES`
(`ZWF2_CK_INS_1`):

| Status | Meaning |
|---|---|
| `WITHDRAWN` | The requester pulled the request back while it was in approval (or returned). Open tasks closed, the form is back to Draft, approvers were told. An administrator's cancel stays `CANCELLED`. |
| `SUPERSEDED` | The round was returned for correction and the requester resubmitted the corrected record. The round is closed and a new round starts from level 1 with the record read again and approvers resolved again. |

This is additive: existing rows stay valid, no row is changed, and the one-running-round unique
index `ZWF2_UX_INS_ACTIVE` (IN_PROCESS, RETURNED) is unchanged. The application release that
writes the new values must be deployed **after** this migration.

## Run order

1. Connect to TEST as `XXZP` and run `00-precheck.sql`; it must report the baseline constraint.
2. Run `01-migration.sql`.
3. Run `03-verify.sql` and confirm the constraint allows the seven statuses.
4. Use `02-rollback.sql` only after rolling the application back; it stops while any row still
   uses a new status (see below).

The package contains DDL only and does not apply itself. Oracle DDL commits implicitly; inspect
the data dictionary after any partial failure before retrying.

## Rollback

Restores the five-value check. It refuses to run while any instance is `WITHDRAWN` or
`SUPERSEDED`, so no history is rewritten silently. If those rows must stay, keep this migration.
