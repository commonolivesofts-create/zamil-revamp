# Backend structure and duplication findings

## Assessment

The backend has a solid modular-monolith foundation, but it is not “perfect” or fully guarded by
automated architecture checks. It uses Node.js 24, native ES modules, Express 5, dependency-injected
feature services, centralized Oracle pools, ESLint, Prettier, and the Node test runner. The current
`npm run check` verifies lint, formatting, and tests.

The ESLint configuration currently enables recommended JavaScript rules plus unused variables,
strict equality, and `prefer-const`. It does not check import cycles, feature-boundary violations, or
coverage thresholds. Avoid adding new dependencies for those checks without a separately approved
tooling change.

## Findings and disposition

| Area | Evidence | Finding | Disposition |
|---|---|---|---|
| HR route composition | `server/src/routes/registrars/hr.routes.js`; `server/src/modules/hr/*/*.routes.js` | The central registrar previously imported and constructed nearly every HR feature. | Split composition across recruitment, employee services, reports, talent management, and letters. Keep existing leaf feature ownership and paths. |
| Workflow V2 employee picker | `server/src/modules/workflow-manager-v2/workflows/directory.repository.js:22` (before extraction), `workflows.service.js:532` | Current employee search duplicated an employee-master lookup. | Moved current employee lookup and active-account projection to the internal employee-directory service. The Workflow V2 route still owns `WORKFLOWS:VIEW`. |
| Share an Idea picker | `server/src/modules/hr/employee-services/share-an-idea/idea.repository.js:97` (before extraction), `idea.service.js:267` | Similar employee-master search, but additionally requires active assignment status. | Shared the service boundary with a separate named query policy; preserved the existing response shape, wildcard handling, and `HR.IDEAS:VIEW` route permission. |
| Arabic and English salary certificate pickers | `salaryCertificateAr.repository.js:171`, `salaryCertificateEnglish.repository.js:128` | Same employee-master pagination query with one projection difference. | Consolidated only this identical SQL into `salary-certificate/employeePicker.repository.js`; Arabic name remains opt-in. Historical rows stay visible as before. |
| Scoped employee lookups | Employee clearance, sick leave, orientation, probation, appraisal, transfer, status change, and letter repositories | Similar names/table access does not imply the same data scope, current-employee rule, or output contract. | Kept specialized queries with their feature services/repositories. Consolidation requires a separate query-by-query behavior and permission review. |
| Users module | `server/src/modules/users/user-management/`, `profile-image/` | User account administration and profile-image handling are separate capabilities. | Kept these grouped under `users/` using the existing files and imports. |
| Workflow Manager V1 and V2 | `server/src/routes/registrars/workflow.routes.js:15` | Similar labels, but independent route families, models, permissions, and runtime. | Kept separate. |

## Data and access boundaries

The employee-directory service adds no public endpoint and no authorization rule. Its callers keep
their existing route guards. Methods are intentionally named for the policy they enforce; they do
not accept arbitrary SQL fragments, column names, or unrestricted scope overrides.

CI3 behavior and Oracle data were not exercised for this audit. Database compatibility conclusions
are therefore based on comparing the existing Node repository queries before extraction, not on a
live data check.
