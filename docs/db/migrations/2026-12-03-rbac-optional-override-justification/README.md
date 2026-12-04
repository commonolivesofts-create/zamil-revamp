# RBAC optional permission override justification

Allows an administrator to save a user permission override without entering a justification. The
API stores an omitted or whitespace-only value as `NULL`; supplied text remains limited to 500
characters.

The existing `XXZP.XX_ZRV_USER_PERMISSION_OVERRIDES` schema requires a nonblank
`JUSTIFICATION` through both `NOT NULL` and `CK_ZRV_UPO_REASON`. This migration drops that check
and makes the column nullable. It does not change existing rows.

## Run order

1. Connect to the TEST database as `XXZP` and run `00-precheck.sql`.
2. Review that the table and old constraint match the expected baseline.
3. Run `01-migration.sql`.
4. Run `03-verify.sql` and confirm `JUSTIFICATION` is nullable and the old check is absent.
5. Use `02-rollback.sql` only if no override row has a NULL justification.

This package contains DDL only and does not connect to a database or apply itself. Apply to TEST
first and verify before scheduling a production migration. Oracle DDL commits implicitly; inspect
the data dictionary after any partial failure before retrying.

## Rollback

Rollback restores the original `NOT NULL` column and `CK_ZRV_UPO_REASON` check. It stops if any
override currently has a NULL justification so that rollback cannot discard or invent a reason.
