# 2026-12-21 — Employee celebrations (consolidated tracking)

Consolidates the 3 ad-hoc tracking tables from the earlier 2026-12-21/2026-12-22 packages
into 2 generic, type-discriminated tables so new celebration kinds (birthday, work
anniversary, employee of the month, etc.) need no new table or migration.

| Table | Purpose |
| ----- | ------- |
| `XX_ZRV_EMP_CELEBRATION_EMAILS` | System-sent celebration emails (birthday, work anniversary, …). One row per `(type, employee, year)`. |
| `XX_ZRV_EMP_CELEBRATION_WISHES` | Peer-to-peer celebration wishes (birthday, …). One row per `(type, recipient, sender, day)`. |

A single `NOTIFICATION_TYPE` / `WISH_TYPE` column discriminates the celebration kind.
Backend code lives in `server/src/modules/hr/employee-services/` and references the type
constants in `celebrationTypes.js`.

## Run order

1. `00-precheck.sql`: confirm TEST / `XXZP`, the 3 ad-hoc tables exist, and the 2 consolidated tables do not.
2. `01-migration.sql`: drop the 3 ad-hoc tables and create the 2 consolidated tables and indexes.
3. `03-verify.sql`: confirm the 2 consolidated tables exist with valid constraints and indexes, and the 3 ad-hoc tables are gone.
4. `02-rollback.sql`: removes only the 2 consolidated tables and permanently deletes their history. The ad-hoc tables are NOT recreated.

This package is DDL only. Apply it only to TEST after the owner authorizes the migration. PROD requires separate approval.