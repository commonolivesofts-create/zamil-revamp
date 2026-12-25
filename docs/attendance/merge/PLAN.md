# Attendance full merge into Zamil `client/` + `server/`

Status: plan written 2026-12-24. Phase 0 baseline: [PHASE-0-BASELINE.md](PHASE-0-BASELINE.md) (65 routes, 31 keys, 19 tables, 19 pages, 173/173 tests). All decisions accepted 2026-12-24 (D4 = B, the rest as recommended). Phase 0 started 2026-12-24. Recipe: the TrainingHub merge
([docs/traininghub/merge/PLAN.md](../../traininghub/merge/PLAN.md)), merged as #172.

Goal: Attendance stops being a separate app (own ports 7387/7388, own session cookie, SSO bridge,
`@zamil/hub-kit`, Vite proxy) and becomes an HR module of the main Zamil app: same shell,
sidebar, session, server, deployment and look (HR module building blocks, like Talent
Management and Training Hub).

## What we are merging (inventory 2026-12-24)

| Part | Today | Size |
|---|---|---|
| API | `attendance/apps/api` (TS, Express 5, oracledb 6, zod, multer, exceljs, csv-parse) | ~7.1k lines, 139 tests |
| Web | `attendance/apps/web` (TS, React 19, react-router 7, TanStack Query) | ~8.1k lines (≈1.9k CSS), 21 tests |
| Shared | `attendance/packages/shared` (zod schemas, DTOs, 31 permission keys) | ~1.7k lines, 13 tests |
| Data | ADW `XX_DIGI_*` (same TEST schema XXZP as the main server) + production EBS (`ZPI.*` biometric reads, `XXZP.XX_CONTRACTOR_*` reads **and writes**) | — |
| RBAC | Already central: 31 `ATTENDANCE.*` keys from Security Administration via hub-context | — |
| Approvals | Manager View leave decisions: direct `UPDATE` on `XX_DIGI_EMP_ABSENCE_TYPE`, no WF2 | — |
| Parity | CI3 parity reports `docs/attendance/parity/` (14), golden processing tests | — |

API areas: dashboard (60 s cache), employees, absences, timesheet, shifts/sub-shifts/shift-week,
timetables, occasions, attendance card (+ CSV/XLSX upload), processing engine (MERGE into
`ATT_SHEET`), payroll file (+ adjustments), alerts, daily attendance (EBS), leave requests,
manager view (+ decision), contractors / contractor employees / contractor summary (EBS).
Lists use one pattern: `POST <path>/list` + `POST <path>/export` (CSV).

## Decisions (accepted 2026-12-24)

