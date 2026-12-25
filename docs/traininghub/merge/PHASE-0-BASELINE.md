# Phase 0 — TrainingHub baseline (source of truth for the merge)

Captured 2026-12-23 from `traininghub/` (see [PLAN.md](PLAN.md)). The merged module must match
every row here. Tick a row in Phase 4 only after testing it in the merged app with the same user.

## 0. Feature freeze
From 2026-12-23 no new features go into `traininghub/`. Bug fixes only, and each fix gets a
line in §7 so it is carried into the merged module.

## 1. Size
| Area | Lines | Biggest files |
|---|---|---|
| Web pages + components | ~9.2k | jsm 1492, setup 804, sessions 656, ui 651 |
| API domain | ~3.3k | positions 587, requests 584, training 549 |
| API routes | 580 (90 endpoints) | `apps/api/src/routes.ts` |
| Jobs | 33 | `apps/api/src/jobs.ts` |
| Tables | 27 `TH_*` | `db/schema.sql` |

## 2. API routes → merged destination
All are mounted at `/api/v1` today. Target prefix: `/api/v1/training-hub`.

| Group | Endpoints | Permissions in code | Target |
|---|---|---|---|
| Health / auth | `GET /health`, `GET /auth/config`, `GET /auth/quick-list`, `POST /auth/sso`, `POST /auth/quick`, `POST /auth/logout` | HUB:VIEW at sign-in | **Drop** (main auth). Quick/demo sign-in dropped |
| Me / notifications / lookups | `GET /me`, `GET /notifications`, `POST /notifications/read`, `GET /lookups` | DIRECTORY:VIEW (full directory) | `/me` → main session; notifications → main module; `lookups` kept |
| Sessions | `GET /sessions`, `GET /catalog`, `GET /sessions/:id`, `GET /sessions/:id/eligibility`, `POST /sessions`, `PUT /sessions/:id`, `POST /sessions/:id/cancel` | SESSIONS:MANAGE | `sessions` service |
| Requests & approvals | `POST /requests`, `GET /requests/approval-mode`, `GET /requests?scope=mine\|team\|all`, `GET /requests/:id`, `POST /requests/:id/withdraw`, `POST /requests/:id/decision`, `POST /requests/bulk-approve`, `GET /approvals` | REQUESTS:VIEW, REQUESTS:MANAGE | `requests` service; decision/bulk/inbox → WF2 only |
| Skills / team / gaps | `GET /skills/me`, `GET /skills/person/:id`, `POST /skills/assess`, `GET /team`, `GET /gaps` | SKILLS:VIEW, SKILLS:UPDATE | `profiles` + `insight` |
| Positions (JSM) | `GET/POST /positions`, `GET/PUT/DELETE /positions/:id`, `POST /positions/:id/skills`, `PUT/DELETE /positions/:id/skills/:skillId`, `POST /positions/:id/skills/replace`, `POST /positions/:id/copy`, `POST /positions/:id/submit`, `POST /positions/:id/decision`, `GET /matrix` | POSITIONS:MANAGE, POSITIONS:APPROVE, SETUP:VIEW/MANAGE | `positions` |
| Jobs mapping | `GET /jobs`, `PUT /jobs`, `POST /jobs/import` | SETUP:MANAGE | `positions` |
| Skills library | `GET /library`, `POST/PUT/DELETE /library/categories[/:id]`, `POST/PUT/DELETE /library/skills[/:id]` | SETUP:MANAGE | `library` |
| Trainer | `GET /trainer/sessions`, `GET /trainer/sessions/:id/roster`, `PUT …/attendance`, `POST …/lock`, `GET/POST/PUT …/exam`, `POST …/exam/questions`, `PUT/DELETE …/exam/questions/:qid`, `POST …/exam/publish`, `PUT …/practical`, `POST …/release` | session trainer, or SESSIONS:MANAGE | `training` |
| Assessments (trainee) | `GET /assessments`, `POST /assessments/:sessionId/submit` | HUB:VIEW (own) | `training` |
| Setup | `GET/PUT /setup/rules[/:code]`, `GET/PUT /setup/settings`, `GET/PUT /setup/workflow`, `GET /setup/employees`, `PUT /setup/employees/:id/position` | SETUP:VIEW, SETUP:MANAGE | `admin`; `setup/workflow` **drop** once WF2 owns approvals |
| Delegations | `GET /delegations?all=1`, `POST /delegations`, `DELETE /delegations/:id` | DELEGATIONS:MANAGE | WF2 delegations if equivalent, else `admin` |
| Integration | `GET /integration/status`, `POST /integration/sync` | INTEGRATION:VIEW, INTEGRATION:RUN | `integrations/fusion` |
| Reports / audit | `GET /reports`, `GET /reports/requests.csv`, `GET /audit` | REPORTS:VIEW, REPORTS:EXPORT, AUDIT:VIEW | `insight`; audit → main audit module |

## 3. Permission keys (must stay identical)
`TRAINING_HUB.` + HUB:VIEW, DIRECTORY:VIEW, SETUP:VIEW, SETUP:MANAGE, SESSIONS:MANAGE,
POSITIONS:MANAGE, POSITIONS:APPROVE, REQUESTS:VIEW, REQUESTS:MANAGE, SKILLS:VIEW, SKILLS:UPDATE,
REPORTS:VIEW, REPORTS:EXPORT, DELEGATIONS:MANAGE, AUDIT:VIEW, INTEGRATION:VIEW, INTEGRATION:RUN.
Defined in `traininghub/packages/shared/src/permissions.ts`, mirrored in
`client/src/config/registry/modules/trainingHub.module.js`. Implicit rights to keep: own items
(HUB:VIEW only), line manager over HCM team, approval-step participant, session trainer.

