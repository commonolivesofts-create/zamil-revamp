# HR Recruitment Improvement Plan

## Primary goal

Keep the recruitment documentation and workflows accurate, easy to use, and safe to extend. Implement only evidence-backed improvements that the owner approves, one module at a time.

## Phase 0 — Documentation discovery

**How this serves the primary goal:** Establish the current forms, hand-offs, workflow dependencies, and repository gates before changing plans or code.

**Sources and verified baseline**

- `docs/client/features/hr-recruitment.md` describes the five forms and current API flows, but its requisition and interview workflow notes are stale. Current source has Workflow Manager V2 submit/resubmit and approval-timeline integrations for requisition, interview, Production Orientation and Probation. Their services check the runtime live switch; live configuration was not verified. Requisition-to-interview and interview-to-offer hand-offs exist. HR records offer acceptance through a separate action that updates the linked requisition. Probation remains separate from Offer and Orientation hand-offs.
- `docs/testing/hrms-recruitment-audit.md` reports missing report filters and sorting, but current requisition-report source contradicts that finding: its filters and sortable columns are passed through the shared report component. Treat the audit finding as stale for requisitions and verify remaining reports before recommending changes. The audit also reports that no recruitment form uses local or session storage.
- `server/src/modules/hr/recruitment/employment-offer/employmentOffer.routes.js` and `employmentOffer.service.js` define the HR acceptance action. There is no current offer-expiry or candidate-token acceptance flow in the recruitment implementation.
- V2 configuration guides do not prove that a workflow is live. Source confirms requisition, interview, Production Orientation and Probation handlers and submit integration. TEST shows the Orientation catalog entry `ORIENTATION_TRAININGS` is active and runtime-enabled; its published mapping/workflow and end-to-end acceptance remain unverified. Probation's suggested catalog code, mapping, approver and legacy single-engine cutover remain unverified; TEST access timed out on 2026-12-08.
- `feat/hr-recruitment-modernization` records Module 1 requisition and Module 2 interview work as approved and implemented. It is a separate, divergent branch using older feature paths; its code is evidence of prior work, not a patch to apply wholesale.
- The branch's requisition migration adds ten columns and backfills `HIRING_CASE_ID`. Its implementation summary contradicts itself about whether the migration was applied to Oracle TEST. No live database state has been checked, so G1 remains pending.
- The current branch's requisition form is under `client/src/features/hr/recruitment/personnel-requisition/` with its API under `server/src/modules/hr/recruitment/personnel-requisition/`. Compare this implementation with the approved branch scope and port only missing, compatible behavior.
- Current implementation status must be checked against the current branch's source. The deleted local `IMPLEMENTED-SUMMARY.md` is not a current-branch status source; the copy on `feat/hr-recruitment-modernization` is a historical decision and delivery record.

**Allowed scope and APIs**

- Phase 1 is documentation-only: `docs/improvements/00-cross-cutting.md`, this plan, and the improvements index.
- No application API, Oracle object, permission, workflow handler, notification job, or AI provider is added in Phase 1.
- If a later approved feature needs an endpoint, use only the existing API contracts documented for the applicable form. Do not invent endpoints or database columns.

**Anti-patterns to avoid:** Assuming V2 code integration means the workflow is live; treating proposal text or stale feature-guide notes as implementation evidence; changing the user's existing worktree edits.

## Phase 1 — Correct the cross-cutting proposal

**How this serves the primary goal:** Make the first proposal file reflect the system users have today and distinguish approved documentation work from future ideas.

**What to implement**

- Correct the current-state section for hand-offs, offer acceptance, statuses, the V2 requisition/interview integrations, and the separation of orientation and probation.
- Mark the Hiring Case schema/timeline, broad candidate identity fields, local browser drafts, notifications, document hub, bulk actions, and AI features as deferred or out of current scope according to the owner-approved review recommendations.
- Keep candidate-source capture as a focused item for review in file 02. Do not add candidate identity, contact, or national-ID storage in this phase.
- Replace blanket KSA requirements and the broad P0–P3 package with per-form policy confirmation and one-file approval steps.
- Replace universal “no server errors” and local-storage acceptance criteria with measurable, server-authoritative criteria.
- Add a link to this plan and clarify the review status in `docs/improvements/README.md`.