| # | Decision | Recommended |
|---|---|---|
| D1 | TypeScript vs JavaScript | Convert to JS + JSDoc, zod → Joi (same as TrainingHub) |
| D2 | UI | Rebuild on the HR building blocks (InsightReport, RecruitmentShell, HR inputs, Talent widgets); keep the CI3-parity behaviour (columns, filters, page sizes, exports) |
| D3 | Data | Keep `XX_DIGI_*` tables as they are; only the pool moves to the main LOW pool |
| D4 ✅ B | **EBS connection** (needs Oracle Thick mode, which is process-wide and would change how the main server's ADW pools connect) | **D4-B:** main server stays Thin. EBS pages read through `EBS_SOURCE=adw` mirror tables (docs/EBS-CONNECTIVITY.md Option B). Until the mirror exists, the EBS pages (Daily Attendance, Manager View team, Contractors) stay served by the standalone app behind its flag. Alternative **D4-A:** a small EBS sidecar process (thick) called by the main server over localhost. **Not recommended:** thick mode in the main server. |
| D5 | Contractor writes to production EBS (`MAX+1` ids, race-prone) | Move contractor master data to ADW (`XX_DIGI_CONTRACTOR*`, identity ids) with a one-time copy; EBS becomes read-only. Needs business + DBA sign-off |
| D6 | Manager View leave decisions | Route through Workflow Manager V2 (hub adapter like Training requests); keep the direct update only for in-flight items |
| D7 | Rollback | Standalone attendance keeps running behind `ATTENDANCE_MODULE_ENABLED` / `VITE_FEATURE_ATTENDANCE_MODULE`; the sidebar's external links get `replacedBy` (as Training Hub) |
| D8 | Open CI3-parity questions (employee export 7 vs 74 fields, payroll double netting, dashboard counts) | Carry over as they are today; decide separately |

## Phase 0 findings that change the plan (2026-12-24)
- **Contractor tables (D5 vs D4-B):** in `EBS_SOURCE=adw` mode the code already writes contractors to
  ADW `XX_CONTRACTOR_INFO` / `XX_CON_EMPLOYEE_INFO`. Those two tables are therefore **ADW-owned**
  (one-time copy from EBS, identity ids, then excluded from the EBS→ADW sync); every other EBS
  object is a read-only mirror. No `XX_DIGI_CONTRACTOR*` rename.
- **Leave decisions (D6):** `XX_DIGI_EMP_ABSENCE_TYPE` seems fed by an external leave feed that could
  overwrite Manager View decisions. Confirm the feed owner before wiring WF2; store the WF2 outcome
  in a separate column/table if the feed rewrites rows.
- **Export keys:** shifts/timetables/occasions exports move from the VIEW key to new `:EXPORT` keys;
  grant them to the same roles before cutover so nobody loses an export.
- Contractor delete must refuse a contractor that still has employees.
- `PlannedPage` is dead code (every page is built): not ported.
- Test ADW has no leave rows: leave parity flows need sample data (approval needed before inserting).

## Phase 0 — Baseline (1–2 days)
- Freeze `attendance/` (bug fixes only)
- Baseline checklist `PHASE-0-BASELINE.md`: every route × permission × table × read/write, every page
  and its CI3 parity report, the 142 tests, timings of the heavy pages (dashboard, processing,
  payroll, timesheet) on TEST
- Confirm D1–D8; for D4/D5 get DBA input (mirror tables, sync job, contractor move)

## Phase 1 — Server module (~2 weeks)
Target `server/src/modules/attendance/` with the Training Hub layout
(`data/`, `domain/`, `routes/`, `validation/`, `attendance.module.js`, `attendance.actor.js`).

| Attendance source | Destination |
|---|---|
| `db/oracle.ts` (adw + ebs pools) | main `database/oracle.js` LOW/HIGH pools; EBS per D4 |
| `db/sql.ts` (binds, paging, filters) | `data/sql.js` (binds only, column allow-lists) |
| `db/ebsSource.ts` | `data/ebsSource.js` (`EBS_SOURCE=adw` default in the module) |
| `modules/report.ts` (`reportRoutes` list/export) | `routes/report.js` on Joi, CSV streaming kept, formula-injection-safe |
| `domain/processing/*` (CI3 engine) | `domain/processing/*.js`, golden tests ported first |
| auth (`auth/session.ts`, `auth/zamil.ts`, hub-kit) | deleted: main `authenticate` + `authorize('ATTENDANCE.X','Y')` |
| zod schemas (`packages/shared`) | Joi validation; permission keys move to `attendance.constants.js` |
| multer + exceljs + csv-parse upload | same libs added to `server/package.json`, size/row caps, memory storage |
| dashboard 60 s cache | module cache, cleared by processing runs |

Order (each slice tested before the next): config + flag → data layer → read-only reports
(employees, absences, timesheet, alerts, dashboard) → setup CRUD (shifts, timetables, occasions)
→ attendance card + upload → processing + payroll (golden tests must match) → leave requests +
manager view (WF2 per D6) → EBS pages per D4 → contractors per D5.

Fixes folded in: Manager View gets its own permission check on top of the team scope; exports of
shifts/timetables/occasions get `:EXPORT` keys; contractor ids no longer `MAX+1`.

## Phase 2 — Client module (~2–3 weeks)
Target `client/src/features/attendance/`, HR look from day one (no second restyle).
- ~22 pages: report pages on `InsightReport` + `localList`/server paging; forms on
  `RecruitmentShell` + HR inputs; dashboard on the Talent widgets; upload/process dialogs on the
  HR dialog pattern
- `lib/api.ts` + TanStack Query → `attendanceService.js` on the main `apiClient` + `useResource`
- Routes in `router.jsx`/`RouteComponents.jsx` (lazy), registry entries internal with
  `enabledBy`, external links `replacedBy`
- CI3 URL aliases → redirects; `PlannedPage` items stay hidden. Done for the built pages:
  `/hr/attendance/<ci3 path>` (`features/attendance/attendanceLegacyAliases.js`), each with its
  destination's routeId (same flag and permission); query strings dropped as in the standalone
  app. `/contractor/form` and `/contractor/employees/form` follow the contractors switch.
  `/contractor/summary_index` opens Contractor Summary (`/hr/attendance/contractors/summary`,
  routes 55-57), which is read only and follows the module's own switch. Pending: none
- Contractor Summary's Excel files are written by the server (exceljs is already a server
  dependency); the client has no exceljs

## Phase 3 — Data layer & ops (3–4 days)
- EBS per D4 (mirror tables + sync job on the server scheduler, or the sidecar)
- Contractors per D5 (DDL in `server/database-changes/`, one-time copy script)
  - Built, off by default: `ATTENDANCE_CONTRACTORS_ENABLED` (server) and
    `VITE_FEATURE_ATTENDANCE_CONTRACTORS` (client). Turn on only after the DDL and the copy
  - TEST, 2026-12-25: `01-migration.sql` run (primary keys, indexes; test rows with the duplicate
    CON_ID 14 became 15 and 16) and both switches turned on. TEST holds 16 contractors and 2202
    employees from an earlier copy. Production still needs the DDL, the one-time copy and the two
    tables taken out of the EBS -> ADW sync before its switches go on
  - Only the two administrator roles hold `CONTRACTORS` permissions on TEST: the ATTENDANCE_*
    roles (`20261216_attendance_roles`) do not exist there yet
