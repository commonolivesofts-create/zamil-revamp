# ExpenseHub full merge into Zamil `client/` + `server/`

Status: started 2026-12-24 on `feat/attendance-merge`. Baseline: [PHASE-0-BASELINE.md](PHASE-0-BASELINE.md).
Recipe: the TrainingHub ([plan](../../traininghub/merge/PLAN.md)) and Attendance
([plan](../../attendance/merge/PLAN.md)) merges.

Goal: ExpenseHub stops being a separate app (ports 7385/7386, own cookie, SSO bridge, dev quick
login) and becomes an HR module of the main app: same shell, session, server and look.

## What is different from the other two merges

- **There is no database to move.** ExpenseHub has only ever run on its in-memory store with demo
  data. The Oracle DDL was written but never executed, and the Oracle data layer was never built.
  The merge has to build it.
- **It writes to Oracle Fusion** (Payables invoices), so mock mode stays the default.

## Decisions

Taken without the owner, who was away and asked for that. Each can still be changed.

| # | Decision | Choice |
|---|---|---|
| E1 | Language | JavaScript + JSDoc, zod → Joi, as in the other merges |
| E2 | Place | Pages `/hr/expense-hub/*`, API `/api/v1/expense-hub/*` |
| E3 | Rollback | `EXPENSE_HUB_MODULE_ENABLED` / `VITE_FEATURE_EXPENSE_HUB_MODULE`, both off by default. The standalone app keeps running and its link stays until the client flag is on (`replacedBy`) |
| E4 | Session | The Zamil session only. Hub login, quick login and cookie are gone. The person is the active `EH_EMPLOYEES` row with the session's employee number; `EH_USERS` is dropped |
| E5 | Permissions | `EXPENSE_HUB.*` keys in Security Administration, the only place that decides access. The module has no roles or scopes of its own; the business units of a role are set on its assignment. **Owner, 25 Dec 2026** |
| E6 | Approvals | Workflow Manager V2, form `EXPENSE_CLAIM`. The module's own approval engine and settings are removed. The audit stays a page of the module, worked while the Accountant's task is open. **Owner, 25 Dec 2026**: [WORKFLOW-AND-ACCESS.md](WORKFLOW-AND-ACCESS.md) |
| E7 | Data | `EXPENSE_HUB_DATA_MODE=oracle` is the default (tables `EH_*`, main LOW pool). `memory` runs the module on demo data before the tables exist; production refuses it. `EXPENSE_HUB_DEV_PERSONA` (memory only) chooses the demo person everyone acts as |
| E8 | Mail | The main app's Office 365 delivery, including its test-recipient override. The default is the outbox: nothing is sent |
| E9 | Dev tools | Mail outbox and Fusion simulator only with `EXPENSE_HUB_DEV_TOOLS`, behind a permission; production refuses them |
| E10 | Receipts | On the server's disk (D-18), served only after an access check |
| E11 | System status page | Dropped; Integrations shows the sync state and the main app has its own health check |

## Phases

| Phase | Content | State |
|---|---|---|
| 0 | Baseline: routes, permissions, tables, pages, tests | done |
| 1 | Server module on the memory store, original specs ported | done |
| 2 | Oracle data layer passing the same contract tests as the memory store; DDL, seed and preflight scripts | built; never run on Oracle (the DDL needs approval) |
| 3 | Client module on the HR building blocks (22 routes) | done |
| 4 | Security and concurrency review, design pass, full checks | done, on demo data |
| 5 | Cutover (needs the owner and the DBA) | not started |

## Trying it locally

`server/.env`: `EXPENSE_HUB_MODULE_ENABLED=true`, `EXPENSE_HUB_DATA_MODE=memory`,
`EXPENSE_HUB_DEV_PERSONA=1005`, `EXPENSE_HUB_DEV_TOOLS=true`. `client/.env`:
`VITE_FEATURE_EXPENSE_HUB_MODULE=true`. The data is in `server/attachments/expense-hub/`; delete
that folder's `demo-data.json` and `mock-fusion.json` together to start again.

## Open questions

- The call log needs `SETUP:VIEW` while running a job needs `INTEGRATIONS:RUN`, so someone may run
  jobs without seeing the log. Kept as in the standalone app.

## Cutover checklist

