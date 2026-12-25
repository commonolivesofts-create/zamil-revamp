# ExpenseHub merge: baseline (2026-12-24)

Source: `expensehub/` (TypeScript: `apps/api`, `apps/web`, `packages/shared`).

- **Tests before the merge:** shared 121 of 121; API 319 of 321. One failure was reading a QR code
  from a PDF receipt; the other was not identified.
- **Data:** in-memory store only. The DDL in `expensehub/db/migrations` was never executed.
- **Fusion:** mock mode locally. A live test on 24 Oct 2026 created invoice `EH-IPP-2026-000001` in
  the test pod.

## Routes (70, under `/api/v1/expense-hub`)

Every route needs a Zamil session, `EXPENSE_HUB.HUB:VIEW` and an active Expense Hub employee. Every
write needs the CSRF token.

| Method | Path | Access | File |
|---|---|---|---|
| GET | `/me` | HUB:VIEW | expenseHub.routes.js |
| GET | `/admin/integrations` | `INTEGRATIONS_VIEW` | admin.routes.js |
| GET | `/admin/integrations/log` | `SETUP_VIEW` | admin.routes.js |
| POST | `/admin/jobs/:jobName/run` | `INTEGRATIONS_RUN` | admin.routes.js |
| GET | `/admin/setup-history` | `SETUP_VIEW` | admin.routes.js |
| GET | `/approvals/inbox` | HUB:VIEW + line manager or approval role | approvals.routes.js |
| POST | `/approvals/:stepId/approve` | HUB:VIEW + line manager or approval role | approvals.routes.js |
| POST | `/approvals/:stepId/reject` | HUB:VIEW + line manager or approval role | approvals.routes.js |
| POST | `/approvals/:stepId/request-info` | HUB:VIEW + line manager or approval role | approvals.routes.js |
| GET | `/audit/queue` | HUB:VIEW + line manager or approval role | audit.routes.js |
| POST | `/audit/:reportId/receipts/:receiptId/verify` | HUB:VIEW + line manager or approval role | audit.routes.js |
| POST | `/audit/:reportId/lines/:expenseId/adjust` | HUB:VIEW + line manager or approval role | audit.routes.js |
| POST | `/audit/:reportId/release` | HUB:VIEW + line manager or approval role | audit.routes.js |
| POST | `/audit/:reportId/reject` | HUB:VIEW + line manager or approval role | audit.routes.js |
| GET | `/dashboards/employee` | HUB:VIEW + own / step / Finance row check | dashboards.routes.js |
| GET | `/dashboards/approver` | HUB:VIEW + line manager or approval role | dashboards.routes.js |
| GET | `/dashboards/finance` | requirePermission | dashboards.routes.js |
| GET | `/dev/mail` | `INTEGRATIONS_RUN` | dev.routes.js |
| GET | `/dev/fusion` | `PAYABLES_MANAGE`, `INTEGRATIONS_RUN` | dev.routes.js |
| POST | `/dev/fusion/invoices/:id/:action` | `PAYABLES_MANAGE`, `INTEGRATIONS_RUN` | dev.routes.js |
| POST | `/dev/fusion/auto-advance` | `PAYABLES_MANAGE`, `INTEGRATIONS_RUN` | dev.routes.js |
| POST | `/dev/fusion/fail-next` | `PAYABLES_MANAGE`, `INTEGRATIONS_RUN` | dev.routes.js |
| GET | `/expenses` | HUB:VIEW + own / step / Finance row check | expenses.routes.js |
| POST | `/expenses/validate` | HUB:VIEW + own / step / Finance row check | expenses.routes.js |
| POST | `/expenses` | HUB:VIEW + own / step / Finance row check | expenses.routes.js |
| GET | `/expenses/:id` | HUB:VIEW + own / step / Finance row check | expenses.routes.js |
| PATCH | `/expenses/:id` | HUB:VIEW + own / step / Finance row check | expenses.routes.js |
| DELETE | `/expenses/:id` | HUB:VIEW + own / step / Finance row check | expenses.routes.js |
| GET | `/payables` | `PAYABLES_MANAGE` | payables.routes.js |
| POST | `/payables/send` | `PAYABLES_MANAGE` | payables.routes.js |
| POST | `/payables/:id/retry` | `PAYABLES_MANAGE` | payables.routes.js |
| POST | `/payables/refresh-status` | `PAYABLES_MANAGE` | payables.routes.js |
| GET | `/quick-pays` | `QUICK_PAYS_MANAGE` | payables.routes.js |
| POST | `/quick-pays/invoice` | `QUICK_PAYS_MANAGE` | payables.routes.js |
| POST | `/quick-pays/:id/exclude` | `QUICK_PAYS_MANAGE` | payables.routes.js |
| POST | `/receipts` | HUB:VIEW + own / step / Finance row check | receipts.routes.js |
| GET | `/receipts/:id/file` | HUB:VIEW + own / step / Finance row check | receipts.routes.js |
| GET | `/ref/expense-types` | HUB:VIEW + own / step / Finance row check | ref.routes.js |
| GET | `/ref/trips/mine` | HUB:VIEW + own / step / Finance row check | ref.routes.js |
| GET | `/ref/currencies` | HUB:VIEW + own / step / Finance row check | ref.routes.js |
| GET | `/quick-pays/mine` | HUB:VIEW + own / step / Finance row check | ref.routes.js |
| GET | `/ref/coa` | HUB:VIEW + own / step / Finance row check | ref.routes.js |
| GET | `/ref/employees` | HUB:VIEW + own / step / Finance row check | ref.routes.js |
| GET | `/reports` | HUB:VIEW + own / step / Finance row check | reports.routes.js |
| POST | `/reports` | HUB:VIEW + own / step / Finance row check | reports.routes.js |
| GET | `/reports/:id` | HUB:VIEW + own / step / Finance row check | reports.routes.js |
| GET | `/reports/:id/accounting-preview` | HUB:VIEW + own / step / Finance row check | reports.routes.js |
| PATCH | `/reports/:id` | HUB:VIEW + own / step / Finance row check | reports.routes.js |
| DELETE | `/reports/:id` | HUB:VIEW + own / step / Finance row check | reports.routes.js |
| POST | `/reports/:id/submit` | HUB:VIEW + own / step / Finance row check | reports.routes.js |
| POST | `/reports/:id/withdraw` | HUB:VIEW + own / step / Finance row check | reports.routes.js |
| POST | `/reports/:id/correct` | HUB:VIEW + own / step / Finance row check | reports.routes.js |
| POST | `/reports/:id/reply-info` | HUB:VIEW + own / step / Finance row check | reports.routes.js |
| GET | `/setup/prerequisites` | requirePermission | setup.routes.js |
| GET | `/setup/expense-types` | `SETUP_VIEW`, `SETUP_MANAGE` | setup.routes.js |
| POST | `/setup/expense-types` | `SETUP_MANAGE` | setup.routes.js |
| PATCH | `/setup/expense-types/:id` | `SETUP_MANAGE` | setup.routes.js |
| GET | `/setup/options` | `SETUP_VIEW`, `SETUP_MANAGE` | setup.routes.js |
| PATCH | `/setup/options/:key/:bu` | `SETUP_MANAGE` | setup.routes.js |
| GET | `/setup/approval-rules` | `SETUP_VIEW`, `SETUP_MANAGE` | setup.routes.js |
| POST | `/setup/approval-rules` | `SETUP_MANAGE` | setup.routes.js |
| PATCH | `/setup/approval-rules/:id` | `SETUP_MANAGE` | setup.routes.js |
| GET | `/setup/audit-rules` | `SETUP_VIEW`, `SETUP_MANAGE` | setup.routes.js |
| PATCH | `/setup/audit-rules/:code` | `SETUP_MANAGE` | setup.routes.js |
| GET | `/setup/role-assignments` | `SETUP_VIEW`, `SETUP_MANAGE` | setup.routes.js |
| POST | `/setup/role-assignments` | `SETUP_MANAGE` | setup.routes.js |
| DELETE | `/setup/role-assignments/:id` | `SETUP_MANAGE` | setup.routes.js |
| GET | `/setup/bu-scope` | `SETUP_VIEW`, `SETUP_MANAGE` | setup.routes.js |
| POST | `/setup/bu-scope` | `SETUP_MANAGE` | setup.routes.js |
| DELETE | `/setup/bu-scope/:id` | `SETUP_MANAGE` | setup.routes.js |

