# Feature handoff — Quality & Technical (phase 1)

## 1. Summary

| Item | Value |
|---|---|
| Feature name | Quality & Technical: New Tool Trial Request, Trial Request Form, Validation Request Form |
| Business purpose | Replace the three CI3 quality forms with pages that match the HR modules |
| Business owner | To be named |
| Developer(s) | To be named |
| Status | Partially implemented: frontend with demo data. The backend is phase 2 |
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

## 5. Frontend routes and navigation

Routes are listed in [quality-technical.md](../client/features/quality-technical.md). No permission
yet (`rbac: false`). The dashboard and three forms are in the sidebar; report, record and
consumption pages are not.

## 6. API endpoints and contracts

None implemented. The proposal is in the feature document.

## 7. Oracle database

None.

## 8. Authentication and permissions

None. Phase 2 replaces `rbac: false` and the demo department switch with real permissions (gate G2).

## 9. Shared components and services reused

- Frontend: `RecruitmentShell`, `RecruitmentLoader`, `RecruitmentInputs`, `InsightReport`,
  `InsightCards`, `ReportDrawer`, `RecruitmentPanels`, `useRecruitmentForm`, `formRecords.js`.
- Shared code changed (gate G3): no shared form component. Only the registration and loading files
  in section 4.

## 10. Validation and test evidence

| Check | Command / method | Result |
|---|---|---|
| Frontend lint | `npm run lint` | Passed |
| Frontend tests | `npm test` files, run in two halves | 777 tests: 775 passed, 0 failed, 2 todo (both were there before) |
| Frontend build | `vite build` | Passed |
| `verify-production.mjs` | | Not run |
| Browser verification | Headless Chrome, stubbed sign-in | All forms, reports, dashboard, consumption, dark mode, 390 px width, print sheets of all three forms, one keyboard check; no console errors |

## 11. Screenshots

Not attached.

## 12. Known limitations and dependencies

- Records and attachments are lost on reload. Attachments keep the file name and size only.
- A production build contains the unused demo file (fictional data), as the HR demo adapters do.
- Dashboard links open the full report; the shared report cannot be opened already filtered.
- Not verified: other browsers, screen readers, the CSV and PDF export buttons of the reports.

## 13. Follow-up work

- Confirm: the meaning of "cost" for Raw Material and Master Batch, the two tool temperatures, and
  who approves each form in what order.
- Agree the API, then build the backend, permissions, workflow and file storage.

## 14. Review and handoff

| Item | Value |
|---|---|
| Reviewer(s) | |
| Review outcome | |
| Handoff accepted by | |
| Date | |