Commands are from `server/`. **On TEST, steps 1–5 are done (25 Dec 2026)**, including the change
to Workflow Manager V2 and Security Administration: `EXPENSE_HUB.AUDIT:MANAGE` is registered, the five roles have their
permissions, 1653 is the finance approver and 2502 the accountant for AAP and PKG, the five old tables and four
options are gone, and `EXPENSE_CLAIM` is live. The preflight passes with nothing open. A simulated claim
of each of the 19 active accounts finds every approver except for 2395 and 2406, whose managers (2457, 2515; 2223)
have no account. One test claim, `EH-AAP-2026-000001`
(100 SAR, 2172), went through 1653, 2280, 1653 and the audit of 2502 to `READY_FOR_PAYMENT`; it was not sent to
Payables and used the first AAP number. Each decision took 11 to 18 seconds from a developer PC, where every
database round trip costs about 0.2 s; since the round trips were cut it takes 5 to 7 seconds there (submitting 28 → 15,
rolled-back runs of the whole claim). Measure it on the deployed server. The setup (39 options, 5 approval and 5 audit
rules), 8 expense types, 170 people and 5 approver assignments were loaded once from the standalone
app's `storage/dev-data.json`, with IPP / FPP written as AAP / PKG.
The same file gave the chart of accounts (383 values) and 111 exchange rates up to 15 Oct 2026.
`XX_DIGI_FLEX_VALUES` / `XX_DIGI_GL_MASTER` hold the retired 4-digit accounts and
`XX_DIGI_GL_DAILY_RATES` 8 old rows, so they were not used. Of segment 6 only the default `0000000`
was loaded: the rest is a detail ledger with codes for people, and `/ref/coa` is open to every user.
Business trips, Quick Pays and old claims were not loaded. The Fusion imports are refused while
`EXPENSE_HUB_FUSION_MODE=mock` is used with the database. Step 6 onwards is open.

**For Finance before step 7:** all 15 `ACCT_*` options (liability, input VAT, advance, card, Quick Pay)
name accounts that are not in the chart (location `001`, cost centre `110`, 6-digit segment 6), and the
expense types use payroll accounts: Meal = 55201 Salaries, Coffee, Fuel and Extra Expense = 55202
Wages, Hotel = 55203 Housing Allowance.

1. On TEST, run `00-precheck.sql` and `01-migration.sql` of
   `database-changes/20261224_expensehub_tables` (24 tables, 6 triggers).
2. Run `database-changes/20261225_role_business_units`, register the permissions
   (`npm run db:rbac-register -- --target=TEST --module=EXPENSE_HUB`, then `--apply`), and run
   `database-changes/20261216_expensehub_roles`. On TEST also run
   `20261225_expensehub_central_access` (copies the old assignments, then drops the old tables).
3. While the tables are empty, run `scripts/expense-hub-contract.js --target=TEST`. It is the first
   proof of the SQL, triggers and row locks on a real Oracle; it commits nothing.
4. Load the setup with `scripts/expense-hub-seed-setup.js --target=TEST` (dry run), then `--apply`.
5. Set up the approval: `scripts/expense-hub-workflow-setup.js --target=TEST --ceo=<number>` (dry
   run), `--apply`, simulate a claim in Workflow Manager V2, then `--apply --go-live`
   ([guide 23](../../workflow-manager-v2/guides/23-EXPENSE-CLAIM-WORKFLOW.md)). Then
   `npm run db:expense-hub-preflight` must pass. A deployed client also needs
   `VITE_FEATURE_WORKFLOW_MANAGER_V2=true`, or approvers have no "My approvals" page (only
   development builds show it without the switch).
6. **Set the document counters in `EH_DOC_SEQUENCES`.** Numbering starts at 1, the Fusion test pod
   already holds invoice `EH-IPP-2026-000001`, and a send reuses an open invoice with the same
   number and supplier.
7. `npm run fusion:expense-hub-bip-check` (read-only), then set `EXPENSE_HUB_FUSION_MODE=live` with
   the integration user and import people. A finance user needs an `EH_EMPLOYEES` row too.
   The reports themselves are in `fusion-reports/`; `npm run fusion:bip-deploy -- --hub=expense-hub`
   lists what it would upload, `--apply` uploads it with the BI author account.
8. Receipts are on the server's disk: all instances must share `EXPENSE_HUB_RECEIPTS_DIR`, and it
   must be backed up. Set `TRUST_PROXY_HOPS` correctly, because rate limits are per address.
9. Approval e-mails are Workflow Manager V2's:
   - Publish a **global** e-mail template for each event (submitted, task assigned, transferred,
     information requested and answered, approved, rejected, returned, cancelled); without one a claim
     sends no e-mail for that event. The preflight warns about each missing one.
   - Schedule `npm run wf2:sla-sweep` (hourly) with the operating system's scheduler. It sends failed
     e-mails again and runs the reminders; nothing else does.
10. Look at Employee readiness: a claim is refused when a line manager (up to 5 levels) has left or has no
    active Zamil account, or when the claimant has no manager at all and is not named in the workflow's
    "Claim of the CEO" route. On TEST, 25 Dec 2026: 57 of 148 active employees, 45 of them because of
    nine managers without an account.
11. Turn both flags on and run one claim from entry to paid. Then turn jobs on (they also send
    ExpenseHub's own e-mails and the Teams posts).
