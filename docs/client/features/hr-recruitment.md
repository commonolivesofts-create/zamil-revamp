# HR recruitment: forms 1060, 1061, 1062, 1101, 1064 and the HR reports

Five forms make up the recruitment flow (the step bar under **Human resources**):

1. Personnel Requisition (1060)
2. Interview Assessment (1061)
3. Employment Offer (1062)
4. Orientation Training (1101)
5. Probation Evaluation (1064)

**Every form uses the real backend through the shared authenticated `apiClient`, in every
environment.** No form reads demo data. The backend authorizes every request and the
frontend only hides controls. Audit findings and open items are in
[`docs/testing/hrms-recruitment-audit.md`](../../testing/hrms-recruitment-audit.md).

| Form                                   | Route (record route)                                      | API base (`/api/v1`)                                                                          | Permission resource                                                    | Visibility switch             |
| -------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------- |
| Personnel Requisition (1060)           | `/hr/recruitment/requisition` (`/:requisitionId`)         | `/hr/requisitions`                                                                            | `HR.REQUISITIONS`                                                      | always                        |
| Interview Assessment (1061)            | `/hr/recruitment/interview` (`/:assessmentId`)            | `/hr/interview-assessments`                                                                   | `HR.INTERVIEW_ASSESSMENTS`                                             | always                        |
| Employment Offer (1062)                | `/hr/recruitment/offer` (`/:offerId`)                     | `/hr/employment-offers`                                                                       | `HR.EMPLOYMENT_OFFERS`                                                 | always                        |
| Orientation Training (1101)            | `/hr/recruitment/orientation` (`/:scheduleId`)            | `/hr/orientation-trainings`                                                                   | `HR.ORIENTATION_TRAININGS`                                             | `VITE_FEATURE_HR_RECRUITMENT` |
| Probation Evaluation (1064)            | `/hr/recruitment/probation-evaluation` (`/:evaluationId`) | `/hr/probation-evaluations`                                                                   | `HR.PROBATION_EVALUATIONS`                                             | `VITE_FEATURE_HR_RECRUITMENT` |
| Employee report (contractor employees) | `/hr/reports/contractor-employees`                        | `/hr/contractor-employees`                                                                    | `HR.CONTRACTOR_EMPLOYEES`                                              | `VITE_FEATURE_HR_RECRUITMENT` |
| Periodwise Employees report            | `/hr/reports/periodwise-employees`                        | `/hr/reports/periodwise-employees`                                                            | `HR.PERIODWISE_EMPLOYEES` (VIEW only)                                  | `VITE_FEATURE_HR_RECRUITMENT` |
| Recruitment dashboard                  | `/hr/recruitment/dashboard`                               | none of its own: counts (`page=1`, one row) and the five latest rows from the list APIs above | `HR.REQUISITIONS:VIEW`; each panel also needs its module's report page | `VITE_FEATURE_HR_RECRUITMENT` |

**Registry:**

- Recruitment routes and resources are registered under the `HR` module in `config/registry/modules/hrForms.module.js`.
- The router table is `app/router.jsx`.
- Each record route is hidden from the sidebar and shares its form's permission.

**Code layout:**

- Services and response mappers: `hrRecruitmentService.js`.
- Strict response readers: `hrRecruitmentContract.js`.
- Visible text: `hrRecruitmentText.js`.
- Frontend action keys: `hrRecruitmentActions.js`.
- Per-form pages and models: `requisition/`, `interview/`, `offer/`, `orientation/`, `probation/`.
- Shared shell, loader, inputs and dialogs: `shared/`.

## Endpoints used per form

All list endpoints take `page` and `pageSize` and return the standard envelope with
`pagination{page,limit,total,totalPages,hasNextPage}`. Writes need the session's
`X-CSRF-Token`, which the shared client sends.

### Personnel Requisition (1060)

**Lookups** (`GET /hr/requisitions/lookups/â€¦`):