**Documentation references:** `docs/improvements/00-cross-cutting.md` §§1–11; `docs/improvements/README.md` §§1–4; `docs/client/features/hr-recruitment.md` sections for forms 1060–1064; `docs/testing/hrms-recruitment-audit.md` §§1–3; `docs/FEATURE-DELIVERY-WORKFLOW.md` approval gates.

**Verification checklist**

- Every current-state statement matches the feature guide, audit, or source.
- Existing hand-offs and workflow limits are described accurately.
- Deferred ideas are not presented as approved work.
- Local browser persistence, new schema, shared components, workflow integration, and AI are not added.
- All document links resolve and the diff contains only the plan, its index link, and the approved edit to file 00.

**Anti-patterns to avoid:** Do not normalize legacy statuses in storage; do not assume legal values; do not add fields or integrations to “prepare for AI”; do not imply that a future item is approved because it appears in a roadmap.

## Phase 2 — Reconcile the approved requisition scope

**How this serves the primary goal:** Reuse the requisition work already recorded as approved, while avoiding duplicate work and preventing unrelated branch changes from entering the current branch.

**What to implement**

- Compare the branch-recorded requisition scope with current requisition source and identify which behaviors are present, missing, or incompatible with the new module paths.
- First implementation candidate: port only the approved requisition fields and behavior recorded on the feature branch. The branch scope includes hiring case ID, requisition type, headcount, employment type, grade, location, salary band, Saudization requirement/justification, duplicate warning, readiness guidance, and legacy-record compatibility. Nitaqat category was explicitly excluded pending owner-provided values.
- Keep the existing V2 workflow integration, identity-based ID generation, four-step wizard/readiness checks, report filters, and accepted/closed date handling; do not replace these with the feature branch's older versions.
- Do not copy commits, files, migrations, permissions, or unrelated changes wholesale. Map each selected change to current files and preserve current patterns.
- Review the interview branch scope only after the requisition port is complete and accepted, then proceed through files 02–05 one at a time.

**Documentation references:** `feat/hr-recruitment-modernization:docs/improvements/IMPLEMENTED-SUMMARY.md`; `feat/hr-recruitment-modernization:docs/db/migrations/2026-11-21-hr-recruitment-modernization/`; current requisition source; `docs/improvements/01-personnel-requisition.md`; relevant handoff and database workflow guides.

**Verification checklist:** Each ported behavior has current-source evidence; no change advances across G1–G4 without required explicit approval; unresolved database migration status and CI3 dependencies remain visible; no unrelated branch changes are included.

**Anti-patterns to avoid:** Do not treat the entire branch as approved for merge; do not assume its migration was applied; do not reimplement behavior already present; do not infer Saudization policy values.

## Phase 2B — Interview Assessment (Form 1061) plan

**Purpose:** Add only the useful candidate-source capture and clarify how an administrator participates in the existing approval workflow. Keep the current four-tab assessment, scoring, comparison/reporting, and Passed + Approved offer hand-off intact.

**Current implementation:** The assessment already submits/resubmits to Workflow Manager V2 when its runtime switch is live and shows approval history. The runtime state was not checked during this review. Workflow Manager V2 already lets an administrator with `RECOVERY:MANAGE` reassign any open approval task with a reason and cancel a running request. An approval decision is otherwise limited to the task's current holder. The interview service records the existing owner decision: uniform guard, no administrator bypass.

**Requested scope and decisions:**

- Candidate source is the only approved assessment-data addition. Put one required controlled choice on the existing Candidate tab; do not add a wizard step or default the value. The approved options are Direct application, Employee referral, Job board, Recruitment agency, Walk-in, Campus/job fair, Internal mobility, and Other. TEST review confirmed header `ATTRIBUTE5` is empty across 501 rows and has no legacy CI3 interview-model references, so it is the selected storage location; no DDL or backfill is needed. New assessments require a value; existing rows may remain blank and editable. The existing report adds the source column and filter.
- The user requested that an administrator can approve or intervene in a workflow. Recommended interpretation: configure the designated administrator or role as a normal approver in the published Workflow Manager V2 route; use the existing audited reassignment/recovery actions for exceptions. Do not add a form-level approval bypass. The owner must confirm the administrator identity/role and route level. If direct approval outside the configured route is intended, pause for a separate policy decision and G2/G3 review because it changes the documented no-bypass rule and shared workflow behavior.
- Rejected for this Interview Assessment scope: source detail/referrer/campaign/capture-date fields; rounds/stages; expanded scheduling/conflict checks; CV/certificate/reference uploads; consent/PDPL fields; panel feedback/outcome gating; weighted scores, hiring-manager decisions, and next-stage fields. AI remains deferred.

