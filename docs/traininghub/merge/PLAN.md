# TrainingHub full merge into Zamil `client/` + `server/`

Status: Phases 1 to 3 done, the module is on in the TEST setup and the manual parity run is open (Phase 4). Gaps found by the audit of 2026-12-25 are closed, see the last section. Baseline: [PHASE-0-BASELINE.md](PHASE-0-BASELINE.md).

Goal: TrainingHub stops being a separate app (own ports 7383/7384, own login, `/auth/sso`,
Vite proxy) and becomes a module of the main Zamil app: same shell, sidebar, session, server,
deployment. TrainingHub is the pilot; Attendance and ExpenseHub follow the same recipe.

## Decisions (accepted 2026-12-23)

| # | Decision | Chosen |
|---|---|---|
| D1 | TypeScript vs JavaScript | Convert to JS + JSDoc (main app is JS) |
| D2 | Styling (TH uses Tailwind, Radix, TanStack Query, Sonner) | Rebuild on the client's own components |
| D3 | Data | Keep `TH_*` tables as-is; only the pool moves |
| D4 | Rollback | Old TrainingHub keeps running behind a feature flag until sign-off |

## Phase 0 — Baseline (1–2 days)
- Inventory every API route, page, job, permission, table → PHASE-0-BASELINE.md
- Per-flow parity checklist from today's behaviour (CI3-parity method)
- Feature freeze on `traininghub/`

## Phase 1 — Server module (~1.5–2 weeks)

### Progress
| Slice | Status |
|---|---|
| Config: `TRAINING_HUB_MODULE_ENABLED` (default false), `TRAINING_HUB_DB_SCHEMA` | done |
| Table model `data/tables.js` (TH_USERS / TH_USER_ROLES dropped) | done |
| Store on the main LOW pool `data/trainingHub.store.js` (schema-qualified, binds only, ALS transactions) | done |
| Context: directory cache, permissions, settings, audit, notify `domain/context.js` | done |
| Identity: Zamil session → TH person + TRAINING_HUB permissions `trainingHub.actor.js` | done |
| Routes: `GET /lookups`, `GET /notifications`, `POST /notifications/read` | done, tested |
| `GET /me` (with inbox, open-assessment, delegation and JSM counts) | done, tested |
| Sessions + eligibility: `GET /sessions`, `GET /catalog`, `GET /sessions/:id`, `GET /sessions/:id/eligibility`, `POST /sessions`, `PUT /sessions/:id`, `POST /sessions/:id/cancel` | done, tested |
| Requests & approvals (new submissions via WF2 only; local engine kept for in-flight requests), delegations, in-process WF2 entry | done, tested |
| Skills, team, gaps, Job Skills Matrix, jobs mapping, reports + CSV (formula-injection safe) | done, tested |
| Trainer, exams (no answer leak), assessments, library, setup, audit, Fusion sync (mock/live/sql), background jobs (`TRAINING_HUB_JOBS_ENABLED`) | done, tested |

**Phase 1 complete (2026-12-23):** 76 of the hub's 84 routes ported under `/api/v1/training-hub`.
Not ported on purpose: `GET /health`, the hub's own login (`/auth/config`, `/auth/quick-list`,
`/auth/sso`, `/auth/quick`, `/auth/logout`) and `GET/PUT /setup/workflow` (local approval chain
retired). Full server suite green. Not yet run against Oracle: needs the DBA grant below and a
TEST run with `TRAINING_HUB_MODULE_ENABLED=true`.

Behaviour changes vs the hub (all deliberate): `POST /requests` always refuses (submit through WF2);
bulk-approve skip reasons show only client-safe messages; new input caps (job import 2000 names,
assessment 500 skills, attendance/practical 1000 people, settings 100 keys); `GET /gaps` rejects a
non-numeric `positionId`; sync failures store a generic message for non-Fusion errors;
`POST /integration/sync` is rate-limited (5/min per instance); mock Fusion mode returns no people.

**DBA prerequisite:** TrainingHub's tables belong to a different Oracle user than the main
server's. Before enabling the module on TEST, grant SELECT, INSERT, UPDATE, DELETE on every
`TH_*` table (and their identity sequences) to the main server's user, and set
`TRAINING_HUB_DB_SCHEMA` to the owner.

