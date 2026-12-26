# Phase 0 — Attendance baseline (source of truth for the merge)

Captured 2026-12-24 from `attendance/` (see [PLAN.md](PLAN.md)), verified against the code, not
the README. The merged module must match every row here. Tick a row in Phase 4 only after
testing it in the merged app with the same user and the same data.

Decisions in force: D1 JS + JSDoc (zod → Joi), D2 HR UI, D3 keep `XX_DIGI_*`, D4-B EBS through
ADW mirror tables (`EBS_SOURCE=adw`), D5 contractors move to ADW, D6 manager leave decisions
through Workflow Manager V2, D7 feature flags, D8 open CI3 questions carried over.

## 0. Feature freeze
From 2026-12-24 no new features go into `attendance/`. Bug fixes only, and each fix gets a line
in §9 so it is carried into the merged module. The CI3 app keeps writing the same `XX_DIGI_*`
tables during the transition.

## 1. Size and shape
| Area | Today | Notes |
|---|---|---|
| API | `apps/api/src`, 16 route modules, 65 endpoints under `/api/v1` | Express 5, oracledb 6 (thick for EBS), multer, exceljs, csv-parse |
| Web | `apps/web/src`, 19 menu pages + 2 sub-routes + 18 CI3 aliases | React 19, react-router 7, TanStack Query |
| Shared | `packages/shared/src` | zod schemas, DTOs, 31 permission keys, `API_BASE = /api/v1` |
| Pools | `adw` (XXZP on ADW, same schema as the main server) and `ebs` (production EBS, VPN) | `db/oracle.ts`; EBS objects only through `db/ebsSource.ts` |
| Tests | 173 (api 139, web 21, shared 13), all green — §6 | PLAN.md said 142; the real count is 173 |

## 2. API routes → merged destination
All mounted at `/api/v1` (`app.ts`), behind `requireAppHeader` and the session middleware.
Target prefix: `/api/v1/attendance`. Guards: `requirePermission(...)` = every key needed;
`requireAnyPermission(...)` = one is enough; `requireAuth` = signed in (HUB:VIEW checked at sign-in
and on every request by the session middleware). All keys are `ATTENDANCE.<KEY>`.

`reportRoutes()` (`modules/report.ts`) creates `POST <path>/list` (VIEW) and, when a CSV is
configured, `POST <path>/export` (VIEW **and** EXPORT key). Rows marked † come from it.

Slices (PLAN.md Phase 1 order): **cfg** config+flag · **rep** read-only reports · **set** setup CRUD ·
**card** attendance card + upload · **proc** processing + payroll · **leave** leave + manager ·
**ebs** EBS pages · **con** contractors.

