# Hub access through central RBAC

For developers and operators of TrainingHub, ExpenseHub and the Attendance System. It covers
Phase 1 of the hub unification plan (Security Administration decides who may open each hub) and
Phase 2 for all three hubs (every function needs its own permission). Workflow Manager V2
approvals (Phase 4) come later.

## How a request is checked

1. The browser calls the hub with the Zamil session cookie (`__Host-zr_session`, or `zr_session`
   on the Test profile).
2. The hub API calls `GET /api/v1/access-control/me/hub-context?module=<HUB>` on the main server,
   forwarding that cookie. The main server authenticates the session and answers with
   `{ user, session, permissions }`. `permissions` holds only the requested module's effective
   permissions, as `MODULE.RESOURCE:ACTION`.
   - `module` accepts only `TRAINING_HUB`, `EXPENSE_HUB` or `ATTENDANCE`.
3. The hub requires `<HUB>.HUB:VIEW`. If it is missing, the hub answers 403 `FORBIDDEN` with
   `details.reason = 'NO_HUB_ACCESS'`, and the web app shows a "No access" page.
4. The answer is cached in the hub API for 30 seconds per session token (stored as a sha256 hash).
   Concurrent requests share one call. That cache window is the revocation delay.

The shared code is in `packages/hub-kit` (no runtime dependencies):

| File | Purpose |
|---|---|
| `src/permissions.ts` | Permission keys and checks (deny by default) |
| `src/zamil.ts` | `createZamilClient`: hub-context call, cache, hub access gate, Zamil logout |
| `src/web-app.ts` | Serves the built web app: caching headers, page CSP with inline-script hashes, no source maps |

Each hub imports it through the `@zamil/hub-kit/*` alias, which is set in `apps/api/tsconfig.json`
`paths` and `apps/api/vitest.config.ts`. Tests: `cd packages/hub-kit && npm test`.

### Sign-in in one request

`GET /auth/me?sso=1` (Attendance, ExpenseHub) or `GET /me?sso=1` (TrainingHub) exchanges the Zamil
session for a hub session in the same request. This replaces the earlier
401 → `/auth/sso` → `/me` sequence.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `ZAMIL_HUB_ACCESS_ENFORCED` | `true` | `false` lets every Zamil user open the hub. Each function still needs its own permission. Use it only during the rollout window; the API logs a warning at start-up while it is off |
| `VITE_ZAMIL_LOGIN_URL` (TrainingHub) | empty | Its origin is added to the page CSP `connect-src`, for Workflow Manager V2 calls |

## Rollout order

1. Run `npm run db:rbac-register -- --target=TEST` in `server/` to preview the new catalogue
   rows (modules `TRAINING_HUB`, `EXPENSE_HUB` and `ATTENDANCE`, resource `HUB`, action `VIEW`).
   Apply them with owner approval.
2. Grant the three permissions to the right roles in Security Administration.
3. Deploy the main server and client, then the hubs. If a hub must open before the grants are in
   place, set `ZAMIL_HUB_ACCESS_ENFORCED=false` on that hub. This does not bring back the sidebar
   link; that needs the grant.
4. Remove `ZAMIL_HUB_ACCESS_ENFORCED=false`.

## Attendance System function permissions (Phase 2)

Every page except the Manager View shows organisation-wide data, so each one needs its own
permission. The Manager View lists only the signed-in manager's team (HCM hierarchy) and lets them
decide only their team's leave, so `ATTENDANCE.HUB:VIEW` is enough for it.