Target `server/src/modules/training-hub/` (routes → controller → service → repository → validation).

| TrainingHub source | Destination |
|---|---|
| `domain/*.ts` | `*.service.js` + `*.repository.js` per area |
| `db/oracle.ts`, `tables.ts`, `store.ts` | main `server/src/database/oracle.js` pool |
| `db/memory.ts` | dropped / tests only |
| zod schemas (`packages/shared`) | Joi validation |
| `auth/` (`/auth/sso`, own session, bcrypt, jose) | deleted — main auth middleware |
| hub-context permission check | main RBAC middleware, same `TRAINING_HUB.*` keys |
| `domain/workflow.ts` (local engine) | removed; `workflow-v2.ts` calls `workflow-manager-v2` in-process |
| `TH_NOTIFICATIONS`, `TH_AUDIT_LOG` | kept: messages show in the main header bell, the log on the module's audit page |
| `integrations/fusion`, `jobs.ts`, `seed/` | module integrations, server scheduler, `server/scripts` |
| `TH_USERS`, `TH_USER_ROLES` | retired |

- Mount `/api/v1/training-hub/*`, add to OpenAPI/Swagger
- `db/schema.sql` → `server/database-changes/20261225_traininghub_tables` (done)
- Port `api.test.ts` + domain tests
- Remove `workflow-manager-v2/integration/hubs/trainingRequest.adapter.js` HTTP hop and `hubContext.js` use for TH

## Phase 2 — Client module (~2–3 weeks)
Target `client/src/features/training-hub/`.
- 18 pages become feature folders using the client layout/table/dialog/pagination
- `lib/api.ts` → client API service (no `/auth/sso`, no `X-Requested-With: TrainingHub`, no proxy)
- Routes into `client/src/routes`; `trainingHub.module.js` nav from `type: 'external'` to internal
- Talent dashboard `trainingHubClient.js` → new endpoints
- Remove TH proxy from `vite.config.js` and TH from `scripts/dev-with-hubs.mjs`

## Phase 3 — Data layer & ops (3–4 days)
- oracledb 6 → 26 (LOB/date/number), env/config merge, pino 9 → 10, rate limits
- Dashboard SQL + shared pool sizing

## Phase 4 — Verification (~1 week)
- Run the Phase 0 parity checklist flow by flow; every permission key with test users; full WF2 cycle
- UAT on TEST with old + new running, flag on

## Phase 5 — Cutover & cleanup (2–3 days)
- Flag on in production; redirect old TH URLs to new routes
- Archive `traininghub/`; remove TH from `packages/hub-kit` (kept for EH/Attendance)
- Update user manual and `docs/server/rbac-hubs.md`

## Risks
- UI rewrite is the largest effort (jsm.tsx alone is ~1.5k lines) — parity checklist controls it
- In-flight approvals on `TH_APPROVAL_STEPS` must finish or move before the local engine is removed
- Shared process/pool: heavy TH SQL now affects the whole app
- Version gaps: oracledb 6→26, react-router 7→8, zod→Joi

Estimate: 5–7 weeks, one developer, Phases 1 and 2 partly parallel.

## Phase 2 progress (2026-12-23)

All 17 TrainingHub pages are rebuilt in `client/src/features/training-hub/` on the client's own building blocks (AdminUi, useResource, theme variables), behind `VITE_FEATURE_TRAINING_HUB_MODULE`. Results: client lint clean, `vite build` OK, client tests 762 pass / 0 fail. The pages have not yet been tried in a browser against a real server.

Deliberate changes from the hub:
- New requests are submitted only to Workflow Manager V2. The confirmation is generic because WF2 returns only the record id. The Approvals page handles legacy requests that are still in flight and links to the WF2 worklist.
- The skills library is only on the Job Skills Matrix page, as in the hub. Setup has an "Approval routing" note in place of `/setup/workflow`.
- Request detail is a full page rather than a drawer. The person pickers are plain search + select boxes (at most 50 matches). Skeleton loaders, avatars and row animations are replaced by the shared loading states.
- `apiClient` now normalises `details.fields` objects into `[{field, message}]`, so TrainingHub field errors reach the forms. `publishExam` sends `{publish}`.

