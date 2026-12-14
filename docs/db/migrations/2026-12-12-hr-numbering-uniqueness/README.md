# 2026-12-12 — HR numbering and uniqueness

**Target:** Oracle TEST first, schema `XXZP`. PROD needs a separate approval.

The application already prevents these duplicates with a check before it writes, but two
concurrent requests can both pass that check. This package adds the database guarantees the
application now relies on; it answers a refused insert the same way its own check does.

| Object | Guarantee | Index |
|---|---|---|
| `XX_DIGI_TOURIST_VISA.REF_NO` | one letter per reference (NULLs allowed) | `XX_DIGI_TOURIST_VISA_UX_REF` |
| `XX_CON_EMPLOYEE_INFO.EMP_ID` | one contractor employee per id (ids are MAX+1) | `XX_CON_EMPLOYEE_INFO_UX_EMP` |
| `XXZPI_HR_PA_HEADER_TAB` | one non-rejected appraisal per employee and year | `XXZPI_HR_PA_HEADER_UX1` (function-based) |

Each index is created only when no existing unique index already covers the same columns. The
appraisal index matches the application's duplicate rule exactly: `EMPLOYEE_NUMBER` and `YEAR` of
rows whose `NVL(UPPER(STATUS), '-') <> 'REJECTED'` (rejected rows are not indexed).

The tourist-visa reference is now set from the letter's identity `ID` (`ZPIL/<YY>/<id, at least 4
digits>`) in the same transaction as the insert, so the insert itself writes `REF_NO` as NULL for
an instant. If `REF_NO` is `NOT NULL`, the migration relaxes it to nullable; no committed row is
ever left without a reference. Legacy references are random 3-digit numbers (`100`–`999`), so new
4-digit references never repeat one of them.

## Preconditions (review the `00-precheck.sql` output)

1. All three tables exist in schema `XXZP` (not only as synonyms).
2. **No duplicate rows** for any of the three rules; the precheck lists them. The migration stops
   if any exist. Resolve them with the business owner first; do not delete rows blindly.
3. `REF_NO` holds at least 13 characters (`ZPIL/YY/` plus up to 5 digits).
4. Note whether `REF_NO` was `NOT NULL`; it is needed to roll back exactly.

## Run order

1. Connect to TEST as `XXZP`, run `00-precheck.sql`, and review the preconditions above.
2. Run `01-migration.sql`.
3. Run `03-verify.sql`: each guarded column is covered by a `UNIQUE`, `VALID` index and `REF_NO`
   is nullable.
4. Deploy the application release that relies on them **after** this migration.

Oracle DDL commits implicitly; after a partial failure inspect the data dictionary before
retrying. The migration is re-runnable: an index that already exists is skipped.

## Rollback

`02-rollback.sql` drops only the three indexes this package creates, when present. If the
precheck showed `REF_NO` as `NOT NULL`, set `v_restore_ref_not_null := TRUE` in the script; it
then restores `NOT NULL` only when no row has a NULL reference.