**Implementation outcome:**

1. Confirmed the approved controlled source values and used the existing empty ATTRIBUTE5 column. Read-only TEST review found 0 populated values across 501 rows; no schema change or backfill was made.
2. Added the source to the existing Candidate tab and enforced the allowlisted value on new assessments. Legacy records may remain blank and be edited without clearing an existing source.
3. Added the source to assessment details and the existing report as a column and filter. No new KPI or wizard step was introduced.
4. Left Workflow Manager V2 routes, permissions, approval outcomes, and the offer hand-off unchanged. Administrator identity/role and route level still require workflow-owner configuration.
5. Focused interview tests, client lint/build, and the full server check passed. The full client suite has three failures in unchanged requisition tests; no interview test failed.

**Acceptance criteria:** A new assessment cannot be submitted without one approved source value; no source is silently defaulted; older records remain usable; source is visible and filterable in the existing report; configured approvers retain normal decision authority; administrator reassignment records its actor, target, and reason; no administrator can bypass the route unless a separate override policy is approved.

**Anti-patterns to avoid:** Do not copy the older branch's broad Interview Assessment implementation or migration wholesale; do not infer the live workflow configuration; do not reuse `RECOVERY:MANAGE` as an unreviewed direct-approval permission.

## Phase 2C — Employment Offer (Form 1062) plan

**Primary outcome:** HR can prepare, track, revise, and record an offer response with a clear history and useful reporting, while keeping the existing offer form and bilingual letter straightforward.

**Current implementation and corrections to proposal 03**

- The current form is a three-step bilingual offer form with eligible interview lookup, prefilled candidate name/position/interview number/requisition number, live letter preview, and print.
- Saving writes Complete. HR records the actual acceptance date and optional reason through an HR-only action; the service sets the offer Accepted, updates the linked requisition to Accepted, and records the audit change in one transaction. Accepted offers are read-only.
- Acceptance currently requires exactly one linked, approved, open requisition and prevents a second accepted offer for that requisition. This needs owner confirmation because requisitions support headcount.
- The report already has search/date filters, a status column, server paging/sorting, overview cards, CSV/PDF export, and bulk-delete handling. A status filter for the current `Incomplete`, `Complete`, and `Accepted` values is implemented through the existing list API. The form now uses the optional candidate-exclusion lookup to warn about prior offers without hiding candidates or blocking saves.
- Proposal 03 is stale where it says the current status is write-once Incomplete and that acceptance does not update the requisition.
- Legacy create and update screens map the two business-unit IDs to opposite FPP/IPP labels. The current React UI follows the create-screen mapping, but the owner must confirm the correct mapping before relying on the labels.

**Owner-approved direction**

Implement proposal 03 except the following explicit exclusions:

- Structured contract fields: contract type/duration, probation months, GOSI/WPS, gratuity, leave, and address.
- All AI features.
- The proposed candidate panel, status header/countdown, revision-diff screen, collapsible contract section, salary gauge, hand-off cards, and general accessibility redesign.

Keep the current form structure, bilingual letter, print layout, and HR acceptance action. Do not add an offer approval workflow or email delivery by assumption.

**Phase 0 — Offer discovery and owner decisions**

**How this serves the primary outcome:** This keeps the implementation aligned with the real offer process and avoids changing shared Oracle/CI3 behavior based on stale proposal text.

**Progress:** Source and legacy behavior have been reconciled, and the proposal/API documentation now distinguishes legacy `Incomplete` from revamp `Complete`/`Accepted` behavior. The provided CI3 source review found that legacy create writes `Incomplete`, update leaves `STATUS` unchanged, and the report reads all rows without filtering on status; the offer tables are referenced by one legacy PHP model. The read-only Oracle TEST schema check remains pending after repeated LOW and HIGH connection timeouts. No schema facts were inferred from those failed checks.

**What to do**

