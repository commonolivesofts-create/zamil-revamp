# Feature handoff — Quality & Technical (phases 1 and 2)

## 1. Summary

| Item | Value |
|---|---|
| Feature name | Quality & Technical: New Tool Trial Request, Trial Request Form, Validation Request Form |
| Business purpose | Replace the three CI3 quality forms with pages that match the HR modules |
| Business owner | To be named |
| Developer(s) | To be named |
| Status | In progress. Phase 1 (frontend) is complete. Phase 2 (database, API, approvals) is being built and set up on TEST only; Production is not touched |
| Replaces CI3 feature | `ttr.php`; `New_Trial_Form.php`; `NEW_VAL.php` |

## 2. Source control

| Item | Value |
|---|---|
| Branch | `feat/quality-technical` |
| Commit(s) | See the branch history |
| Pull Request | None |
| Merged into `main` | Not yet |

## 3. Requirement and acceptance criteria

| # | Acceptance criterion | Verified? | Evidence |
|---|---|---|---|
| 1 | The three forms can be created, saved, submitted and reopened | Yes | Tool trial: whole flow in Chrome. Trial: create and save in Chrome. Validation: create, submit, edit and save in Chrome |
| 2 | Each department edits only its own sections | Yes | `qualityTechnical.test.mjs`; tool trial in Chrome |
| 3 | Redo trial, new validation version, consumption reports | Yes | Tests and Chrome |
| 4 | Reports and dashboard | Yes | Tests and Chrome |
| 5 | Hidden in production by default | Yes | `qualityTechnical.test.mjs` |

## 4. Files

| New / Modified / Deleted | Path | Purpose |
|---|---|---|
| New | `client/src/features/quality-technical/` | The module |
| New | `client/src/styles/quality-technical.css`, `quality-technical-print.css` | Styles |
| New | `client/src/config/registry/modules/qualityTechnical.module.js` | Registration |
| New | `client/tests/qualityTechnical.test.mjs` | Tests |
| Modified | `navigationGroups.js`, `registry/index.js`, `RouteComponents.jsx`, `router.jsx` | Menu and routes |
| Modified | `RouteLoading.jsx`, `routeSkeletons.js` | Loading skeletons |
| Modified | `lucideIcons.js` | Generated icon subset |
| Modified | `client/.env.example` | Describes the switch |
| Modified | Five test files | The new module added to their exact lists |
| New | `server/src/modules/quality-technical/`, `server/src/routes/registrars/quality.routes.js` | API and approval handlers |
| New | `server/database-changes/20261224_quality_technical/` | Database scripts |
| Modified | `workflow-manager-v2/integration/formHandlers.js`, `runtime/approvals.service.js` | Optional `beforeDecision` check |
| Modified | `server/tests/wf2-approvals.test.js`, `tests/helpers/wf2Live.js` | Its tests |
| New | `docs/workflow-manager-v2/guides/23-QUALITY-TECHNICAL-WORKFLOWS.md` | Approval set-up guide |

## 5. Frontend routes and navigation

Routes are listed in [quality-technical.md](../client/features/quality-technical.md). Each
page needs the VIEW permission of its form (section 8). The dashboard and three forms are in the sidebar; report, record and
consumption pages are not.

## 6. API endpoints and contracts

One router per form under `/api/v1`: `/quality-technical/tool-trials`, `/quality-technical/trials`,
`/quality-technical/validations`. Each has `/lookups`, list, create, read, update, `/:id/submit`,
`/:id/revisions`, `/:id/consumption` and `/:id/files`. Code: `server/src/modules/quality-technical/`.

## 7. Oracle database

Scripts: `server/database-changes/20261224_quality_technical/` (`00-precheck`, `01-migration`,
`02-rollback`).

| Environment | State |
|---|---|
| TEST | `01-migration` was run on 2026-12-24 without errors: 6 tables, 11 valid indexes. Precheck run before it. Rollback has never been run |
| Production | Not run. First compare the CI3 tables there with precheck query 2: an existing table is never altered |

| Table | Created on TEST | Used for |
|---|---|---|
| `XX_EXIST_TR_NEW` (73 columns) | Yes | New Tool Trial Request |
| `XX_EXIST_TR_NEW_LINES` (14) | Yes | Its material lines and actual quantities |
| `XXZP_TRIAL_CONSUMPTION` (8) | Yes | Consumption report of the Trial Request Form |
| `XX_VAL_IQ` (7) | Yes | IQ checklist answers; same shape as `XX_VAL_OQ` |
| `XXZP_TRIAL_CONSUMPTION_NEW` (8) | Yes | **Not used** by this application. CI3 only wrote to it |
| `NEW_TRAILS` (48) | Yes | **Not used** by this application. The oldest CI3 tool trial form |
| `XX_EXIST_TR`, `XX_VAL`, `XX_VAL_OQ`, `XX_VAL_PQ`, `CONSUMPTION_REP`, `XXZP_ALL_ATTACHMENTS` | Existed | Trial and Validation, attachments. Not altered |