## 4. Pages → merged routes
Target base `/training-hub` inside the Zamil shell.

| Old route | Page | Writes it makes | New route |
|---|---|---|---|
| `/` | dashboard | — | `/training-hub` |
| `/catalog` | catalog | — | `/training-hub/catalog` |
| `/calendar` | calendar | — | `/training-hub/calendar` |
| `/new` | new-request | `POST /requests` | `/training-hub/requests/new` |
| `/requests`, `/requests/:id` (also a drawer) | requests, request-detail | withdraw | `/training-hub/requests[/:id]` |
| `/skills` | skills | assess | `/training-hub/skills` |
| `/assessments` | assessments | submit | `/training-hub/assessments` |
| `/approvals` | approvals | decision, bulk, delegations | `/training-hub/approvals` (or WF2 worklist) |
| `/team` | team | — | `/training-hub/team` |
| `/jsm` | jsm | positions, library, jobs | `/training-hub/jsm` |
| `/attendance` | attendance | attendance, practical | `/training-hub/attendance` |
| `/exams` | exams | exam + questions + publish | `/training-hub/exams` |
| `/sessions` | sessions | create/edit/cancel | `/training-hub/sessions` |
| `/setup` | setup | rules, settings, workflow, employee position | `/training-hub/setup` |
| `/reports` | reports | CSV export | `/training-hub/reports` |
| `/audit` | audit | — | `/training-hub/audit` |
| login | auth | quick sign-in | **drop** |

Old hub URLs (`VITE_EXTERNAL_TRAINING_HUB` + path) must redirect to the new routes at cutover.

## 5. Background jobs (`jobs.ts`, 5-minute tick, Riyadh time = UTC+3)
| Job | When | Target |
|---|---|---|
| Fusion employee sync (`syncEmployees`) | once a day at `FUSION_SYNC_HOUR` | server scheduler |
| Approval reminders (`sendReminders`) | 08–17 Riyadh, hours where `hour % 3 == 2` (11, 14, 17) | server scheduler, or WF2 reminders if they replace it |

Only one server instance may run these after the merge (needs a lock if the server is scaled).

## 6. Tables (27, all kept)
Business data: TH_EMPLOYEES, TH_EMPLOYEE_EXT, TH_SKILL_CATEGORIES, TH_SKILLS, TH_POSITIONS,
TH_POSITION_JOBS, TH_POSITION_SKILLS, TH_POSITION_SKILLS_APPR, TH_EMPLOYEE_SKILLS,
TH_SKILL_LEVEL_HISTORY, TH_SESSIONS, TH_REQUESTS, TH_ATTENDANCE, TH_EXAMS, TH_EXAM_QUESTIONS,
TH_EXAM_RESULTS, TH_ELIGIBILITY_RULES, TH_SETTINGS, TH_SYNC_RUNS, TH_SCHEMA_MIGRATIONS.
To retire after the merge (read-only first): TH_USERS, TH_USER_ROLES (central RBAC),
TH_APPROVAL_STEPS, TH_WORKFLOW_STEPS, TH_DELEGATIONS (WF2), TH_NOTIFICATIONS, TH_AUDIT_LOG
(main modules).

**Before cutover:** count requests whose approval is still on the local engine
(`GET /requests/approval-mode` → `managedInV2`); they must finish or move to WF2.

## 7. Parity checklist (run in today's TrainingHub now, in the merged app in Phase 4)
Use one test user per role: employee, line manager, trainer, HR admin (SETUP:MANAGE),
approver, a user without HUB:VIEW.

| # | Flow | User | Today | Merged |
|---|---|---|---|---|
| 1 | User without HUB:VIEW is refused (menu hidden, API 403) | no-access | ☐ | ☐ |
| 2 | Dashboard loads with the right counts | each role | ☐ | ☐ |
| 3 | Catalog + calendar list sessions; eligibility check per session | employee | ☐ | ☐ |
| 4 | Raise request → appears in My requests; withdraw it | employee | ☐ | ☐ |
| 5 | Request approve / reject / return through WF2; bulk approve | approver | ☐ | ☐ |
| 6 | Delegation create / end; delegate sees the inbox | approver | ☐ | ☐ |
| 7 | Session create / edit / cancel | HR admin | ☐ | ☐ |
| 8 | Trainer roster, attendance, lock, practical, release results | trainer | ☐ | ☐ |
| 9 | Exam build, questions, publish; trainee submits; scoring | trainer, employee | ☐ | ☐ |
| 10 | My skills; manager assesses team member; level history | manager | ☐ | ☐ |
| 11 | Team + gaps views (own team vs SKILLS:VIEW) | manager, HR | ☐ | ☐ |
| 12 | JSM: position create/edit/copy/delete, skills replace, submit → approve/return | HR, POSITIONS:APPROVE | ☐ | ☐ |
| 13 | Skills library categories and skills CRUD; jobs mapping + import | HR admin | ☐ | ☐ |
| 14 | Setup: eligibility rules, settings, employee position | HR admin | ☐ | ☐ |
| 15 | Fusion sync status + manual run | INTEGRATION:RUN | ☐ | ☐ |
| 16 | Reports + CSV export | REPORTS:EXPORT | ☐ | ☐ |
| 17 | Audit log view | AUDIT:VIEW | ☐ | ☐ |
| 18 | Notifications list + mark read | any | ☐ | ☐ |
| 19 | Talent Management dashboard shows TrainingHub widgets | manager | ☐ | ☐ |
| 20 | Reminder job and nightly sync run once (logs) | — | ☐ | ☐ |

Fixes made to `traininghub/` during the freeze:
| Date | Fix | Carried into merge |
|---|---|---|