- `job-titles`, `departments`, `requestor` and `replacement-for`.
- `budget?fullName=`: the replacement's salary (the page trims the name).
- `capabilities`: returns `{ canManageTicket }`. The ticket-status selector is shown only when this is true. The backend refuses ticket changes from non-HR users with 400, using the same `XXZP_HR` check.

**Records:**

- `GET /` (list) and `GET /:id`.
- `POST /` and `PUT /:id`: JSON, or multipart with `files` parts when uploading.
- `DELETE /:id`: Draft only.
- `DELETE /:id/attachments/:attachmentId`.

**Field mapping:**

| Frontend value                  | Backend field / value                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------ |
| Job title, department           | `jobId`/`jobName`, `deptId`/`deptName`                                                     |
| Needed date                     | `dateNeeded` (`YYYY-MM-DD`)                                                                |
| Replacement / addition          | `reasonOfReq`: `Replacement` / `Addition`; `replacementFor` / `reason`                     |
| Budget and education answers    | `Y` / `N` (`budgeted`, `highSchool`, `diploma`, `higherDiploma`, `degree`, `masterDegree`) |
| Experience                      | `gccExp`, `workExp`: `0 - 2`, `2 - 5`, `5 - 10`, `> 10`                                    |
| Skills, other, remarks, package | `skills`, `other`, `remark`, `totalPackage`                                                |

**IDs:** the requisition ID and the attachment IDs come from Oracle identity columns. The requisition number equals the ID, as before. **Requisition numbers now step by 1** (the legacy `MAX + 20` step is gone; audit report Â§11).

`requestDate` is sent only on create. The backend sets the requester, the number and the status (`Draft`, `Inprocess`, `Approved`, `Rejected`). There is no submit or approval action in the API, so the page saves drafts and treats `Inprocess` and `Approved` as read-only.

### Interview Assessment (1061)

The form follows HR, Personal specification, Competency, Evaluation and Review. Required answers and valid ratings unlock the following steps; unlocked steps remain available for corrections. The final review shows every answer, optional omissions and missing required information. Validation appears beside the field, while save results and other errors use toast feedback and a save overlay.

Requisition, interviewer and other lookup fields use searchable pickers. Save assessment stores an Incomplete record; Submit for Approval currently shows a workflow-pending notice. Approved assessments with a Passed result expose Create employment offer in the report and drawer for users with offer view/create permissions, opening a form filled from the current eligible-candidate lookup.

**Lookups** (`GET /hr/interview-assessments/lookups/â€¦`):

- `nationalities` and `requisitions` (approved only).
- `employees` (interviewers).
- `payroll-units`: `[{ code, name }]`, e.g. AAP and PKG. Business units are shown by name and sent as `attribute3`; the saved Fusion IDs stay unchanged.

The assessment’s separate Division field offers `AAP` and `PKG`. Existing `Non-Food` and `Food` values display as `AAP` and `PKG`, respectively; new saves use the current codes.

**Records:** `GET /`, `GET /:id`, `POST /`, `PUT /:id` and `DELETE /:id`.

**Payload notes:**

- The position (`positionName`) comes from the linked approved requisition, and the backend requires it.
- `managingDirector` and `hrRepresentative` are read and sent back unchanged.
- Ratings are 1â€“5 or `N/A`. Remarks are limited to 500 characters, as on the backend.
- The backend sets the status; the API has no submit or approval action.
- The header ID comes from an Oracle identity column. `INT_NO` keeps its format, `<attribute3>-<ID padded to 3>`, and is written from that ID in the same transaction.

### Employment Offer (1062)

**Lookups** (`GET /hr/employment-offers/lookups/â€¦`):

- `candidates` (approved, passed interviews), `titles` and `business-units` (raw IDs, as specified).
- `allowances?type=` for `housing`, `transportation`, `annual-vacation`, `ticket`, `medical` and `contract-period`.
- `number-to-arabic?number=` and `hijri-date?date=`.