- Reconciled proposal 03 and the offer API README against current client/server source.
- Reviewed the legacy offer controller/model/create/edit views read-only. Create writes `Incomplete`; update does not change status; the legacy report does not filter by status.
- Read the Oracle TEST data dictionary for both offer tables and constraints. Do not read wallets or credentials; do not run DDL or DML.
- Verify the requisition salary band columns in TEST only after the existing requisition migration is approved/applied and its state is confirmed. The repository plan currently records that migration as pending G1.
- Resolve the owner decisions listed under Open questions below. Do not infer legal terms, public-link delivery, offer status ownership, or business-unit labels.

**Documentation references:** proposal 03 §§1–11; docs/specs/README_employment_offer_form.md §§1–12; server/src/modules/hr/recruitment/employment-offer/employmentOffer.service.js:198–266; server/src/modules/hr/recruitment/employment-offer/employmentOffer.repository.js:125–158, 443–468; client/src/features/hr/recruitment/employment-offer/OfferReportPage.jsx:27–63; docs/FEATURE-DELIVERY-WORKFLOW.md §3; docs/server/API-AND-DATABASE-CHANGE-WORKFLOW.md §§B1, B4–B6; docs/SECURITY-ESSENTIALS.md §§3–6.

**Verification checklist**

- Offer status, acceptance, requisition update, report, and legacy mappings match source.
- Oracle object and column definitions are verified rather than inferred.
- Candidate delivery and multiple-position behavior have owner decisions.
- No DDL, data write, or email is executed.

**Anti-patterns to avoid:** Do not infer column availability from proposed migrations; do not change BU labels before owner confirmation; do not equate Save with Sent; do not silently add a candidate master or make up status-transition rules.

**Phase 1 — Lifecycle, number, and version history**

**How this serves the primary outcome:** HR can tell a saved offer from an offer sent to a candidate and can identify which revision was accepted.

**What to implement after Phase 0 decisions and G1/G4 approval**

- Add the approved status lifecycle, accept-by date, sent/viewed/accepted timestamps, and decline/withdraw reasons with server-owned transitions and actor audit.
- Add a business-facing offer number and immutable versions for sent offers; preserve the exact bilingual terms and any approved salary-band snapshot for each version.
- Keep edits to unsent offers simple. A revision after send creates the next version; the accepted version is retained.
- Keep status controls within the existing form flow. Do not add the excluded status header, countdown, or revision-diff screen.
- Confirm a compatibility mapping for existing Complete, Accepted, and legacy Incomplete records before any data change.

**Documentation references:** current offer write/accept pattern in employmentOffer.service.js:198–300 and employmentOffer.repository.js:141–158; module guards in employmentOffer.routes.js:44–94; database change request and TEST-first workflow in docs/server/API-AND-DATABASE-CHANGE-WORKFLOW.md §B5.

**Verification checklist**

- New and revised offers follow only owner-approved transitions.
- A sent version cannot be overwritten; acceptance points to one retained version.
- Existing offer records remain readable and editable according to the approved compatibility mapping.
- Requisition status and audit behavior remain atomic with the existing acceptance action.

**Anti-patterns to avoid:** Do not use an unverified ATTRIBUTE column; do not add a generic workflow engine; do not permit client payloads to set status or audit fields; do not add a version-diff UI.

**Phase 2 — Candidate response and evidence**

**How this serves the primary outcome:** A candidate can respond to the correct offer version, and HR can retain the approved response evidence.

**What to implement after the delivery method and G1/G2 review**

- If approved, issue a single-use, expiring acceptance link that contains no candidate PII and supports the approved accept/decline actions.
- Add the approved evidence record/upload path only after storage, file limits, access, retention, and CI3 compatibility are confirmed.
- Do not send email in this phase unless the owner separately approves a delivery channel. The initial plan may generate a copyable link for HR to send outside the application.
- Keep the existing HR back-office acceptance action available for documented offline acceptance.

**Documentation references:** proposal 03 §§3–5; docs/FEATURE-DELIVERY-WORKFLOW.md approval gates G1/G2/G4; docs/SECURITY-ESSENTIALS.md §§3–6; existing authenticated offer routes in employmentOffer.routes.js:44–94.

**Verification checklist**

- A token is single-use, expires, cannot reveal offer data before validation, and cannot alter another offer.
- Candidate responses update the approved version and audit trail exactly once.
- Evidence access follows the approved permissions and retention rule.
- No email or public route is enabled before the specific security approval.

**Anti-patterns to avoid:** Do not put PII in URLs; do not bypass session/RBAC patterns outside the approved token endpoint; do not accept an unsigned or reusable token; do not attach documents without an approved storage path.