Removed with the hub's own login: `/auth/*`, `/health*`.

## Pages

| Standalone page | Access | New path (under `/hr/expense-hub`) |
|---|---|---|
| Home (employee, approver, finance sections) | HUB:VIEW | `/` |
| My expenses | HUB:VIEW | `/expenses` |
| Expense entry, new and edit | HUB:VIEW | `/expenses/new`, `/expenses/:id` |
| My reports, with drawer | HUB:VIEW | `/reports`, `/reports/:id` |
| Claim status | HUB:VIEW | `/status` |
| Approvals inbox | approver | `/approvals` |
| Audit queue | Accountant | `/audit` |
| Audit workspace | Accountant | `/audit/:reportId` |
| Payables | PAYABLES:MANAGE | `/payables` |
| Quick Pays | QUICK_PAYS:MANAGE | `/quick-pays` |
| Employee readiness | PREREQUISITES:VIEW | `/readiness` |
| Setup: expense types, options, approval rules, audit rules, roles and scope, history | SETUP:VIEW, SETUP:MANAGE to change | `/setup/*` |
| Integrations | INTEGRATIONS:VIEW, INTEGRATIONS:RUN | `/integrations` |
| Dev: mail outbox, Fusion simulator | see E9 | `/dev/mail`, `/dev/fusion` |
| System status | | dropped (E11) |