**Records:** `GET /`, `GET /:id`, `POST /`, `PUT /:id` and `DELETE /:id`.

The bilingual package rows map to the single `line` object. The form follows Candidate & offer details, Compensation & terms, and Review, using the same validation, searchable fields, review profile and save feedback as requisitions. Candidate selection fills the assessment number, position and requisition together. Assessment references and optional notes are collected in the first step; optional allowances do not block progress, and the starting date remains required.

Unsaved offers display Incomplete. A validated Save offer or Save changes writes Complete on the server and displays Completed; existing legacy Incomplete records become Complete when saved. This explicitly replaces the legacy hardcoded Incomplete status. Opening a report row shows the saved offer letter in the drawer, filled as the form's live preview shows it, with a language switch and the permission-aware Edit and Print actions; Print sends the saved letter to the browser's print dialog. The live letter and A4 printout share the legacy bilingual layout with updated typography, subtle green table shading, an always-visible comments box and three signature lines. Printing uses the language selected in the live preview; report row printing defaults to bilingual and waits for the logo and fonts. The legacy offer form has no approval submission workflow, so this form has no Submit for Approval button. The separate HR acceptance action records the candidate's actual acceptance date and updates the linked requisition to Offer Accepted. Accepted offers remain read-only.

### Orientation Training (1101)

Follows the legacy CI3 form `Newhiretrain` (`views/ZPIL/nht-new.php`); details in
`docs/testing/orientation-legacy-comparison.md`.

**Lookups** (`GET /hr/orientation-trainings/lookups/â€¦`):

- `employees` (HR users: every current employee; others: themselves) and `managers`.
- `employee-details?empNo=` (non-HR users: only themselves), `flag?empNo=` (always `N`: legacy saves
  every new request in the PRODUCTION tables) and `skills?empType=` (the training rows of the
  employee type; any other type is Employee).

**Records:**

- `GET /?flag=Y|N` (legacy report: Shared / Plant; HR all, others their own; legacy columns incl.
  Pending At, workflow Start/End and Last Action) and `GET /:id?flag=Y|N`. The two variants number
  their records independently, so the record URL carries `?flag=` (legacy `form/{id}/{flag}`).
- `POST /` and `PUT /:id`: the update replaces all lines and sets the status to Draft. Draft and
  Rejected records are editable; Inprocess and Approved are read only (409). IDs come from Oracle
  identity columns.
- `DELETE /:id`: Draft only. `DELETE /:id/lines/:lineId`: needs `MANAGE_LINES`.

**Legacy rules** (`orientation/orientationLegacy.js`, server `orientationTraining.rules.js`):

- Required: Name and From. **To = From** (read only). Every row field is optional; a row whose To
  Date or Time To is before its start is refused.
