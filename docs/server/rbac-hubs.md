# Hub access through central RBAC

For developers and operators of TrainingHub, ExpenseHub and the Attendance System. It covers
Phase 1 of the hub unification plan (Security Administration decides who may open each hub) and
Phase 2 for the Attendance System (every function needs its own permission). Phase 2 for
TrainingHub and ExpenseHub, and Workflow Manager V2 approvals (Phase 4), come later.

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
| `ZAMIL_HUB_ACCESS_ENFORCED` | `true` | `false` lets every Zamil user open the hub. Use it only during the rollout window; the API logs a warning at start-up while it is off |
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
- While `ZAMIL_HUB_ACCESS_ENFORCED=false`, function permissions are not checked either, and
  `/auth/me` reports every permission so the page matches the API.

**Starter roles** (`server/database-changes/20261216_attendance_roles/`, after rbac-register):

| Role | Grants |
|---|---|
| `ATTENDANCE_USER` | HUB:VIEW (Manager View for line managers) |
| `ATTENDANCE_HR` | Every VIEW and EXPORT (24 grants): all pages and exports, no changes |
| `ATTENDANCE_ADMIN` | All 31: setup changes, processing, uploads, payroll adjustments |

CI3 had no roles, so there are no assignments to migrate: assign users in Security Administration.

## Known gaps (closed in Phase 2 for those hubs)

- Local password and quick-login sessions in TrainingHub and ExpenseHub are not checked against
  central RBAC.
- Inside TrainingHub and ExpenseHub, functions are still guarded by the hub's own roles.
  TrainingHub `/lookups` still returns the active employee directory to every signed-in user.

## Serving production builds

When `apps/web/dist` exists, each hub API serves it:
- `assets/*` (content-hashed) with `Cache-Control: public, max-age=31536000, immutable`;
- `index.html` with `no-cache` and a CSP that allows only `'self'` plus the hashes of its inline
  scripts;
- other files with a one-hour cache;
- never `*.map` files.

Every response is compressed (`compression`). Build with `npm run build` in the hub, then point the
`VITE_EXTERNAL_*` links in `client/.env` at the hub API port instead of the Vite dev port.