| Resource | Actions | Pages and API routes |
|---|---|---|
| `HUB` | VIEW | Opening the system; Manager View (`/manager`, `/manager/decision`); Function & Feature |
| `DASHBOARD` | VIEW | Dashboard (`GET /dashboard`) |
| `LEAVE_REQUESTS` | VIEW | Leave & Requests (`/leave-requests/*`) |
| `SHIFTS` | VIEW, MANAGE | Shifts and Sub Shifts (`/shifts/*`, `/shift-details/*`); MANAGE adds, changes and deletes |
| `TIMETABLES` | VIEW, MANAGE | TimeTable (`/timetables/*`) |
| `OCCASIONS` | VIEW, MANAGE | Occasion (`/occasions/*`) |
| `DAILY_ATTENDANCE` | VIEW, EXPORT | Daily Attendance |
| `ALERTS` | VIEW, EXPORT | Alerts & Exceptions |
| `EMPLOYEE_DETAILS` | VIEW, EXPORT | Employee Details (`/employees/*`) |
| `ABSENCES` | VIEW, EXPORT | Absence |
| `ATTENDANCE_CARD` | VIEW, EXPORT, UPLOAD | Attendance Card; UPLOAD imports punch files (Attendance Interface) |
| `TIMESHEET` | VIEW, EXPORT | Timesheet |
| `PAYROLL_FILE` | VIEW, EXPORT, ADJUST | Payroll File; ADJUST saves adjustments |
| `PROCESSING` | RUN | Generate Attendance (`/processing/*`) |
| `CONTRACTORS` | VIEW, MANAGE, EXPORT | Contractors and Contractor Employees |
| `CONTRACTOR_SUMMARY` | VIEW, EXPORT | Contractor Summary |

- An export needs both VIEW and EXPORT. The shift picker (`GET /shifts/choices`) opens for any of
  SHIFTS, TIMETABLES, OCCASIONS or TIMESHEET VIEW.
- A refusal is 403 `FORBIDDEN` with `details.reason = 'MISSING_PERMISSION'` and
  `details.required`, and is logged. The web app hides the pages, menu items and buttons the user
  may not use; a page opened by URL says "No access to this page". A user without the dashboard
  lands on the first page they may open.
- Code: keys in `attendance/packages/shared/src/permissions.ts` (a test keeps them in step with
  `client/src/config/registry/modules/attendance.module.js`); guards in
  `attendance/apps/api/src/auth/permissions.ts`; `permissions.test.ts` checks that every
  organisation-wide route refuses a user with HUB:VIEW only.
- While `ZAMIL_HUB_ACCESS_ENFORCED=false`, only HUB:VIEW is waived. Function permissions are still
  checked, and `/auth/me` reports HUB:VIEW plus the user's real grants.

**Starter roles** (`server/database-changes/20261216_attendance_roles/`, after rbac-register):

| Role | Grants |
|---|---|
| `ATTENDANCE_USER` | HUB:VIEW (Manager View for line managers) |
| `ATTENDANCE_HR` | Every VIEW and EXPORT (24 grants): all pages and exports, no changes |
| `ATTENDANCE_ADMIN` | All 31: setup changes, processing, uploads, payroll adjustments |

CI3 had no roles, so there are no assignments to migrate: assign users in Security Administration.

## TrainingHub function permissions (Phase 2)

TrainingHub signs in only through the Zamil session: the local password sign-in, change and reset
password, `BOOTSTRAP_ADMINS`, `INITIAL_PASSWORD` and the role grant and revoke screens are gone.
The development quick sign-in remains (never in production); it gives a persona the permissions of
its local roles (`ROLE_PERMISSIONS`).

Row access stays in TrainingHub and needs only `TRAINING_HUB.HUB:VIEW`: an employee's own
requests, skills and exams; a line manager's team (two levels, HCM hierarchy); approval-step
participants and delegates; a session's trainer; a position's owner.

