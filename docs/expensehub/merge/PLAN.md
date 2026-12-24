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
| E5 | Permissions | The 10 `EXPENSE_HUB.*` keys and four roles of D-59, unchanged. Business-unit scope and approval roles stay in the module's setup |
| E6 | Approvals | The module keeps its own approval and audit engine (chain D-49, separation of duties, audit as the Accountant's step). Moving approvals to Workflow Manager V2, as planned for all hubs, is a follow-up: the audit step adjusts lines and verifies receipts, which WF2 steps cannot do today |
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
| 2 | Oracle data layer passing the same contract tests as the memory store; DDL, seed and preflight scripts | in progress |
| 3 | Client module on the HR building blocks | in progress |
| 4 | Security and concurrency review, design pass, full checks | |
| 5 | Cutover (needs the owner and the DBA) | |

## Cutover checklist

1. Run the DDL in `server/database-changes/20261224_expensehub_tables` on TEST (pre-check first).
2. Register the `EXPENSE_HUB` catalogue in Security Administration and run
   `server/database-changes/20261216_expensehub_roles`.
3. `npm run db:expense-hub-preflight` must pass.
4. Load the setup (expense types, rules, options, approval roles) and run the Fusion people sync.
5. **Check the invoice and report number sequences.** The Fusion test pod already holds invoice
   `EH-IPP-2026-000001`, and numbering would restart in new tables.
6. Set `EXPENSE_HUB_FUSION_MODE=live` with the integration user, then turn both flags on.
7. Run one claim from entry to paid. Then turn jobs on, on one server instance only.