- The six new tables are derived from the CI3 code, because no original definition was available.
  Column types and lengths can differ from the Production tables.
- Not created in `XX_EXIST_TR_NEW`: the CI3 `*_ATTACH` columns (files are in
  `XXZP_ALL_ATTACHMENTS`) and `MB_ADD_GRADE`, `MB_ADD_PERCENTAGE`, `NAME_OF_RM`,
  `PEGRIND_PERCENTAGE`, which the new form does not use.
- Rows written by this application carry `ZRV` in `SOURCE_APP` (tool trial), `ATTRIBUTE5` (trial)
  or `ATTRIBUTE1` (validation). Rows without it come from CI3 and are read-only.
- The rollback drops only tables marked by the migration, and refuses if any of them has rows.

## 8. Authentication, permissions and approvals

Permission module `QUALITY_TECHNICAL`: `DASHBOARD` (VIEW), and `TOOL_TRIAL_REQUESTS`,
`TRIAL_REQUESTS`, `VALIDATION_REQUESTS` (VIEW, CREATE, UPDATE each). Gate G2. Registered with SQL
scripts because `db:rbac-register` refuses while the catalogue has six older conflicts (none in
this module).

Approvals run in Workflow Manager V2. Set-up, routes and differences from CI3:
[Guide 23](../workflow-manager-v2/guides/23-QUALITY-TECHNICAL-WORKFLOWS.md).

| Step on TEST | State on 2026-12-24 |
|---|---|
| Permissions | `20261224_quality_technical_permissions` run; granted to `SUPER_ADMINISTRATOR` |
| Approver role | `20261224_quality_technical_approver_role` run: `QUALITY_TECHNICAL_APPROVER`, 8 permissions, no CREATE |
| The nine approvers | Active accounts, all with the approver role |
| Forms, mappings and workflows in V2 | Published: `QT_TOOL_TRIAL`, `QT_TRIAL`, `QT_VALIDATION` |
| Go live | All three forms are live |

Workflow engine change (additive, for review): an optional `beforeDecision` function in a form's
handler can refuse Approve or Reject before anything is saved. Forms without it are unaffected.

## 9. Shared components and services reused

- Frontend: `RecruitmentShell`, `RecruitmentLoader`, `RecruitmentInputs`, `InsightReport`,
  `InsightCards`, `ReportDrawer`, `RecruitmentPanels`, `useRecruitmentForm`, `formRecords.js`.
- Shared code changed (gate G3): no shared form component. Only the registration and loading files
  in section 4.

## 10. Validation and test evidence

The browser and print checks ran against a stubbed API. Create, update, consumption, new version and list ran on TEST through the service in rolled-back transactions. Submit to final approval also ran there against the published workflows, rolled back: all six routes, wrong person refused, sections per level, the consumption rule, reject and resubmit, redo and new version. Not verified on TEST: file uploads, e-mail delivery and the pages with a real sign-in.

| Check | Command / method | Result |
|---|---|---|
| Frontend lint | `npm run lint` | Passed |
| Frontend tests | `npm test` files, run in two halves | 785 tests: 783 passed, 0 failed, 2 todo (both were there before) |
| Server tests | all 129 test files, run in two halves | 1,535 tests: 1,529 passed, 0 failed, 6 todo |
| Frontend build | `vite build` | Passed |
| `verify-production.mjs` | | Not run |
| Browser verification | Headless Chrome, stubbed sign-in | All forms, reports, dashboard, consumption, dark mode, 390 px width, print sheets of all three forms, one keyboard check; live validation; server failures 403, 404, 409 and 500; no console errors |
| Workflow engine, phase 2 | `tests/wf2-*.test.js` | 186 passed, 0 failed |
| Server lint, phase 2 | `npm run lint` | Passed |

## 11. Screenshots

Not attached.

## 12. Known limitations and dependencies

- Dashboard links open the full report; the shared report cannot be opened already filtered.
- Not verified: other browsers, screen readers, the CSV and PDF export buttons of the reports.
- The final approval e-mail of trials and validations is copied to the operations leaders only where
  the server setting `QUALITY_FINAL_COPY_EMAIL` holds their mailbox. Set it in every environment.
- Code 9 of the lists `XX_VALIDATION` and `XX_VALIDATION_MOLD` matches no employee, so level 9 is a
  named employee.

## 13. Follow-up work

- Confirm: the meaning of "cost" for Raw Material and Master Batch, and the two tool temperatures.
- Decide who may create requests: only `SUPER_ADMINISTRATOR` holds CREATE now.
- Decide who receives a copy of the final e-mail, and whether every Validation level may reject.
- Before Production: compare the table definitions, then repeat the set-up there.

## 14. Review and handoff

| Item | Value |
|---|---|
| Reviewer(s) | |
| Review outcome | |
| Handoff accepted by | |
| Date | |
