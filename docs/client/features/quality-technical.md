# Quality & Technical

Three request forms rebuilt from the CI3 PMFORM app, with a dashboard. The pages use the API under
`/api/v1/quality-technical`; approvals run in Workflow Manager V2.

| Page | Path (`/quality-technical/…`) | CI3 source | Permission resource |
|---|---|---|---|
| Dashboard | `dashboard` | New | `DASHBOARD` (`VIEW` only) |
| New Tool Trial Request | `tool-trial` | `views/New_Trial/new_trial.php` | `TOOL_TRIAL_REQUESTS` |
| Trial Request Form | `trial` | `views/trial/trial.php` | `TRIAL_REQUESTS` |
| Validation Request Form | `validation` | `views/new_val/*.php` | `VALIDATION_REQUESTS` |

Each form also has `/report`, `/:recordId` and `/:recordId/consumption` (material consumption
report).

## Visibility and permissions

- `VITE_FEATURE_QUALITY_TECHNICAL`: `true` shows the pages, `false` hides them, unset shows them
  in development builds only. The value is read when the client is built.
- All permissions belong to the module `QUALITY_TECHNICAL`. `VIEW` opens a form, its report and
  its records; `CREATE` is needed for a new record and a new version; `UPDATE` for saving a saved
  record, files, submission and consumption.
- The dashboard has its own permission and shows only the forms the user may view. Give
  `DASHBOARD:VIEW` together with `VIEW` of at least one form.

## How it is built

Code: `client/src/features/quality-technical/`. Styles: `quality-technical.css`,
`quality-technical-print.css`.

Each form has one definition (`toolTrialModel.js`, `trialModel.js`, `validationModel.js`): fields,
steps, sections, owners and rules. The entry page, validation, request body, report drawer and
print sheet all read it. `defineForm` throws if a field is missing from the sections or placed
twice.

The server has its own definition, `server/src/modules/quality-technical/quality.forms.js`. **To
add or change a field, edit both.** `client/tests/qualityTechnicalContract.test.mjs` fails when
names, sections, phases, options, required fields or lengths differ.

| File (`shared/`) | Purpose |
|---|---|
| `qtSpec.js` | Validation, API shapes, lookup options, read-only description |
| `qtAccess.js` | Editable sections and the reason a section is read-only |
| `qtFiles.js` | File rules and what a save must upload or delete |
| `qtService.js` | One service per form over the API |
| `RecordNote.jsx` | Approval level and approvers, or the old-application note |
| `QtFormPage.jsx`, `QtReportPage.jsx`, `QtConsumptionPage.jsx` | The shared pages |

The pages reuse the HR `RecruitmentShell`, `RecruitmentLoader`, `RecruitmentInputs`,
`InsightReport` and dashboard panels unchanged. Tests use an in-memory API that follows the same
contract: `client/tests/helpers/qualityApiFake.mjs`.

## Rules

- **Who can edit what.** For a saved record the server decides: `editable` (section keys),
  `canSubmit`, `canRevise` and `canConsume`. The page only shows the result. For a new record the
  `request` and `open` sections are editable.
- **Saving** sends only the answers of the editable sections. Files follow in separate requests.
  If a file fails, the record stays saved and the message names the file.
- **Live validation.** A value that cannot be right (letters in a number, more than 3 decimals, too
  long in bytes, dosage over 100 %) shows its problem at once. An empty required field, a date and
  a rule across two fields show it when the user leaves the field; the message disappears as soon
  as it is solved. Save, Submit and Continue show everything, open the right step and focus the
  first problem. Problems named by the server appear beside their field. See `liveErrors`.
- **Date rules.** A trial date or quality received date cannot be in the future; the department
  manager date cannot be before the originator date. These are checked on the page only.
- **Before submitting.** A tool trial needs at least one material, because Production must record
  what was used and the lines are fixed by then. The trial change "Other" needs its comment.
- **Files.** Documents, spreadsheets, presentations, text files and images up to 10 MB, not empty, at most 20 per
  field; quality
  images of the tool trial must be images.
- **Approval.** An in-process record shows its approval level, who it waits for and a link to the
  approval request. Approvers fill their section here, then decide in the approval request.
- **Old records.** Records of the old application can be viewed and printed, not changed. Their
  files are listed by name only.
- **Redo trial** (tool trial). Offered on the latest version when the technical result is Redo. It
  creates a draft with the same number and the next version; Pass / Redo starts empty.
- **New version** (validation). The same, for a rejected request. Trial requests have no versions.
- **Consumption.** Tool trial: actual KG and comments per material line, needed before the
  production approval. Trial and validation: a free list.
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
| Tool trial "Cost" for Raw Material and Master Batch | "Total weight (KG)": the formula is samples × standard weight / 1000 |
| Trial cost filled from the job order | Typed: the job order list has no cost |
| Departments decided by hard-coded names | The approval level decides |