- Orientation Days = to âˆ’ from (the same day is 0); Orientation Time = "H.MM Hrs"; times HH:MM:SS.
- The payload carries only the answers (Name, From, each row's head, dates, times and remark); the
  server fills the employee fields, To, Scheduled By (the signed-in user), the Ref # and the
  computed row values.
- Statuses read as the legacy labels Draft, Inprocess, Approved, Rejected (stored in mixed case).
- Print shows the legacy PDF layout. `validateOrientationForSubmit` holds the legacy submit rule
  (not wired yet).

The Employee, Departments, Timeline and Review steps use the shared locked navigation, inline validation, searchable employee/manager lookups and a complete review profile. Blank session fields remain optional. Save draft / Save changes provides a loading overlay and toast. A saved editable record shows Submit for Approval as a pending-workflow notice only.

### Probation Evaluation (1064)

The page follows the legacy CI3 form (`docs/testing/probation-legacy-comparison.md`): `probation.php` to create an evaluation, `prf_uplines.php` to edit a saved one.

**Lookups** (`GET /hr/probation-evaluations/lookups/â€¦`):

- `form-types`, and `criteria?formType=` (the 20 criteria of a type, English and Arabic).
- `employees` (the caller's hierarchy) and `employee-details?empName=` (hierarchy only, else 403).
- `requestor` ("Prepared & Agreed by").

**Create** (`POST /`): the form type, the employee, the joining date, Evaluation Period From / To, and optional points.

- Choosing a form type loads its criteria (legacy `showDropInfo`). The user only gives points (1â€“5, or blank, stored as 0).
- The payload sends the ratings by position. The server writes the criterion texts, the employee details from the master and the total.
- The joining date (`formDate`, legacy `prf_date`) is filled from the employee and can be edited; a blank one is omitted.
- Comments and Suggestion are read only until the first save. Job Grade is shown but never filled (legacy stores 0).

**Edit** (`PUT /:id`): Comments, Suggestion and every criterion's points are required, and they are all that is saved.

- The other header fields are shown read only. The status is kept.
- Draft and Rejected records can be edited; Inprocess and Approved are read only (409).

**Display:**

- Evaluation Result: Acceptable at 71 or more, Not Acceptable at 70 or below.
- "Approved by" shows HR SUPERVISOR once approved.
- Report columns: Emp. #, Name, Job Title, Department, Total Rating, Evaluation, Status, Date and Pending At. Pending At is the open CI3 workflow step.
- `DELETE /:id` (Draft only) exists in the API, but the page has no Delete button, as legacy.

The Employee & period, Evaluation criteria, Comments and Review steps use the shared locked navigation, inline validation and a complete review profile. Employee and form type choices are searchable; points use a visible 1-5 radio group. Save draft / Save changes provides a loading overlay and toast. Saved editable records show Submit for Approval as a pending-workflow notice only. The workflow execution remains outside this implementation.

## Record access and status rules (backend)

**Orientation and probation records by ID** (`GET`/`PUT`/`DELETE /:id`, and orientation's line delete) are open only to:

- the creator;
- an HR user (the `XXZP_HR` lookup, which also widens the lists); or
- a user in the employee's department (`XX_DIGI_EMP_MASTER.ORGANIZATION_ID`) who holds the resource's `VIEW` permission.

Anyone else gets 403 `FORBIDDEN`. Changing a non-draft record returns 409 (`ORIENTATION_TRAINING_NOT_DRAFT` / `PROBATION_EVALUATION_NOT_DRAFT`); orientation and probation also let a Rejected record be edited (legacy).

**Requisitions:** records outside the caller's scope return 404. Non-HR users cannot change `Inprocess` or `Approved` records (409).

## Dates

Date-only values travel as `YYYY-MM-DD` strings in both directions. The backend selects Oracle `DATE` columns with `TO_CHAR(â€¦, 'YYYY-MM-DD')`. It must not return them as JS `Date`s: a JS `Date` is serialised in UTC and appears a day early on servers east of UTC. Legacy `DD-Mon-YY` values that some endpoints still return are converted by `legacyDate` in the service.

## Permissions in the frontend

Pages use `usePermissions().can(â€¦)` with the keys in `hrRecruitmentActions.js` to show the save, delete and attachment controls. The backend re-checks every request.

The registry's module and resource names, descriptions (none) and display orders match the Oracle catalogue exactly; `hrRecruitmentAudit.test.mjs` pins them. Two registry entries are new: `HR.ORIENTATION_TRAININGS:MANAGE_LINES` and `HR.PERIODWISE_EMPLOYEES:VIEW`. Their Oracle rows are added by the owner with `npm run db:rbac-register -- --target=TEST --apply --fingerprint=â€¦` from `server/`. The preview (without `--apply`) shows the plan; the steps are in the audit report Â§9.2.

## Switches

| Variable                      | Decides                                                                                                                                             | `'true'`     | `'false'`   | unset                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ----------- | ------------------------------------------ |
| `VITE_FEATURE_HR_RECRUITMENT` | Whether the Recruitment dashboard, Orientation, Probation, Employee report and Periodwise report entries exist in this build (registry `enabledBy`) | shown        | hidden      | shown in development, hidden in production |
| `VITE_HR_RECRUITMENT_DEMO`    | Data source of the Periodwise Employees report only (`onboardingClient`)                                                                            | demo adapter | `apiClient` | demo in development, API in production     |

The three recruitment forms (1060â€“1062) have no switch. The demo switch changes only the Periodwise report's data source; every form always uses the API. The demo default lives in `hrRecruitmentConfig.js`, because the repository ignores `.env.*` files other than `.env.example`. To override it locally, set the variable in your own `client/.env.local`.

## Periodwise Employees report

`/hr/reports/periodwise-employees` opens `report/PeriodwiseEmployeesPage.jsx`, and the contractor **Employee report** has its own path, `/hr/reports/contractor-employees`. Handoff: `docs/handoffs/FEATURE-PERIODWISE-EMPLOYEES-REPORT.md`.

**Endpoints** (`HR.PERIODWISE_EMPLOYEES:VIEW`):

- `GET /hr/reports/periodwise-employees/lookups/departments` returns `[{ code, name }]`, the employee master's `ORGANIZATION_ID` and `DEPARTMENT`.
- `GET /hr/reports/periodwise-employees` takes `dateFrom`, `dateTo` (required), `department` (`ALL` or a code), `status` (`ALL`/`ACTIVE`/`LEFT`), `search`, `nationality`, `ageBand`, `flagged`, `sortBy`, `sortDir`, `page` and `pageSize` (â‰¤100).

**Response:** `data: { rows, summary }` plus `pagination`. The summary sits inside `data` because the shared client keeps only `data` and `pagination`.

- **Scope:** the period, department and status select the scope. `summary` holds the KPIs and chart data of the whole scope.
- **Refinements:** search, nationality, age band and "needs checking" narrow only the rows. Rows are then sorted and paged on the server.
- **National ID:** rows carry `hasNationalId`, never the number.
- **Department:** the employee's current department.

**On the page:**

- It renders the server's rows, page and summary.
- Clicking a department bar narrows the scope; the other charts filter the table.
- Export CSV and Print load every filtered row with `reports.allRows`.
- `periodwiseModel.js` keeps the CSV helpers and the rules the demo adapter uses.

**The demo adapter** (`demo/demoClient.js`, `demo/demoData.js`) is used only while `VITE_HR_RECRUITMENT_DEMO` selects it:

- it serves the same contract, including numeric department codes and 400 validation errors;
- it has the same interface as `apiClient`;
- it keeps fictional records in memory only (never browser storage) and waits 350 ms per request.

While the page uses it, the page shows a **Demo data** badge. To remove the demo, delete `demo/` and `hrRecruitmentConfig.js`, and remove `selectClient`, `hrRecruitmentDemo` and `identifyDemoUser`.

## Tests

- **Client** (`client/tests`, mocked client, no Oracle):
  - `hrRecruitment.test.mjs`: mappings and permissions.
  - `hrRecruitmentAudit.test.mjs`: contract regressions and lookup loading for every form.
  - `hrOnboarding.test.mjs`: orientation, probation, the report and the demo adapter.
  - `hrSharedComponents.test.mjs`.
- **Server** (`server/tests`, Supertest with fake repositories): `requisitions`, `interview-assessments`, `employment-offers`, `orientation-trainings`, `probation-evaluations`, `periodwise-employees`, `hr-date-only`, `hr-identity-ids` and `hr-identity-concurrency` (parallel creates never share an ID).
- **Live TEST check** (writes and deletes its own `ZZTEST` records; owner-run session): `npm run hr:live-crud` in `server/`, see `server/scripts/hr-live-crud.js`.