**Phase 3 — Salary and duplicate safeguards; report**

**How this serves the primary outcome:** HR can identify a repeat offer and see whether the proposed salary falls outside the approved requisition range.

**What to implement after Phase 0**

- Implemented a non-blocking duplicate-offer warning by comparing the existing candidate lookup with its `excludeOffered` result. It detects any prior offer regardless of status; candidates remain selectable and saving remains available while the detailed re-offer/version policy is pending.
- Add an advisory salary-band warning using the linked requisition's verified salaryMin/salaryMax. Do not block saving or require an override reason until HR approves that policy.
- Extend the current-status report filter with accept-by date, version, and source after lifecycle data is approved and available. Read source through the linked interview number; do not duplicate it in the offer row.
- Reuse existing CSV/PDF export. Prefer a small set of built-in report quick filters over a saved-view builder.

**Implemented slices:** The report filters current `Incomplete`, `Complete`, and `Accepted` statuses. The offer form warns when the selected interview already has an offer and reports when that check is unavailable. Lifecycle-specific filters remain pending Phase 1.

**Documentation references:** current candidate lookup in employmentOffer.repository.js:443–468; requisition salary range fields in requisition.repository.js:62–67, 101–102; OfferReportPage.jsx:27–63; InsightReport.jsx:350–370.

**Verification checklist**

- Duplicate warning is server-backed and does not hide a valid reoffer.
- Salary comparison uses only the approved requisition range and never invents missing bounds.
- Filter options and report columns match the API contract; exports include the supported filtered rows.

**Anti-patterns to avoid:** Do not query pending columns before migration verification; do not duplicate candidate source or requisition values without a snapshot requirement; do not create more export infrastructure.

**Phase 4 — Downstream onboarding decision**

**How this serves the primary outcome:** Accepted offers can reduce re-entry into orientation and probation only if HR wants those records created and their data mapping is clear.

**What to implement:** Keep the existing automatic requisition acceptance update. Do not create orientation/probation records silently while the requested hand-off cards are excluded. Revisit this only after the owner decides whether automatic draft creation is wanted and the existing destination APIs, permissions, required fields, and idempotency are verified.

**Documentation references:** proposal 03 §§5–7; current offer acceptance service; orientation and probation module specs and create routes, to be read before any approved hand-off work.

**Verification checklist**

- No duplicate requisition update is added.
- No onboarding record is created without an approved trigger and verified destination contract.

**Anti-patterns to avoid:** Do not create unrequested records in the background; do not assume offer acceptance supplies every required orientation/probation field.

**Open questions for the owner**

1. Confirm the authoritative mapping: ID 300000002689294 is FPP or IPP, and ID 300000002689307 is the other.
2. Can one requisition with headcount greater than one have multiple accepted offers? The current service allows one.
3. What are the offer-status owners and transitions; what accept-by SLA and extension rules apply?
4. May more than one offer be issued for the same interview? Are revisions immutable versions or separate offers?
5. Should acceptance links be copyable by HR for external delivery, emailed through an approved system, or deferred?
6. Are candidate contact/ID/Iqama/CV/evidence fields genuinely needed in this form, and what are their data source, access, retention, and consent rules? Recommendation: defer these fields until those rules and a candidate-record model exist.
7. Is the salary-band check advisory, advisory with a reason on override, or a hard block?
8. Is a Hiring Case ID approved as a real cross-module entity? The cross-cutting plan currently defers that model.
9. What system consumes structured benefit rows? Recommendation: retain the existing fixed bilingual benefit line until a payroll consumer and mapping are confirmed.
10. Should accepting an offer automatically create orientation/probation drafts? Recommendation: keep those flows manual while hand-off UI is excluded.

**Gates and scope boundary**

- G1: exact new columns/tables, indexes, data migration, acceptance evidence storage, and TEST execution require the specific approved database plan.
- G2: a public candidate-response route, token lifecycle, and any new personal-data handling require security/privacy review before implementation.
- G4: any change to the shared offer tables or status meanings requires CI3 compatibility review.
- No offer email, new approval workflow, contract-law fields, AI, excluded UI bundle, new dependency, or automatic onboarding draft creation is approved by this plan alone.

**Final phase — Verify the approved result**

**How this serves the primary outcome:** HR can trust offer states and reports without corrupting legacy data or creating unapproved records.