Open items:
- Smoke-test every page on TEST (Phase 4 parity checklist).
- `apiClient` still drops non-field details such as `{confirm:true}` on release. The Attendance page works around this by asking for confirmation on the client side.
- Point the Talent dashboard's `trainingHubClient.js` at the new endpoints. At cutover, remove the hub proxy from `vite.config.js` and the hub from `dev-with-hubs.mjs`.
- Client tests cover the menu, the bell and the session model; the pages themselves have none.
- Fold the request-detail decision bar into one shared component with the Approvals page.

## Phase 3 progress (2026-12-23)

Results: server tests 1586 pass / 0 fail, client tests 763 pass / 0 fail, lint clean on both, and `vite build` succeeds. Not yet run against real Oracle.

- **oracledb 6 → 26:** no code change needed. The main server runs the driver in Thin mode, as the hub did. The TH tables have no LOB columns. Dates and timestamps are read as text through `TO_CHAR` and written with `TO_DATE`/`TO_TIMESTAMP`. The `NUMBER(19)` ids are Fusion person ids of about 15 digits, which fit safely in a JS number. The 4000-character text columns are capped in code.
- **pino 9 → 10 and the config merge:** done in Phase 1. The module uses the main logger and `config.trainingHub`.
- **Rate limits:** the hub listed `express-rate-limit` but never used it. The merged module runs behind the main server's limiters, and the Fusion sync route has its own limiter (5 per minute).
- **Talent dashboard:** `trainingHubSource.js` reads from the merged module when `VITE_FEATURE_TRAINING_HUB_MODULE` is on, and from the standalone hub otherwise (the rollback). In merged mode the cards open in-app routes, there is no SSO step, and an unlinked account shows a "not linked" notice.
- **Query load on the shared pool:**
  - `GET /trainer/sessions` reads only the listed sessions' requests and exams; before, it read every row of both tables.
  - `GET /reports` filters a manager's scope in SQL. Seats left still count every seated learner, through one query for upcoming sessions.
  - Reports and the requests CSV read through `store.reporting()` on the HIGH pool, like the other reports. Inside a transaction they stay on that transaction's connection.
  - The employee sync batches unchanged rows and deactivations at 900 ids per UPDATE. A nightly run used to make one UPDATE call per employee.
- **Pool sizing:** with the module on, Training Hub traffic moves into LOW (the standalone hub had its own pool of up to 6). Raise `ORACLE_LOW_POOL_MAX` to about 12 in TEST and production, then watch the pool statistics during UAT. HIGH stays at 2.

## Phase 4 progress (2026-12-23)

- Added `npm run db:training-hub-preflight` (`server/scripts/training-hub-preflight.js`), a read-only readiness check. The runbook is in `PHASE-4-VERIFICATION.md`.
- First TEST preflight: the `TRAINING_HUB_*` roles did not exist, so 2 pending legacy HR_LEAD steps had no approver.
- **Decision: no Training Hub roles.** Group-routed work goes to permission holders. Legacy role steps go to `REQUESTS:MANAGE`, and skill-profile reviews go to `POSITIONS:APPROVE`. Holders are found with the same precedence as access checks (`store.permissionHolders`, built from the `authorization.repository` fragments). The `roles` field was removed from `/me` and the employee list. TEST preflight after the change: legacy routing OK. **Still NOT READY:** the published WF2 TRAINING_REQUEST workflow (v41) has a ROLE step for `TRAINING_HUB_HR_LEAD`, which does not exist on TEST (ROLE_EMPTY), so every new request stops at the HR step. Fix: create that role with the HR approvers (the roles migration does it), or re-point the step in WF2.
- The roles migration was applied on TEST (6 roles, 45 grants, 6 assignments copied). TEST preflight: **READY**.
- Flags on for the TEST setup (2026-12-23): server `TRAINING_HUB_MODULE_ENABLED=true` and `TRAINING_HUB_JOBS_ENABLED=false` (the standalone hub keeps its jobs); client `VITE_FEATURE_TRAINING_HUB_MODULE=true`, with `VITE_EXTERNAL_TRAINING_HUB` kept for side-by-side runs. Fusion stays in mock mode, where an empty extract changes nothing.
- Next: set up the test users, then do the parity run and the WF2 cycle with HR (manual UAT).

