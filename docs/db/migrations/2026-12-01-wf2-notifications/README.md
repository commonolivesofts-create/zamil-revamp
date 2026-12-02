# 2026-12-01 — Workflow Manager V2 in-app notifications

Adds a durable, user-scoped inbox for Workflow Manager V2. Notifications are written in the same
transaction as assignment or outcome changes; the unique deduplication key prevents retries from
creating duplicate inbox entries. Existing configurable email templates and the mail outbox remain
unchanged.

| Table                      | Purpose                                                                                                                      |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `XX_ZRV_WF2_NOTIFICATIONS` | Per-user task assignment and request-outcome notifications, linked to the request and, where applicable, its stage and task. |

Task notifications are created only when the corresponding stage becomes active and go to the
task's current holder (including a valid delegate). The workflow's configured level sequence
continues to determine when each new stage is activated. Approved, rejected, and returned outcomes
notify the requester; cancellation also notifies the requester, actor, and holders of open tasks.

The authenticated API lists a user's notifications with read-state and category filters, supports
individual and bulk mark-as-read operations, and never accepts a recipient ID from the caller.
Read-state changes commit in their own database transaction. If the notification table is absent,
the API returns `WF2_NOTIFICATION_SCHEMA_MISSING` with an administrator-facing setup message.

## Run order

1. `00-precheck.sql`: confirm TEST / `XXZP`, 17 existing WF2 tables, and no notification table.
2. `01-migration.sql`: create the table and indexes.
3. `03-verify.sql`: confirm 18 WF2 tables and valid constraints and indexes.
4. `02-rollback.sql`: removes only this table and permanently deletes its notification history.

This package is DDL only. Apply it only to TEST after the owner authorizes the migration. PROD
requires separate approval.