- oracledb 6 → 26 checks (dates, numbers, LOBs), pool sizing for the heavier processing/payroll SQL
  (HIGH pool for exports and the dashboard), preflight script `db:attendance-preflight`

### Preflight (`npm run db:attendance-preflight`, from `server/`)
Read-only (single SELECTs only, enforced in the script) on the LOW pool: the 9 `XX_DIGI_*` tables
(`SELECT 1 … WHERE 1=0` with the `ATTENDANCE_DB_SCHEMA` prefix) and, for another owner, the
INSERT/UPDATE/DELETE grants on the written ones (WARN); the 10 tables of `data/ebsSource.js`
(`XX_EBS_*` mirror missing = WARN until the mirror exists; `XX_CONTRACTOR_INFO` /
`XX_CON_EMPLOYEE_INFO` missing = FAIL); every key of `attendance.constants.js` registered and
active in Security Administration (missing = FAIL, inactive = WARN). Exit code 1 on any FAIL.
First TEST run (2026-12-24, `zpadwtest_tp`, user XXZP): 9/9 tables readable, both contractor
tables readable, 8 mirror tables missing (WARN), **FAIL**: `SHIFTS:EXPORT`, `TIMETABLES:EXPORT`,
`OCCASIONS:EXPORT` not registered yet (`npm run db:rbac-register -- --target=TEST --module=ATTENDANCE`).

### Pool sizing
Attendance adds no pool of its own (D3): lists, setup and writes use LOW; the dashboard (one
lookup, then 10 queries at once) and every export use HIGH. The dashboard's 60 s cache shares one
in-flight load between users, so one load is the peak, but with HIGH at 2 connections it alone
queues 8 requests, and a dashboard plus two exports can exceed `ORACLE_HIGH_QUEUE_MAX=10` (NJS-076).
Recommended for TEST/production (environment only, see `server/.env.example`):

| Setting | Code default | Recommended | Why |
|---|---|---|---|
| `ORACLE_LOW_POOL_MIN` / `_MAX` | 1 / 8 | 12 / 12 | Training Hub and attendance lists now share LOW; opening a connection takes 1.5–5 s |
| `ORACLE_HIGH_POOL_MIN` | 0 | 1 | the first dashboard after a quiet period does not wait for a new connection |
| `ORACLE_HIGH_POOL_MAX` | 2 | 3 | the ADW high service runs about 3 statements at a time; more connections only queue in the database |
| `ORACLE_HIGH_QUEUE_MAX` | 10 | 20 | room for a dashboard load (8 queued) plus exports |

Code defaults stay as they are: they are development sizes, the module is off by default, and
TEST/production set their pool sizes in their own `.env` (the local TEST `.env` has LOW 10/10 and
HIGH max 5: above ADW's limit the extra HIGH connections only wait in the database). Watch the
pool statistics (`ORACLE_POOL_STATISTICS`) during UAT and adjust.

## Phase 4 — Verification (~1 week)
- Phase 0 checklist flow by flow; golden processing outputs identical to the standalone app
  (round-trip: new writes, CI3/standalone reads, and the reverse; export files byte-compared)
- Every permission key with test users; WF2 leave-decision cycle
- Browser check of every page (the headless harness from the Training Hub merge)
- UAT on TEST with both apps running, flags on

## Phase 5 — Cutover & cleanup (2–3 days)
- Flags on in production; old attendance URLs redirect to the new routes
- Archive `attendance/`; remove it from `dev-with-hubs.mjs` and the Vite proxy; drop Attendance
  from `packages/hub-kit` (ExpenseHub only left)
- Update the user manual and `docs/server/rbac-hubs.md`

## Risks
- **EBS:** Thick mode, VPN and production writes; D4/D5 decide most of the risk
- **Processing parity:** the CI3 engine and payroll must produce identical rows; the CI3 app still
  writes the same tables during the transition
- **Shared process and pools:** processing, payroll and dashboard SQL now run in the main server;
  heavy reads go to the HIGH pool
- **Version gaps:** oracledb 6→26, react-router 7→8, vite 7→8, zod→Joi, TanStack Query removed
- **File uploads** move into the main server (size limits, parsing untrusted files)

Estimate: 6–8 weeks, one developer, Phases 1 and 2 partly parallel. EBS mirror / contractor move
(Phase 3) depends on DBA availability and can block go-live but not the rest of the merge.