## UI alignment with the HR module (2026-12-23)

The Phase 2 pages were functional but looked like Security Administration, not HR. All 17 pages
were rebuilt on the HR building blocks, same API calls and permissions:

- Frame: `ThPage` = `zrv-hr` wrapper + `RecruitmentHeader` (breadcrumb Human resources › Training
  Hub); `bare` for pages that draw their own header; `skeleton` picks the loading placeholder.
- Dashboard / Reports: Talent dashboard widgets (`td-*`, `TalentWidgets`).
- Requests, Approvals, Sessions, Assessments, Audit: `InsightReport` (filters, overview cards,
  drawer, CSV/PDF). New request: `RecruitmentShell` steps (+ `?session=` / `?person=` prefill).
- Catalog, Calendar, Skills, Team, JSM, Attendance, Exams, Setup: HR workspace (toolbar, report
  tables, HR inputs, step-track tabs).
- `training-hub.css`: 269 dead rules removed (4732 → ~3300 lines); remaining sections are
  `th-hx-` (dashboard), `th-rq-` (requests), `th-hrc-` (catalog/sessions), `th-hs-` (skills),
  `th-ds-` (delivery/setup).
- Client-side checks now match the server's Joi limits (reject reason ≥ 5, withdraw ≤ 500,
  delegation reason ≤ 300, bulk ≤ 100, session form, exam/settings ranges, JSM dialogs);
  irreversible actions (lock attendance, release, publish, delete, import) confirm first.
- Checks: client eslint clean, 763/765 tests pass (2 todo), icon subset OK, vite build OK.
  Not yet reviewed in a browser by a person.

## Gaps closed after the audit (2026-12-25)

- **Notifications** show in the main header bell beside the Workflow Manager V2 ones: one unread
  number, "Workflow" and "Training Hub" views, mark read, and each message opens its page. Only
  with the module on and `HUB:VIEW`; each source loads on its own, so one can fail without the
  other. For Workflow Manager V2 requests the hub no longer repeats the approved, rejected or
  withdrawn message to the trainee; the waitlist message and those to the person who raised the
  request stay.
- **Setup** opens with any one of `SETUP` VIEW or MANAGE, `DIRECTORY:VIEW`, `INTEGRATION` VIEW or
  RUN, besides `HUB:VIEW` (registry field `anyOf`).
- **Menu:** Approvals, Team, Job skill matrix, Attendance, Exams and Reports are listed for those
  who use them, as in the hub (registry field `listedWhen`: a permission, or what `GET /me` says).
  Before `/me` has loaded once in the browser session they are all listed. The pages still open
  for everyone with `HUB:VIEW`. The registered permissions did not change.
- **Settings** can be saved while a setting that may be empty is empty.
- Request detail and the session cards of a new request show the level band and the description;
  the dashboard has the delegation note, 6 gaps and 5 requests again; Requests opens on the open
  ones, Sessions on upcoming and in progress (Reset shows all).
- **Install tools** in `server/` (none has been run on a database yet):
  - `database-changes/20261225_traininghub_tables`: creates what is missing, so it can also run
    over the hub's own tables; the rollback refuses while a table holds data. No `TH_USERS`,
    `TH_USER_ROLES` or `TH_SCHEMA_MIGRATIONS`.
  - `npm run db:training-hub-seed -- --target=TEST`: skills library, positions, rules, settings;
    a dry run without `--apply`.
  - `npm run fusion:training-hub-check` (read-only) and
    `npm run fusion:training-hub-sync -- --target=TEST` (a dry run without `--apply`).
  - Not ported: `db:smoke`, `data:reset`, `db:find-employees` and `db:demo-data` (development aids
    of the hub, two of which delete or invent data).
