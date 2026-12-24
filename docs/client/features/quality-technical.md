# Quality & Technical

Three request forms rebuilt from the CI3 PMFORM app, with a dashboard. **Phase 1 is frontend
only**: records live in memory in development builds and are lost on reload. No API, permission,
workflow, e-mail or file upload exists yet.

| Page | Path (`/quality-technical/…`) | CI3 source | Number |
|---|---|---|---|
| Dashboard | `dashboard` | New | |
| New Tool Trial Request | `tool-trial` | `views/ttr.php`, `views/update.php` | `IM N001-26` (ZPI), `Z3P N001-26` |
| Trial Request Form | `trial` | `views/New_Trial/new_trial.php` | `AAP - 0001` + version |
| Validation Request Form | `validation` | `views/new_val/*.php` | `AAP-0001` + version |

Each form also has `/report` and `/:recordId`; Trial and Validation have
`/:recordId/consumption` (material consumption report).

## Visibility and data source

- `VITE_FEATURE_QUALITY_TECHNICAL`: `true` shows the pages, `false` hides them, unset shows them
  in development builds only.
- The demo client is used only when `import.meta.env.DEV` is true. A production build always calls
  the API, which does not exist yet, so do not switch the pages on in production in phase 1.
- The module is `rbac: false`: in a development build every signed-in user can open the pages.

## How it is built

Code: `client/src/features/quality-technical/`. Styles: `quality-technical.css`,
`quality-technical-print.css`.

Each form has one definition (`toolTrialModel.js`, `trialModel.js`, `validationModel.js`): fields,
steps, sections, owners and rules. The entry page, validation, request body, report drawer and
print sheet all read it, so **to add or change a field, edit the definition only**. `defineForm`
throws if a field is missing from the sections or placed twice.

| File (`shared/`) | Purpose |
|---|---|
| `qtSpec.js` | Validation, API shapes, read-only description |
| `qtAccess.js` | Which section can be edited, by status and department |
| `qtService.js` | One service per form over the proposed endpoints |
| `QtFormPage.jsx`, `QtReportPage.jsx`, `QtConsumptionPage.jsx` | The shared pages |
| `demo/` | Demo client and fictional data |

The pages reuse the HR `RecruitmentShell`, `RecruitmentLoader`, `RecruitmentInputs`,
`InsightReport` and dashboard panels unchanged.

## Rules

- **Status.** Draft and Rejected: the request sections can be edited. In process: the department
  sections. Approved: read-only. Submit only moves the demo record to In process.
- **Departments.** CI3 decided them by hard-coded employee names. Phase 1 uses a "Demo: acting as"
  switch instead. Tool trial: Tool room, Production, Quality. Trial: Technical (request and
  result), Planning, Production, Quality. Validation had no owners in CI3, so anyone fills IQ, OQ,
  PQ and the results until approval.
- **Redo trial.** Offered on the latest version when the technical result is Redo. It copies the
  request as a draft with the same number and the next version. The Pass / Redo answer starts
  empty; CI3 copied the old one.
- **New version** (Validation). The same, for a rejected request.
- **Checklists.** The questions are CI3's wording. Answers are counted, never scored: for some
  questions "Yes" is the bad answer. Question counts:

| Stage | Mold | Machine | Robot |
|---|---|---|---|
| IQ | 24 | 41 | 30 |
| OQ | 12 | 10 | 1 |
| PQ | 9 | 4 | 5 |

## Differences from CI3

| CI3 | Here |
|---|---|
| Divisions IPP / FPP | AAP / PKG (`docs/handoffs/BUSINESS-UNIT-RENAME.md`) |
| "Cost" for Raw Material and Master Batch | "Total weight (KG)": the formula is samples × standard weight / 1000 |
| Two unlabelled "Tool Temperature" boxes | "Tool temperature 1" and "2" |
| Tool trial page titled "Validation Request Form" | "New Tool Trial Request" |

## Proposed API (not agreed)

Base paths `/api/v1/quality-technical/tool-trials`, `/trials`, `/validations`.

| Method and path | Purpose |
|---|---|
| `GET /lookups` | Option lists |
| `GET /` | Page of records: `page`, `pageSize`, `from`, `to` and the form's filters |
| `POST /`, `GET /:id`, `PUT /:id` | Create, read, save |
| `POST /:id/submit` | Submit |
| `POST /:id/revisions` | Redo trial / new version |
| `PUT /:id/consumption` | Save the consumption report |

The backend must enforce the section, status and version rules itself; the page only hides what
cannot be edited.
