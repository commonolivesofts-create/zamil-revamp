# Acceptance trace — Workflow Manager V2

Every row of the acceptance matrix in [04-ACCEPTANCE-AND-DELIVERY.md](../04-ACCEPTANCE-AND-DELIVERY.md) is traced here to the evidence that proves it.

**Kinds of evidence:**
- **Automated:** tests run by `npm run check` (server) and `npm test` (client). Server tests are in `server/tests/`, client tests in `client/tests/`.
- **TEST database:** checks run against Oracle TEST, with every change rolled back. They exercise the real SQL with real requisitions (requester 2172, approvers 1653 and 2280).
- **UAT step:** a step of [UAT-PERSONNEL-REQUISITION.md](UAT-PERSONNEL-REQUISITION.md), done by people in the browser.

**Status** says what is proven today:
- **Proven:** automated tests pass and, where marked, it was checked on the TEST database.
- **UAT:** needs the browser walkthrough or a human judgement.

| ID | Scenario | Automated evidence (file → test) | TEST database | UAT step | Status |
|---|---|---|---|---|---|
| ISO-01 | V1 and V2 installed | `wf2-acceptance` → *never imports V1 code and never names V1 tables*; V1 suites `workflow-manager.test.js`, `workflowManager.test.mjs`, `workflowSourceMapping.test.mjs`, `workflowSmartMapping.test.mjs` pass unchanged; `wf2-openapi` → *documents exactly the served routes* (separate `/api/v1/workflow-v2`) | — | U-01 | Proven |
| ISO-02 | Both engines requested for same form/event | `wf2-forms` → *refuses live execution until the form is ready and single-engine is confirmed*; `wf2-workflows` → *refuses a second workflow for the same form, event and scope*; `wf2-submission` → *refuses forms that are not live* | — | U-14 | Proven; cutover confirmation in [GO-LIVE](GO-LIVE-AND-ROLLBACK.md) |
| CFG-01 | Register ordinary form | `wf2-forms` → *registers a form once and lists it*, *validates module, code, route and events* | M1 | U-02 | Proven |
| CFG-02 | Multiple source/line/lookup mapping | `wf2-mapping` → *assembles a record through multi-hop lookups…*, *reports a missing or ambiguous lookup instead of guessing*, *never invents a key…* | M2 (requisition, requester and supervisor links) | U-03 | Proven |
| CFG-03 | Source metadata changes | `wf2-mapping` → *creates one open draft…and validates live*, *reports dictionary, type, role, status and mode problems*; `wf2-workflows` → *blocks a new mapping version that would break a published workflow* | M2 | U-03 | Proven |
| CFG-04 | No field privacy classification or second permission model | Code inspection: only RBAC `WORKFLOW_MANAGER_V2.*` resources; mapping fields have only a business label and role | — | U-03, U-05 | UAT (inspection) |
| CFG-05 | Conditional routing including no match | `wf2-workflows` → *evaluates typed AND/OR conditions and selects the first matching route*, *enforces…a defined no-match outcome*; `wf2-submission` → *refuses what it cannot route, records it* (NO_ROUTE) | — | U-05 | Proven |
| CFG-06 | ALL / ANY / QUORUM | `wf2-workflows` → *checks levels: approvers, quorum…*; `wf2-approvals` → *decides a level for any-one, everyone and quorum*, *waits for every approver of an "everyone must approve" level* | — | U-05 | Proven |
| CFG-07 | Missing or inactive approver | `wf2-resolvers` → *reports missing, ambiguous and former employees instead of guessing*; `wf2-submission` → APPROVERS_UNAVAILABLE refusal; `wf2-transfers` → *ignores a substitute who can no longer sign in* | M4a (1190 has no account → problem) | U-06 | Proven |
| CFG-08 | Template preview | `wf2-templates` → *renders bilingual, escaped messages*, *creates…previews and publishes*, *sends a test only to the signed-in user*; `wf2-mail` → *renders the context with the request's real values* | M4b, E5 | U-07 | Proven |
| CFG-09 | Delegation overlap or cycle | `wf2-delegations` → *checks self-delegation, dates, approve and overlaps*, *finds cycles…*, *rejects overlaps…and cycles*; `wf2-transfers` → *gives new tasks to the substitute…* | M5, E3 | U-08 | Proven |
| CFG-10 | Simulation | `wf2-simulation` → *simulates a real record…* (asserts the state is unchanged: no writes, nothing sent) | M6 | U-09 | Proven |
| CFG-11 | Maker reviews own version | Workflows and templates: `wf2-mapping` → *runs maker/checker review and publication* (same publication service). Data mappings are exempt by owner decision (2026-11-27): `wf2-mapping` → *publishes a mapping directly — no review — and checks it first* | — | U-04, U-10 | Proven |
| CFG-12 | Edit published version | `wf2-templates` → *refuses…edits after review*; `wf2-mapping` → *runs maker/checker…retiring the previous version*; `wf2-submission` → *starts a cycle: pinned versions…* | E1 | U-10 | Proven |
| RUN-01 | Submit twice or concurrently | `wf2-submission` → *returns the running cycle on a double submission and refuses a concurrent duplicate*; `wf2-mail` → *queues with the step…never twice* | E1 (double submission) | U-15 | Proven |
| RUN-02 | Sequential decisions | `wf2-approvals` → *runs a request through every level to approval* | E2 (105637 approved) | U-16 | Proven |
| RUN-03 | Parallel decisions race | `wf2-acceptance` → *completes the level once when two approvers decide at the same moment*; request row lock in `approvals.service.js` | — | — | Proven |
| RUN-04 | Forward / reassign | `wf2-transfers` → *forwards a task: the former holder loses it…*, *lets an administrator reassign…* | E3 | U-18 | Proven |
| RUN-05 | Delegation starts / expires | `wf2-transfers` → *applies when a later level starts, and never moves tasks that already exist*; `wf2-delegations` → *derives the phase…*, *applies chains at task activation…* | E3 | U-08, U-17 | Proven |
| RUN-06 | RFI opened | `wf2-information` → *pauses the request until the person asked answers once…*; `wf2-acceptance` → *mails…the person asked and the asker* | E4 | U-19 | Proven |
| RUN-07 | Second RFI, or approve/reject while open | `wf2-information` → RFI_ALREADY_OPEN and WAITING_FOR_INFORMATION; unique index `ZWF2_UX_RFI_OPEN` | E4 | U-19 | Proven |
| RUN-08 | RFI answer repeated | `wf2-information` → RFI_CLOSED on the second answer; answer notice in `wf2-acceptance` | E4 | U-19 | Proven |
| RUN-09 | RFI transfer / escalation / cancel / inactive recipient | `wf2-transfers` → transfer blocked during an RFI; `wf2-mail` → *waits while information is requested*; `wf2-information` → *lets the asker or an administrator withdraw*; `wf2-acceptance` → *ends the open question with the request* | E4 | U-19 | Proven |
| RUN-10 | FYI on active / inactive branch | `wf2-acceptance` → *mails the FYI recipients of the activated level*; `wf2-information` → *marks FYI items as read*; FYI rows are created only when a level starts | E4 | U-16 | Proven |
| RUN-11 | Reject, return, cancellation | `wf2-approvals` → *rejects with a required comment and ends the request*; `wf2-cycles` → *continues the same cycle after correction…*, *lets the requester cancel with a reason…* | E2, E6 | U-20, U-21 | Proven |
| RUN-12 | Rejected resubmission | `wf2-submission` → *resubmits a rejected record as a new linked cycle and shows the timeline* | — | U-20 | Proven |
| RUN-13 | Action comment | `wf2-approvals` → comment stored with actor and time, COMMENT_REQUIRED; `wf2-mail` → final email to requester and earlier approvers | E2 | U-16 | Proven |
| RUN-14 | Mail failure and retry | `wf2-mail` → *never fails a step because mail is down; an administrator retries or cancels* | E5 (fake mail server) | U-22 | Proven |
| RUN-15 | Source status sync failure | `wf2-approvals` → *blocks decisions…when the form cannot apply the status*; `wf2-submission` → STATUS_NOT_APPLIED; `wf2-cycles` → administrator cancel saves nothing when the form cannot | — | U-23 | Proven |
| RUN-16 | SLA overdue / RFI waiting | `wf2-mail` → *reminds and escalates once when due, and waits while information is requested* | E5 | U-22 | Proven |
| SEC-01 | Unauthorized configuration / API | Every V2 test file checks 401/403 (for example `wf2-forms` → *requires authentication and the V2 permission*, *rejects writes without the CSRF token*); `wf2-openapi` → permission documented on every route | — | U-24 | Proven |
| SEC-02 | Cross-org access, forwarded URL or stale task | `wf2-approvals` → other people get 404, stale ROW_VERSION, TASK_CLOSED; `wf2-transfers` → former holder denied; `wf2-acceptance` → *the form decides who opens its record* | E2 (outsider 404) | U-24 | Proven |
| SEC-03 | FYI or RFI respondent attempts approval | `wf2-acceptance` → *refuses approval by FYI or asked people* | — | U-24 | Proven |
| SEC-04 | Authorized participant accesses form | `wf2-acceptance` → link shown only when the form's own `canView` allows | — | U-16 | Proven (form's `canView` is the form team's) |
| SEC-05 | Unsafe source or template input | `wf2-mapping` → *refuses protected application tables*, identifiers validated; `wf2-templates` → *renders…escaped*; `wf2-cycles` → *neutralises spreadsheet formulas* | — | — | Proven |
| AUD-01 | History and exports | `wf2-submission` → snapshot of original hierarchy; history assertions in `wf2-approvals`, `wf2-transfers`, `wf2-information`, `wf2-cycles`; `wf2-cycles` → *lists every request…exports a safe CSV* | E1–E6 | U-25 | Proven |
| UX-01 | Desktop / tablet / mobile and failure states | M7 audit fixes; `wf2Hardening.test.mjs`; registry and navigation tests | — | U-26 | **UAT** (browser walkthrough not yet done) |
| CUT-01 | Existing form regression and legacy ownership | Shared tests unchanged in behaviour (only expected V2 entries added); legacy forms untouched | — | U-27 | **UAT**, per form ([GO-LIVE](GO-LIVE-AND-ROLLBACK.md)) |

## What is not proven by automation

- **UX-01:** nobody has used the screens in a browser yet. Steps U-01 to U-27 cover it.
- **CUT-01:** this is per form. No form is integrated yet; see the go-live checklist.
- **Real email delivery:** proven with a fake mail server and the shared SMTP module's own tests. The first real message on TEST is U-07 (*Send a test to me*).