| Resource | Actions | What it allows |
|---|---|---|
| `HUB` | VIEW | Opening TrainingHub and everything self-service |
| `DIRECTORY` | VIEW | Setup → Employees; full employee details in `/lookups` (without it, other employees' position, manager and job are left out) |
| `SETUP` | VIEW, MANAGE | Eligibility rules, settings, approval workflow, job mapping (`/setup/*`, `/jobs`); MANAGE also changes the skills library, employee positions and Fusion job imports |
| `SESSIONS` | MANAGE | Schedule, edit and cancel sessions; run any session as its trainer |
| `POSITIONS` | MANAGE, APPROVE | MANAGE creates, edits and deletes any skill profile; APPROVE approves or returns submitted profiles (a holder's own submission is approved at once) |
| `REQUESTS` | VIEW, MANAGE | VIEW sees every request; MANAGE raises and withdraws requests for anyone and opens anyone's catalog and eligibility |
| `SKILLS` | VIEW, UPDATE | VIEW sees anyone's skills and the company-wide team and gap pages; UPDATE assesses anyone |
| `REPORTS` | VIEW, EXPORT | Company-wide reports; EXPORT downloads `requests.csv` |
| `DELEGATIONS` | MANAGE | Delegations for others, and the full list |
| `AUDIT` | VIEW | Audit log |
| `INTEGRATION` | VIEW, RUN | Fusion sync status; RUN starts a sync |

- A refusal is 403 `FORBIDDEN` with `details.reason = 'MISSING_PERMISSION'` and `details.required`,
  and is logged. The web app hides menu items and buttons from `me.permissions`.
- Code: keys and `ROLE_PERMISSIONS` in `traininghub/packages/shared/src/permissions.ts` (a test
  keeps them in step with `client/src/config/registry/modules/trainingHub.module.js`); checks are
  `can` / `requireCan` in `traininghub/apps/api/src/domain/ctx.ts`.
- While `ZAMIL_HUB_ACCESS_ENFORCED=false`, only HUB:VIEW is waived; function permissions are still checked.
- **Approval routing.** A workflow step routed to a role (HR Lead, Finance, ...) goes to the
  members of the matching Zamil role, read from Security Administration (`TRAINING_HUB_HR_LEAD`
  and so on). Workflow Manager V2 resolves `TRAINING_HUB_HR_LEAD` the same way, as an ordinary
  role; it no longer reads `TH_USER_ROLES`. The WF2 bridge passes the caller's TRAINING_HUB
  permissions to the hub, so "may view" and "may withdraw" match the hub's own pages.

**Roles** (`server/database-changes/20261216_traininghub_roles/`, after rbac-register):

| Role | Grants |
|---|---|
| `TRAINING_HUB_USER` | HUB:VIEW |
| `TRAINING_HUB_TRAINER` | HUB:VIEW (trainers run the sessions they are assigned to) |
| `TRAINING_HUB_FINANCE` | HUB, REQUESTS:VIEW, REPORTS:VIEW and EXPORT (4) |
| `TRAINING_HUB_HR_LEAD` | HUB, DIRECTORY, REQUESTS:VIEW, SKILLS:VIEW, REPORTS:VIEW and EXPORT (6) |
| `TRAINING_HUB_HR_ADMIN` | All 17 |
| `TRAINING_HUB_SYS_ADMIN` | All except POSITIONS:APPROVE (16): an administrator who is not in HR still sends profiles to HR |

`01-migration.sql` copies the existing `TH_USER_ROLES` assignments to the holders' Zamil accounts
(by person number); `00-precheck.sql` lists any holder without an active Zamil account.
`03-optional-all-employees.sql` gives `TRAINING_HUB_USER` to every active employee account, which
keeps today's "everyone can open TrainingHub"; run it only if HR agrees.

Rollout: register the catalogue, run the migration, deploy the main server (WF2 bridge and
resolver) and TrainingHub together. Rolling back TrainingHub needs `02-rollback.sql` only if the
roles themselves must go; the old API still reads `TH_USER_ROLES`, which is kept.

## ExpenseHub permissions

Security Administration is the only place that decides access to ExpenseHub; the module keeps no
roles, scopes or approval settings of its own (owner decision, 2026-12-25,
[design](../expensehub/merge/WORKFLOW-AND-ACCESS.md)).

- A permission says **what** a user may do. **Which business units** it covers is set on the role
  assignment (Security Administration → User roles → business units; empty = all). Column
  `XX_ZRV_USER_ROLES.BUSINESS_UNITS`, migration `20261225_role_business_units`.
- An administrator can pass on only the permissions and business units they hold themselves.
- Menu entries, routes and API checks use the same key, so a page a user may not use is not shown.
- Who approves a claim is decided by Workflow Manager V2 (below), not by a permission. An approver
  needs `WORKFLOW_MANAGER_V2.WORKLIST:VIEW` to act and `EXPENSE_HUB.HUB:VIEW` to open the claim.

| Resource | Actions | What it allows |
|---|---|---|
| `HUB` | VIEW | Opening ExpenseHub: own expenses and claims |
| `CLAIMS` | VIEW | Every report and receipt of the business units covered |
| `AUDIT` | MANAGE | The audit queue and the audit workspace (verify receipts, adjust lines) |
| `FINANCE_DASHBOARD` | VIEW | The Finance block on the home page |
| `PAYABLES` | MANAGE | Send claims to Fusion Payables, retry, refresh status |
| `QUICK_PAYS` | MANAGE | The Quick Pay queue: invoice and exclude |
| `PREREQUISITES` | VIEW | Employee readiness report |
| `SETUP` | VIEW, MANAGE | Expense types, options, audit rules, setup history; MANAGE changes them |
| `INTEGRATIONS` | VIEW, RUN | Interface status; RUN starts a sync job |

**Roles** (`server/database-changes/20261216_expensehub_roles/`, after rbac-register):

| Role | Grants |
|---|---|
| `EXPENSE_HUB_USER` | HUB:VIEW and `WORKFLOW_MANAGER_V2.WORKLIST:VIEW` (2), to withdraw a claim and, for managers, to approve |
| `EXPENSE_HUB_ACCOUNTANT` | HUB, CLAIMS, FINANCE_DASHBOARD, PREREQUISITES, INTEGRATIONS:VIEW, AUDIT:MANAGE, and `WORKFLOW_MANAGER_V2.WORKLIST:VIEW` (7) |
| `EXPENSE_HUB_FINANCE_AP` | HUB, CLAIMS, FINANCE_DASHBOARD, PREREQUISITES, INTEGRATIONS:VIEW, PAYABLES and QUICK_PAYS (7) |
| `EXPENSE_HUB_ADMIN` | HUB, PREREQUISITES, SETUP:VIEW and MANAGE, INTEGRATIONS:VIEW and RUN (6) |
| `EXPENSE_HUB_FIN_APPROVER` | HUB:VIEW and `WORKFLOW_MANAGER_V2.WORKLIST:VIEW` (2); approves at the Finance Manager level |

The administrator does not see claims and Finance does not change setup. Interface failure emails
go to the holders of `PAYABLES:MANAGE` for the business unit.

## Serving production builds

When `apps/web/dist` exists, each hub API serves it:
- `assets/*` (content-hashed) with `Cache-Control: public, max-age=31536000, immutable`;
- `index.html` with `no-cache` and a CSP that allows only `'self'` plus the hashes of its inline
  scripts;
- other files with a one-hour cache;
- never `*.map` files.

Every response is compressed (`compression`). Build with `npm run build` in the hub, then point the
`VITE_EXTERNAL_*` links in `client/.env` at the hub API port instead of the Vite dev port.

## Hub approvals on Workflow Manager V2 (Phase 4)

A hub record that Workflow Manager V2 approves is a hub adapter in the main server
(`server/src/modules/workflow-manager-v2/integration/hubs/`, guide
[08](../workflow-manager-v2/guides/08-FORM-INTEGRATION.md#hub-forms-traininghub-expensehub-attendance)).
The hub page posts to `POST /api/v1/workflow-v2/hubs/{formCode}` through `submitToWorkflow` in
`@zamil/hub-kit/workflow`; the main server runs the hub's compiled entry and the V2 submission in
one transaction, and the approval appears in the shared `/worklist`.

| Hub form | State |
|---|---|
| TrainingHub `TRAINING_REQUEST` | Adapter in place. Create the mapping and workflow in V2 ([guide 22](../workflow-manager-v2/guides/22-TRAINING-REQUEST-WORKFLOW.md)), then Go live; until then the hub's own approval runs. |
| TrainingHub skill-profile approval | Stays in the hub (one HR step, `POSITIONS:APPROVE`); decided 2026-12-16. |
| Attendance leave decision | Stays in the hub's Manager View: the leave rows come from CI3/EBS, so V2 would be a second engine on the same rows; revisit when that source is retired (decided 2026-12-16). |
| ExpenseHub `EXPENSE_CLAIM` | The only approval of claims ([guide 23](../workflow-manager-v2/guides/23-EXPENSE-CLAIM-WORKFLOW.md)). The module registers its own handler and submits from `POST /api/v1/expense-hub/reports/:id/submit`, not through the hub route. |

**Deploying a hub with a V2 form:** run `npm run build` in the hub (it also runs
`npm run build:workflow`, which writes `apps/api/dist/workflow-v2.mjs` for the main server) before
starting the main server. In production the main server refuses to load hub TypeScript, so a
missing bundle shows as an error on the first submission or approval, naming the command to run.