| # | Method | Path | Permission key(s) | Tables | DB | R/W | Slice | Notes |
|---|---|---|---|---|---|---|---|---|
| 1 | GET | /health | none | ping on 9 `XX_DIGI_*` (`db/ping.ts`) | ADW+EBS | R | — | **Not ported**: main server health |
| 2 | GET | /auth/me (`?sso=1` signs in) | none (HUB:VIEW at sign-in) | XX_DIGI_EMP_MASTER (identity) | ADW | R | — | **Not ported**: main auth / session |
| 3 | POST | /auth/sso | none (HUB:VIEW) | XX_DIGI_EMP_MASTER | ADW | R | — | **Not ported** (SSO bridge, hub-kit) |
| 4 | POST | /auth/logout | none | — | — | — | — | **Not ported**: main logout |
| 5 | POST | /employees/list † | EMPLOYEE_DETAILS:VIEW | XX_DIGI_EMP_MASTER | ADW | R | rep | 7 fields only (CI3 sent 74, D8) |
| 6 | POST | /employees/export † | EMPLOYEE_DETAILS:VIEW + :EXPORT | XX_DIGI_EMP_MASTER | ADW | R | rep | 7 columns (D8) |
| 7 | POST | /absences/list † | ABSENCES:VIEW | XX_DIGI_EMP_ABSENCE_TYPE | ADW | R | rep | |
| 8 | POST | /absences/export † | ABSENCES:VIEW + :EXPORT | XX_DIGI_EMP_ABSENCE_TYPE | ADW | R | rep | 9 raw columns |
| 9 | POST | /shifts/list † | SHIFTS:VIEW | XX_DIGI_SHIFT_PR | ADW | R | set | |
| 10 | POST | /shifts/export † | SHIFTS:VIEW (export key = VIEW) | XX_DIGI_SHIFT_PR | ADW | R | set | **Gap**: no SHIFTS:EXPORT key; Phase 1 adds one |
| 11 | POST | /shift-details/list † | SHIFTS:VIEW | XX_DIGI_SHIFT_PR, _DTL | ADW | R | set | no export |
| 12 | GET | /shifts/choices | any of SHIFTS:VIEW, TIMETABLES:VIEW, OCCASIONS:VIEW, TIMESHEET:VIEW | XX_DIGI_SHIFT_PR | ADW | R | set | shared lookup (5 pages) |
| 13 | GET | /shifts/:uuid | SHIFTS:VIEW | XX_DIGI_SHIFT_PR | ADW | R | set | |
| 14 | POST | /shifts | SHIFTS:MANAGE | XX_DIGI_SHIFT_PR | ADW | W | set | unique name check |
| 15 | PUT | /shifts/:uuid | SHIFTS:MANAGE | XX_DIGI_SHIFT_PR | ADW | W | set | "No changes detected." path |
| 16 | DELETE | /shifts/:uuid | SHIFTS:MANAGE | XX_DIGI_SHIFT_PR, _DTL (tx) | ADW | W | set | deletes week rows first |
| 17 | GET | /shift-details/:uuid | SHIFTS:VIEW | XX_DIGI_SHIFT_PR_DTL | ADW | R | set | weekly sub-shift editor |
| 18 | PUT | /shift-details/:uuid | SHIFTS:MANAGE | XX_DIGI_SHIFT_PR_DTL | ADW | W | set | insert or update per day |
| 19 | POST | /timetables/list † | TIMETABLES:VIEW | XX_DIGI_TIMETABLE_PR, SHIFT_PR | ADW | R | set | |
| 20 | POST | /timetables/export † | TIMETABLES:VIEW (export key = VIEW) | same | ADW | R | set | **Gap**: no TIMETABLES:EXPORT |
| 21 | GET | /timetables/employee/:empNo | TIMETABLES:VIEW | XX_DIGI_EMP_MASTER | ADW | R | set | ≥ 3 digits |
| 22 | POST | /timetables | TIMETABLES:MANAGE | XX_DIGI_TIMETABLE_PR | ADW | W | set | versioned (old row → INACTIVE) |
| 23 | PUT | /timetables/:uuid | TIMETABLES:MANAGE | XX_DIGI_TIMETABLE_PR | ADW | W | set | new version |
| 24 | DELETE | /timetables/:uuid | TIMETABLES:MANAGE | XX_DIGI_TIMETABLE_PR | ADW | W | set | |
| 25 | GET | /processing/departments | PROCESSING:RUN | XX_DIGI_EMP_MASTER | ADW | R | proc | |
| 26 | GET | /processing/employees?department= | PROCESSING:RUN | XX_DIGI_EMP_MASTER | ADW | R | proc | ALL → empty list |
| 27 | POST | /processing/run | PROCESSING:RUN | reads EMP_MASTER, ATT_CARD, TIMETABLE_PR, SHIFT_PR, SHIFT_PR_DTL, OCCASIONS, EMP_ABSENCE_TYPE; **MERGE** ATT_SHEET | ADW | W | proc | day by day; clears dashboard cache |
| 28 | POST | /timesheet/list † | TIMESHEET:VIEW | XX_DIGI_ATT_ATT_SHEET | ADW | R | rep | heavy (§8) |
| 29 | POST | /timesheet/export † | TIMESHEET:VIEW + :EXPORT | same | ADW | R | rep | 13 columns, no row limit |
| 30 | POST | /payroll-file/list † | PAYROLL_FILE:VIEW | ATT_SHEET, ATT_PYRL_FILE_ADJ | ADW | R | proc | double netting kept (D8) |
| 31 | POST | /payroll-file/export † | PAYROLL_FILE:VIEW + :EXPORT | same | ADW | R | proc | byte-compare in Phase 4 |
| 32 | POST | /payroll-file/adjustment | PAYROLL_FILE:ADJUST | **MERGE** XX_DIGI_ATT_PYRL_FILE_ADJ | ADW | W | proc | |
| 33 | POST | /alerts/list | ALERTS:VIEW | ATT_SHEET, ATT_CARD, OCCASIONS, EMP_MASTER, TIMETABLE_PR | ADW | R | rep | summary + page |
| 34 | POST | /alerts/export | ALERTS:VIEW + :EXPORT | same | ADW | R | rep | BOM, header-only when empty |
| 35 | GET | /dashboard | DASHBOARD:VIEW | ATT_SHEET, EMP_MASTER, TIMETABLE_PR | ADW | R | rep | 60 s cache; heavy (§8) |
| 36 | POST | /daily-attendance/list | DAILY_ATTENDANCE:VIEW | ICLOCK_TRANSACTION, PERSONNEL_EMPLOYEE, XX_TIMETABLE, ATT_PAYLOADBASE | EBS (ebsSource) | R | ebs | late/absent/leave always 0 (CI3) |
| 37 | POST | /daily-attendance/export | DAILY_ATTENDANCE:VIEW + :EXPORT | same | EBS | R | ebs | BOM, `daily_attendance_<from>_to_<to>.csv` |
| 38 | GET | /leave-requests/defaults | LEAVE_REQUESTS:VIEW | XX_DIGI_ATT_ATT_SHEET (max date) | ADW | R | leave | |
| 39 | POST | /leave-requests/list | LEAVE_REQUESTS:VIEW | XX_DIGI_EMP_ABSENCE_TYPE | ADW | R | leave | no export |
| 40 | GET | /manager | **requireAuth only** (HUB:VIEW) | EMP_MASTER, EMP_ABSENCE_TYPE (ADW) + ICLOCK_TRANSACTION, PERSONNEL_EMPLOYEE, ATT_PAYLOADBASE (EBS) | ADW+EBS | R | leave/ebs | **Gap**: no function key; scope = own team (SUPERVISOR_ID). EBS part degrades to `ebsAvailable:false` |
| 41 | POST | /manager/decision | **requireAuth only** | **UPDATE** XX_DIGI_EMP_ABSENCE_TYPE (only `AWAITING`) | ADW | W | leave | **Gap**: no key; team check in route; direct update → WF2 (D6) |
| 42 | POST | /contractors/list † | CONTRACTORS:VIEW | XX_CONTRACTOR_INFO | EBS | R | con | |
| 43 | POST | /contractors/export † | CONTRACTORS:VIEW + :EXPORT | same | EBS | R | con | 14 CI3 keys |
| 44 | GET | /contractors/choices | CONTRACTORS:VIEW | same | EBS | R | con | |
| 45 | GET | /contractors/lookup?conNumber= | CONTRACTORS:VIEW | same | EBS | R | con | used by employee form |
| 46 | POST | /contractors | CONTRACTORS:MANAGE | **INSERT** XXZP.XX_CONTRACTOR_INFO | EBS | W | con | **`MAX(CON_ID)+1`** id (race), writes production EBS |
| 47 | PUT | /contractors/:id | CONTRACTORS:MANAGE | **UPDATE** same | EBS | W | con | |
| 48 | DELETE | /contractors/:id | CONTRACTORS:MANAGE | **DELETE** same | EBS | W | con | no check for linked employees |
| 49 | POST | /contractor-employees/list † | CONTRACTORS:VIEW | XX_CON_EMPLOYEE_INFO | EBS | R | con | |
| 50 | POST | /contractor-employees/export † | CONTRACTORS:VIEW + :EXPORT | same | EBS | R | con | 30 CI3 keys |
| 51 | GET | /contractor-employees/options | CONTRACTORS:VIEW | PER_JOBS_TL, PER_PEOPLE_X, PER_ASSIGNMENTS_X, HR_ORGANIZATION_UNITS, XX_CONTRACTOR_INFO | EBS | R | con | |
| 52 | POST | /contractor-employees | CONTRACTORS:MANAGE | **INSERT** XXZP.XX_CON_EMPLOYEE_INFO | EBS | W | con | **`MAX(EMP_ID)+1`** and **`MAX(EMPLOYEE_NUMBER)+1`** per contractor |
| 53 | PUT | /contractor-employees/:id | CONTRACTORS:MANAGE | **UPDATE** same | EBS | W | con | |
| 54 | DELETE | /contractor-employees/:id | CONTRACTORS:MANAGE | **DELETE** same | EBS | W | con | |
| 55 | GET | /contractor-summary/options | CONTRACTOR_SUMMARY:VIEW | HR_ORGANIZATION_UNITS, XX_CONTRACTOR_INFO | EBS | R | con | |
| 56 | POST | /contractor-summary/run | CONTRACTOR_SUMMARY:VIEW | ICLOCK_TRANSACTION, XX_CON_EMPLOYEE_INFO, XX_CONTRACTOR_INFO, PER_JOBS_TL, HR_ORGANIZATION_UNITS | EBS | R | con | summary + stats + detail |
| 57 | POST | /contractor-summary/export | CONTRACTOR_SUMMARY:VIEW + :EXPORT | same | EBS | R | con | 11 CI3 columns; web also builds XLSX (exceljs) |
| 58 | POST | /occasions/list † | OCCASIONS:VIEW | XX_DIGI_ATT_OCCASIONS, SHIFT_PR | ADW | R | set | |
| 59 | POST | /occasions/export † | OCCASIONS:VIEW (export key = VIEW) | same | ADW | R | set | **Gap**: no OCCASIONS:EXPORT |
| 60 | POST | /occasions | OCCASIONS:MANAGE | **INSERT** XX_DIGI_ATT_OCCASIONS | ADW | W | set | author = user name |
| 61 | PUT | /occasions/:id | OCCASIONS:MANAGE | **UPDATE** same | ADW | W | set | |
| 62 | DELETE | /occasions/:id | OCCASIONS:MANAGE | **DELETE** same | ADW | W | set | |
| 63 | POST | /attendance-card/list † | ATTENDANCE_CARD:VIEW | XX_DIGI_ATT_ATT_CARD | ADW | R | card | |
| 64 | POST | /attendance-card/export † | ATTENDANCE_CARD:VIEW + :EXPORT | same | ADW | R | card | 5 columns |
| 65 | POST | /attendance-card/upload (multipart `file`, `mode=preview\|import`) | ATTENDANCE_CARD:UPLOAD | EMP_MASTER (names); **MERGE** XX_DIGI_ATT_ATT_CARD | ADW | W | card | memory storage, `UPLOAD_MAX_BYTES`, 1 file; preview capped `UPLOAD_PREVIEW_LIMIT` |

