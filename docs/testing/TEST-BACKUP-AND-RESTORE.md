# TEST database backup, baseline and restore

Status: runbook. It documents the evidence the security control needs; it does not authorize a
database action on its own. Any snapshot, restore, clone or write on Oracle TEST still needs the
owner/DBA approval required by G1.

Scope: the shared Oracle TEST database used by `server/` (and the running CI3 application). The
legacy `zamil-attendance` reference app is out of scope.

## Why this exists

A backup nobody has restored is not evidence. The control is:

1. before a live test, capture a known baseline and take a restore point;
2. run the test;
3. prove the data returned to the baseline, or restore and prove it;
4. keep the evidence.

Today the repository has no such step. `npm test` is database-free (fakes), but the manual scripts
write to TEST:

- `server/scripts/hr-live-crud.js` (`npm run hr:live-crud`) creates records through the API and
  deletes them in `finally`. A crash between create and delete leaves rows behind.
- `docs/testing/hrms-recruitment-audit.md` records one-off cleanup SQL, which depends on someone
  remembering every row.

## What is covered

`server/scripts/db-baseline.js` is read-only. It records, for the tables the live HR checks touch:

- row count;
- highest identifier, where the table has a stable one.

It never reads row contents and never prints credentials. It refuses to run when `NODE_ENV` is
`production` or when `DB_NAME` is not the TEST database.

Tables currently watched (edit `TABLES` in the script when a live test touches a new one):

| Table                            | Identifier       |
| -------------------------------- | ---------------- |
| `XXZPI_PER_REQUISITIONS_ALL`     | `REQUISITION_ID` |
| `XXZP_ALL_ATTACHMENTS`           | `HEADER_ID`      |
| `XXZP_INTERVW_ASSESMNT_HEADER_T` | `HEADER_ID`      |
| `XXZP_INTERVIEW_EVAL_T`          | count only       |
| `XXZP_PAF_PROBATION_HEADER`      | `HEADER_ID`      |
| `XXZP_PAF_PROBATION_LINES`       | `LINE_ID`        |
| `XXZP_NEW_HIRETRAINING_SS_HDR_T` | `HEADER_ID`      |
| `XXZP_NEW_HIRETRAIN_PROD_HDR_T`  | `HEADER_ID`      |
| `XXZP_NEW_HIRETRAIN_SS_LINE_T`   | `DEP_LINE_ID`    |
| `XXZP_NEW_HIRETRA_PROD_LINES_T`  | `DEP_LINE_ID`    |
| `XXZP_EMPLOYMENT_OFFER_HEADER_T` | `HEADER_ID`      |
| `XXZP_EMPLOYMENT_OFFER_LINES_T`  | count only       |

Known limit: counts and maximum identifiers detect added or removed rows, not edits to an existing
row. For a change that edits records, add a business checksum (for example a sum of a status column)
to the script for that window, or verify the edited record by hand and attach the result.

## Before a live TEST test

1. Get owner/DBA approval for the window and the exact operations (G1).
2. Ask the DBA to create a restore point or snapshot of TEST immediately before the run. Record the
   timestamp and the snapshot name in the evidence log below.
3. Capture the baseline from the machine that holds the TEST wallet:

   ```powershell
   cd server
   npm run db:baseline
   ```

   The file is written to `server/.db-baseline/` (gitignored). Keep it; do not commit it.

4. Run the live test.
5. Capture again and compare:

   ```powershell
   npm run db:baseline:compare -- .db-baseline/baseline-YYYYMMDDTHHMMSSZ.json
   ```

   `Result: PASS` means every watched table has the same row count and maximum identifier as the
   baseline. A FAIL line shows the table and both values.

6. If the result is FAIL:
   - stop using TEST for writes;
   - identify the remaining rows by the IDs printed by the live script or by the delta in the report;
   - remove only rows the test created, or ask the DBA to restore the snapshot;
   - capture the baseline again and keep both reports with the incident/cleanup note.

## Restore drill (at least once, then quarterly)

The drill proves that the snapshot can actually be restored, not just created.

1. Owner/DBA approval (G1). Use a scratch target, never overwrite TEST to "test a restore".
   - Preferred: restore the snapshot into a clone/database with a different name
     (`..._RESTORECHK`), using the DBA's normal OCI/ADW procedure.
   - Do not point the application at the scratch target; run the baseline script with a temporary
     wallet/config that resolves to it.
2. Capture the baseline **before** the drill on TEST, then restore the snapshot taken at that same
   moment into the scratch target.
3. Run the baseline capture against the scratch target and compare it with the pre-restore file.
   Every watched table must match.
4. Record: snapshot name, restore start/end time, scratch database name, baseline file names,
   compare result, operator and approver.
5. Drop or stop the scratch clone afterwards through the DBA procedure.

A drill that cannot restore is a finding, not a failed drill: raise it before the next live test.

## Evidence log

Add a row to `docs/testing/TEST-BACKUP-EVIDENCE.md` (create it on the first drill) or to the
security audit sheet:

| Date | Purpose | Snapshot / restore point | Baseline file | Compare result | Operator | Approver |
| ---- | ------- | ------------------------ | ------------- | -------------- | -------- | -------- |
|      |         |                          |               |                |          |          |

## Command reference

| Command                                      | Effect                                                          |
| -------------------------------------------- | --------------------------------------------------------------- |
| `npm run db:baseline`                        | read-only capture to `server/.db-baseline/<timestamp>.json`     |
| `npm run db:baseline -- --out before.json`   | capture to a chosen file                                        |
| `npm run db:baseline:compare -- before.json` | capture now, compare with `before.json`, exit 1 on a difference |

There is deliberately no `restore` or `reset` command in the repository. Restoring is a DBA action;
making it a one-line script would invite unapproved destructive runs against a database shared with
the running CI3 application.

## Guardrails

- Never read, print or commit the wallet, `.env`, `.env.local` or connection strings.
- Never run these commands with `NODE_ENV=production`.
- Never restore over TEST during working hours without owner approval and a freeze on writes.
- The application and CI3 share TEST; a restore rewinds both. Coordinate before restoring.