**Verification checklist**

- Confirm every implementation item has owner approval and meets its phase acceptance criteria.
- Confirm API/OpenAPI, client contract, state and legacy compatibility are aligned.
- Run backend and client checks plus focused tests; do not claim unexecuted checks.
- Review git status and diff; preserve unrelated interview/survey changes; do not commit or push without separate authorization.

## Phase 3 — Implement individually approved scope

**How this serves the primary goal:** Approved work reaches users in small, reviewable changes that preserve current recruitment and CI3 behavior.

**What to implement**

- Convert each approved proposal into a concrete scope with acceptance criteria and its dependencies before editing application code.
- Implement only that scope, following the current Controller → Service → Repository and existing client patterns when code is authorized.
- Stop at G1 database, G2 security/privacy, G3 shared architecture, or G4 CI3 coexistence gates until the required owner/architecture approval is explicit.

**Documentation references:** `docs/FEATURE-DELIVERY-WORKFLOW.md`, `docs/SECURITY-ESSENTIALS.md`, `docs/FORM-UX-QUALITY.md`, applicable `docs/server/` standards, and the approved module decision.

**Verification checklist:** Use the exact relevant project checks after implementation is authorized; review `git diff` and `git status`; report tests not run as “not executed.”

**Anti-patterns to avoid:** No unapproved DDL, workflow transitions, new permissions, shared-component behavior, external AI processing, commits, or branch/remote operations.

## Final phase — Verify the approved result

**How this serves the primary goal:** The recorded system state remains accurate, and users can trust that accepted changes work without disturbing existing flows.

**Verification checklist**

- Confirm the implementation matches the approved scope and its acceptance criteria.
- Confirm links and status tracking are current, existing worktree changes are preserved, and no secrets or unrelated files are included.
- Run only the project checks authorized for the task; state exact results and any checks not executed.

**Anti-patterns to avoid:** Do not claim success based on documentation alone when application behavior changed; do not expand the scope during final verification.

## Current review status

- **Recorded on `feat/hr-recruitment-modernization` as approved:** Requisition (Module 1) and interview (Module 2) modernization scope. Use as the source for a focused port; it does not approve copying the whole branch.
- **Current task authorization:** The owner directed implementation of Employment Offer proposal 03 except the three groups explicitly excluded. The current-status report filter and non-blocking prior-offer warning are implemented schema-free; lifecycle persistence remains pending the stated gates.
- **G1 / G4 status:** The new nullable columns and one-time Hiring Case ID backfill are required before this backend version can run against the table. The migration is prepared for review only; G1 approval to execute it is still pending, and TEST schema state was not checked. Confirm CI3 compatibility before applying a change to the shared requisition table because the CI3 source is not present in this repository.
- **Next step:** Resolve Phase 2C owner decisions and the exact G1/G2/G4 gates before lifecycle implementation. The Interview workflow-admin route identity/level remains a separate pending decision. Do not commit or push without separate authorization.
- **Candidate source:** Approved controlled choices are implemented on the existing Candidate tab and in the existing report. New assessments require a valid choice; blank legacy values remain compatible. ATTRIBUTE5 was empty across 501 TEST rows; no DDL or backfill.
- **Administrator workflow:** Existing Workflow Manager V2 intervention tools are retained. Owner-designated administrator/route level remains pending; no bypass is approved.
- **Explicitly excluded on the feature branch:** Nitaqat category values (until supplied by the owner), workflow/approval/email changes, and AI features.
- **Pending gate:** Requisition schema migration and its one-time Hiring Case ID backfill. Do not run either until G1 approval and the actual Oracle TEST schema state are confirmed.
- **Declined for the current scope:** Persistent candidate data in browser storage, shared document storage, and bulk actions.
- **Existing workflows:** Requisition → interview → offer; requisition, interview and Production Orientation submit to Workflow Manager V2 when each runtime live switch is enabled (not checked here); HR acceptance updates the requisition. Shared Services Orientation remains outside the V2 mapping; Probation now has module-specific V2 integration; Go Live remains blocked pending catalog, criteria and legacy single-engine verification.

- **Probation implementation status:** The minimum submit/resubmit, existing-status mapping and approval-history integration use no DDL or new permissions. PROBATION_EVALUATION is the suggested but unverified catalog code. See [the implementation plan](05-probation-evaluation-implementation-plan.md).