Totals: 65 endpoints = 4 not ported (health, auth ×3) + 61 to port (41 read, 20 write).
EBS-backed: 22 (#36–37, #40, #42–57). Writes to production EBS today: 6 (#46–48, #52–54).

## 3. Permission keys (31, must stay identical)
`ATTENDANCE.` + the keys below, defined in `attendance/packages/shared/src/permissions.ts`,
mirrored in `client/src/config/registry/modules/attendance.module.js` (checked by
`shared.test.ts`). After the merge they move to `attendance.constants.js`.

| Key | API routes (§2 #) | Web (nav / button) |
|---|---|---|
| HUB:VIEW | sign-in + session middleware (all); alone opens #40–41 | Manager View, Function & Feature (no key) |
| DASHBOARD:VIEW | 35 | nav Dashboard |
| LEAVE_REQUESTS:VIEW | 38–39 | nav Leave & Requests |
| SHIFTS:VIEW | 9–13, 17 (and 10 as export) | nav Shifts, Sub Shifts, `/shift-details/*` |
| SHIFTS:MANAGE | 14–16, 18 | Shifts / ShiftWeek buttons |
| TIMETABLES:VIEW | 12, 19–21 | nav TimeTable |
| TIMETABLES:MANAGE | 22–24 | Timetable buttons |
| OCCASIONS:VIEW | 12, 58–59 | nav Occasion |
| OCCASIONS:MANAGE | 60–62 | Occasion buttons |
| DAILY_ATTENDANCE:VIEW / :EXPORT | 36 / 37 | nav / export button |
| ALERTS:VIEW / :EXPORT | 33 / 34 | nav / export button |
| EMPLOYEE_DETAILS:VIEW / :EXPORT | 5 / 6 | nav / export button |
| ABSENCES:VIEW / :EXPORT | 7 / 8 | nav / export button |
| ATTENDANCE_CARD:VIEW / :EXPORT | 63 / 64 | nav / export button |
| ATTENDANCE_CARD:UPLOAD | 65 | nav Interface (any of UPLOAD, PROCESSING:RUN), upload button |
| TIMESHEET:VIEW / :EXPORT | 12, 28 / 29 | nav / export button |
| PAYROLL_FILE:VIEW / :EXPORT / :ADJUST | 30 / 31 / 32 | nav / export / adjustment dialog |
| PROCESSING:RUN | 25–27 | nav Interface, process button on Attendance Card and Interface |
| CONTRACTORS:VIEW / :MANAGE / :EXPORT | 42, 44–45, 49, 51 / 46–48, 52–54 / 43, 50 | nav Contractors + Contractor Employees / buttons / export |
| CONTRACTOR_SUMMARY:VIEW / :EXPORT | 55–56 / 57 | nav / CSV+XLSX export |

Findings:
- Every one of the 31 keys is used; no unused key.
- Routes without a function key: `GET /manager`, `POST /manager/decision` (HUB:VIEW + team scope
  only; tested as intended in `permissions.test.ts`). Phase 1 adds a key (e.g. `MANAGER:VIEW` /
  WF2 participant) per PLAN.md.
- Exports guarded by VIEW only: shifts, timetables, occasions (#10, #20, #59) — Phase 1 adds
  `SHIFTS:EXPORT`, `TIMETABLES:EXPORT`, `OCCASIONS:EXPORT` (new keys must be registered in
  Security Administration before cutover, or those exports disappear for current users).
- No key for list-only views without export: Sub Shifts list, Leave Requests (no export by design).
- Implicit rights to keep: manager over own team (`XX_DIGI_EMP_MASTER.SUPERVISOR_ID` of the
  signed-in user's `USER_ID`).

## 4. Tables (19 objects)
### ADW `XX_DIGI_*` (9, schema XXZP, all kept — D3)
| Table | Read by | Written by |
|---|---|---|
| XX_DIGI_EMP_MASTER | identity/session, employees, alerts, card upload (names), dashboard, manager, processing, timetables | — (external feed) |
| XX_DIGI_EMP_ABSENCE_TYPE | absences, leave requests, manager, processing | manager decision (UPDATE) |
| XX_DIGI_ATT_ATT_CARD | attendance card, alerts, processing | card upload (MERGE) |
| XX_DIGI_ATT_ATT_SHEET | timesheet, payroll, alerts, dashboard, leave defaults | processing run (MERGE) |
| XX_DIGI_ATT_PYRL_FILE_ADJ | payroll list | payroll adjustment (MERGE) |
| XX_DIGI_ATT_OCCASIONS | occasions, alerts, processing | occasions CRUD |
| XX_DIGI_SHIFT_PR | shifts, timetables, occasions, processing | shifts CRUD |
| XX_DIGI_SHIFT_PR_DTL | sub shifts, processing (`day.ts`) | shift week save, shift delete |
| XX_DIGI_TIMETABLE_PR | timetables, alerts, dashboard, processing, shifts | timetables CRUD (versioning) |

### EBS objects (10) and the `EBS_SOURCE=adw` mirror they map to (`db/ebsSource.ts`)
| EBS (`EBS_SOURCE=ebs`, today's default) | Mirror (`EBS_SOURCE=adw`) | Used by | R/W | Exists in ADW? |
|---|---|---|---|---|
| ZPI.ICLOCK_TRANSACTION | XX_EBS_ICLOCK_TRANSACTION | daily attendance, manager, contractor summary | R | **No** |
| ZPI.PERSONNEL_EMPLOYEE | XX_EBS_PERSONNEL_EMPLOYEE | daily attendance, manager | R | **No** |
| ZPI.ATT_PAYLOADBASE | XX_EBS_ATT_PAYLOADBASE | daily attendance, manager | R | **No** |
| ZPI.XX_TIMETABLE | XX_EBS_XX_TIMETABLE | daily attendance (incl. scheduled count) | R | **No** |
| HR_ORGANIZATION_UNITS | XX_EBS_HR_ORGANIZATION_UNITS | contractor options, summary | R | **No** |
| PER_JOBS_TL | XX_EBS_PER_JOBS_TL | contractor options, summary | R | **No** |
| PER_PEOPLE_X | XX_EBS_PER_PEOPLE_X | contractor employee options (direct boss) | R | **No** |
| PER_ASSIGNMENTS_X | XX_EBS_PER_ASSIGNMENTS_X | contractor employee options | R | **No** |
| XXZP.XX_CONTRACTOR_INFO | XX_CONTRACTOR_INFO (no `XX_EBS_` prefix) | contractors, summary, employee checks | **R/W** | **No** |
| XXZP.XX_CON_EMPLOYEE_INFO | XX_CON_EMPLOYEE_INFO | contractor employees, summary | **R/W** | **No** |

The code comment says it plainly: "Proposed ADW mirror tables (Option B). Not created yet". None
of the 10 exists. Note the contractor pair: in `adw` mode the app already **writes** to
`XX_CONTRACTOR_INFO` / `XX_CON_EMPLOYEE_INFO` in ADW, which would make them master tables, not
mirrors. D5 names them `XX_DIGI_CONTRACTOR*` with identity ids; Phase 3 must settle one name and
stop the mirror sync from overwriting ADW writes.

## 5. Pages → merged routes
Target base `/attendance` inside the Zamil shell (HR module). Line numbers are
`apps/web/src/app/navigation.ts` (nav) and `router.tsx` (lazy page map, lines 19–37).

| Old route | Nav line | Page (feature file) | Permission (any of) | API calls (§2 #) | CI3 parity report | New route |
|---|---|---|---|---|---|---|
| `/` | 30–37 | DashboardPage | DASHBOARD:VIEW | 35 | dashboard.md | `/attendance` |
| `/manager` | 38 | ManagerPage | (HUB:VIEW) | 40, 41 | ebs-people.md | `/attendance/manager` |
| `/leave-requests` | 39–46 | LeaveRequestsPage | LEAVE_REQUESTS:VIEW | 38, 39 | ebs-people.md | `/attendance/leave-requests` |
| `/shifts` | 47–54 | ShiftsPage | SHIFTS:VIEW | 9, 10, 12, 14–16 | shifts-and-sub-shifts.md | `/attendance/shifts` |
| `/shift-details` | 55–62 | SubShiftsPage | SHIFTS:VIEW | 11 | shifts-and-sub-shifts.md | `/attendance/shift-details` |
| `/shift-details/manage`, `/shift-details/:uuid` | router 82–97 | ShiftWeekPage | SHIFTS:VIEW (guard of Sub Shifts) | 12, 17, 18 | shifts-and-sub-shifts.md | same under `/attendance` |
| `/timetable` | 63–70 | TimetablePage | TIMETABLES:VIEW | 12, 19–24 | timetable.md | `/attendance/timetable` |
| `/occasion` | 71–78 | OccasionsPage | OCCASIONS:VIEW | 12, 58–62 | occasions.md | `/attendance/occasions` |
| `/daily-attendance` | 86–93 | DailyAttendancePage | DAILY_ATTENDANCE:VIEW | 36, 37 | ebs-people.md | `/attendance/daily` |
| `/alerts-exceptions` | 94–101 | AlertsPage | ALERTS:VIEW | 33, 34 | alerts-exceptions.md | `/attendance/alerts` |
| `/report/employee-details` | 102–109 | EmployeeDetailsPage | EMPLOYEE_DETAILS:VIEW | 5, 6 | employee-details.md | `/attendance/reports/employees` |
| `/report/absence` | 110–117 | AbsencePage | ABSENCES:VIEW | 7, 8 | absence.md | `/attendance/reports/absence` |
| `/report/attendance-card` | 118–125 | AttendanceCardPage (+ ProcessDialog) | ATTENDANCE_CARD:VIEW | 63, 64, 25–27 | attendance-card.md, attendance-processing.md | `/attendance/reports/card` |
| `/report/timesheet` | 126–133 | TimesheetPage | TIMESHEET:VIEW | 12, 28, 29 | timesheet.md | `/attendance/reports/timesheet` |
| `/report/payroll-file` | 134–141 | PayrollFilePage | PAYROLL_FILE:VIEW | 30–32 | payroll-file.md | `/attendance/reports/payroll` |
| `/contractor` | 149–156 | ContractorsPage | CONTRACTORS:VIEW | 42–48 | contractors.md | `/attendance/contractors` |
| `/contractor/employees` | 157–164 | ContractorEmployeesPage | CONTRACTORS:VIEW | 45, 49–54 | contractors.md | `/attendance/contractors/employees` |
| `/report/contractor-summary` | 165–172 | ContractorSummaryPage | CONTRACTOR_SUMMARY:VIEW | 55–57 | contractors.md | `/attendance/contractors/summary` |
| `/interface` | 180–187 | InterfacePage (+ UploadDialog, ProcessDialog) | ATTENDANCE_CARD:UPLOAD, PROCESSING:RUN | 65, 25–27 | attendance-card.md, attendance-processing.md | `/attendance/interface` |
| `/function-feature` | 195–201 | FunctionFeaturePage (static catalogue, 35 features) | (HUB:VIEW) | none | function-feature.md | `/attendance/function-feature` (or drop: planning page) |
| `*` | router 103 | NotFound | — | — | — | main 404 |

- **PlannedPage:** every nav item is in `BUILT_PAGES` and in the lazy map, so no page shows the
  planned notice today; `PlannedPage` is dead code and is not ported.
- **CI3 aliases** (`router.tsx` 41–60, 18 redirects): `/dashboard`, `/employee_details`,
  `/absence`, `/attendance_card`, `/processattendance`, `/timesheet`, `/payroll_file`,
  `/alerts_exceptions`, `/daily_attendance`, `/leave_request`, `/shift_details`,
  `/shift-details/create`, `/shifts/create`, `/timetable/create`, `/contractor/form`,
  `/contractor/employees/form`, `/contractor/summary_index`, `/function_feature`. Port as
  redirects to the new routes; also redirect the standalone app's own paths at cutover.
- Session / login: `app/session.ts` calls `/auth/me?sso=1` and `/auth/logout`;
  `lib/zamil-login.ts` — dropped (main shell).
- Parity reports: 14 in `docs/attendance/parity/` (+ `_TEMPLATE.md`). `ebs-people.md` covers three
  pages; `contractors.md` three; `attendance-card.md` covers card, upload and interface.

## 6. Tests (run 2026-12-24, `npx vitest run` in `attendance/`, read-only)
| Package | Files | Tests | Result |
|---|---|---|---|
| api | 13 | 139 | all pass |
| web | 5 | 21 | all pass |
| shared | 2 | 13 | all pass |
| **Total** | **18** | **173** | **173 pass, 0 fail** (19.8 s) |

Golden / parity tests Phase 1 must port first and reproduce exactly:
- `domain/processing/metrics.test.ts` + `golden/ci3-metrics.json` — **6 000 CI3 cases** generated
  by the CI3 `ProcessAttendanceModel` (PHP 8.5): `timeToMinutes`, `parseOvertimeCapHours`,
  `calculateMetrics` for all cases, PHP `number_format` hour formatting.
- `domain/processing/day.test.ts` (11): present day late/early/overtime; no card = absence; two
  off days → Fri+Sat weekend; one off day → Friday; leave beats occasion and weekend; occasion only
  for its shifts; blank punches + exclude-timesheet; name fallback; no timetable; `shiftForDay`
  tie-break (latest start, then highest id); `daysBetween` across month ends.
- `modules/processing/processing.test.ts` (8): run summary, ALL departments, CI3 validation
  messages, failed save loses only that day, failed lookup writes nothing, auth, departments /
  employees, leave date expression never raises.
- `modules/outputs.test.ts` (10): timesheet SQL + 13-column export, payroll adjustment join and
  MERGE, payroll export as Oracle text (".5"), alerts date defaults, overtime minutes threshold,
  BOM export, dashboard period and department counts.
- `modules/attendanceCard/fileParser.test.ts` (37): CSV/XLSX parsing and validation rules.
- `permissions.test.ts` (7): every org-wide route refused with HUB:VIEW only; manager allowed.
- Also: `ebs.test.ts` (17), `setup.test.ts` (15), `api.test.ts` (21), `dashboard/cache.test.ts` (4),
  `db/sql.test.ts` (5), shared (13), web (21).

## 7. Parity checklist (run in today's Attendance now, in the merged app in Phase 4)
Users: no-access (no HUB:VIEW), HUB:VIEW only (line manager with a team), HR viewer (all VIEW),
HR exporter (VIEW+EXPORT), HR admin (all MANAGE/UPLOAD/RUN/ADJUST), contractor admin.
Same TEST data and the same date range on both sides.

| # | Flow | Expected | Where to check | Today | Merged |
|---|---|---|---|---|---|
| 1 | No HUB:VIEW | menu hidden; every API 403 | sidebar, any `/list` | ☐ | ☐ |
| 2 | HUB:VIEW only | only Manager View + Function & Feature; every org-wide route 403 | nav, `permissions.test.ts` list | ☐ | ☐ |
| 3 | Dashboard | same figures (period from 21st, coverage %, status pill, dept counts); second load from cache; cache cleared after a run | `/dashboard`, ATT_SHEET | ☐ | ☐ |
| 4 | Employee Details list + filters + paging | same rows/order/total; 7 fields | `/employees/list`, EMP_MASTER | ☐ | ☐ |
| 5 | Employee export | header `USER_ID,EMPLOYEE_NUMBER,FULL_NAME,EMAIL_ADDRESS,JOB_TITLE,DEPARTMENT,JOINING_DATE`, same rows | `/employees/export` (D8: 7 vs 74) | ☐ | ☐ |
| 6 | Absence list + export | 9 raw columns `EMP_NO…APPROVAL_STATUS`; unparsable dates do not fail | `/absences/*` | ☐ | ☐ |
| 7 | Shifts CRUD + duplicate name | create/edit/"No changes detected."/delete (week rows removed) | `/shifts*`, SHIFT_PR, _DTL | ☐ | ☐ |
| 8 | Shifts export | 19 CI3 keys in order; needs SHIFTS:EXPORT after Phase 1 | `/shifts/export` | ☐ | ☐ |
| 9 | Sub shift week save (new + existing) | "saved" vs "updated" message; 7 day rows | `/shift-details/:uuid`, SHIFT_PR_DTL | ☐ | ☐ |
| 10 | Timetable new / new version / delete; employee lookup | old row INACTIVE, new row ACTIVE; < 3 digits refused | `/timetables*`, TIMETABLE_PR | ☐ | ☐ |
| 11 | Timetable export | 17 keys incl. `overtime_alowed` | `/timetables/export` | ☐ | ☐ |
| 12 | Occasions CRUD + export | 22 keys; CREATED_BY = user name | `/occasions*`, ATT_OCCASIONS | ☐ | ☐ |
| 13 | Card upload **preview** (CSV and XLSX, good + bad rows) | same valid/invalid counts and error texts; preview capped | `/attendance-card/upload mode=preview` | ☐ | ☐ |
| 14 | Card upload **import** | same inserted/updated/skipped counts; same ATT_CARD rows; oversize file refused | `mode=import`, ATT_ATT_CARD | ☐ | ☐ |
| 15 | Attendance Card list + export | 5 columns, `d M Y`, `-` for missing | `/attendance-card/*` | ☐ | ☐ |
| 16 | **Processing run golden equality** | same summary; ATT_SHEET rows for the range identical column by column (diff query) for one dept and for ALL | `/processing/run`, ATT_ATT_SHEET | ☐ | ☐ |
| 17 | Processing round-trip | rows written by merged app read the same in CI3/standalone and the reverse | ATT_SHEET, timesheet in both apps | ☐ | ☐ |
| 18 | Timesheet list + export | Total Delay / Overtime Hrs as Oracle text; 13 columns | `/timesheet/*` | ☐ | ☐ |
| 19 | Payroll File list + adjustment | adjustment MERGE; joined only when both dates set; double netting kept (D8) | `/payroll-file/*`, PYRL_FILE_ADJ | ☐ | ☐ |
| 20 | **Payroll export byte-compare** | `payroll_file_data_*.csv` identical bytes (except timestamped name) | `/payroll-file/export` | ☐ | ☐ |
| 21 | Alerts list + export | date defaults/swap; summary cards; BOM; header-only when empty | `/alerts/*` | ☐ | ☐ |
| 22 | Leave Requests | defaults to latest processed period; counts approved/pending/denied | `/leave-requests/*` | ☐ | ☐ |
| 23 | Manager View | own team only; today status; period late/overtime; EBS down → ADW part still shown | `/manager` | ☐ | ☐ |
| 24 | **Manager decision → WF2** (D6) | approve/deny creates/acts a WF2 item; final status written to EMP_ABSENCE_TYPE only from `AWAITING`; other team → 404 | WF2 worklist, EMP_ABSENCE_TYPE | ☐ | ☐ |
| 25 | **Daily Attendance via mirror** | `EBS_SOURCE=adw` totals/rows equal `EBS_SOURCE=ebs` for the same day (after sync) ; export BOM + file name | `/daily-attendance/*`, XX_EBS_* | ☐ | ☐ |
| 26 | **Contractor CRUD after the ADW move** (D5) | create gets an identity id (no MAX+1); edit/delete; duplicate number refused; EBS not written | `/contractors*`, ADW contractor table | ☐ | ☐ |
| 27 | Contractor employee CRUD | employee number per contractor as today; contractor must exist; options lists via mirror | `/contractor-employees*` | ☐ | ☐ |
| 28 | Contractor/employee exports | 14 / 30 CI3 keys in order | `/contractors/export`, `/contractor-employees/export` | ☐ | ☐ |
| 29 | Contractor Summary run + CSV/XLSX | default current month; reversed range refused; 11 columns; totals equal | `/contractor-summary/*` | ☐ | ☐ |
| 30 | CI3 + standalone URL redirects | 18 CI3 aliases and old standalone paths land on the new routes | browser | ☐ | ☐ |
| 31 | CSV safety | cells starting `= + - @` neutralised in every export | any export | ☐ | ☐ |

## 8. Open items and prerequisites
| # | Item | Owner | Status |
|---|---|---|---|
| 1 | **D4-B mirror DDL**: 8 `XX_EBS_*` tables (§4) with the columns the queries use, indexes on `PUNCH_TIME`, `EMP_CODE`, `ATT_DATE` | DBA | pending |
| 2 | **Sync job** EBS → ADW (frequency; daily attendance and manager "today" need near-real-time — agree an acceptable lag and show "data as of") | DBA / infra | pending |
| 3 | **D5 contractor tables** in ADW (`XX_DIGI_CONTRACTOR*`, identity ids), one-time copy of `XXZP.XX_CONTRACTOR_INFO` / `XX_CON_EMPLOYEE_INFO`, EBS read-only afterwards; decide whether anything else in EBS reads those tables | business + DBA | pending sign-off |
| 4 | Resolve the `ebsSource.ts` naming clash (`XX_CONTRACTOR_INFO` mirror vs D5 master) | dev | Phase 3 |
| 5 | **Timings on TEST over VPN** (cold and warm, p50/p95) for dashboard, processing run (1 dept / ALL, 1 month), payroll list+export, timesheet list+export, daily attendance | dev | **pending** — not measured in Phase 0; no connection made to production EBS and no database writes |
| 6 | New keys `SHIFTS/TIMETABLES/OCCASIONS:EXPORT` and a Manager View key registered in Security Administration and granted to current holders before cutover | security admin | pending |
| 7 | WF2 process definition for attendance leave decisions; count `AWAITING` rows decided directly at cutover | dev + HR | pending |
| 8 | Leave data in test ADW (absence.md open #1) — needed for flows 6, 22–24 | DBA (approval) | open |
| 9 | **D8 CI3 questions** carried over unchanged: employee export 7 vs CI3's 74 columns; payroll overtime netted against late twice (payroll-file.md #1, business sign-off); dashboard "Blank Punch Employees" counts supervisors and "Assigned employees" counts all current employees (dashboard.md #1–2) | business | open |
| 10 | Manager decision updates a table fed by the external leave feed: confirm the feed does not overwrite the decision (or that WF2 writes back to the source) | HR / integration | open |

## 9. Fixes made to `attendance/` during the freeze
| Date | Fix | Carried into merge |
|---|---|---|
