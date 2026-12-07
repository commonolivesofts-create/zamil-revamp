# HR Recruitment Improvement Plan

## Primary goal

Keep the recruitment documentation and workflows accurate, easy to use, and safe to extend. Implement only evidence-backed improvements that the owner approves, one module at a time.

## Phase 0 — Documentation discovery

**How this serves the primary goal:** Establish the current forms, hand-offs, workflow dependencies, and repository gates before changing plans or code.

**Sources and verified baseline**

- `docs/client/features/hr-recruitment.md` describes the five forms and current API flows, but its requisition and interview workflow notes are stale. Current source has Workflow Manager V2 submit/resubmit and approval-timeline integrations for both forms. Their services check the runtime live switch; its current environment value was not checked. Requisition-to-interview and interview-to-offer hand-offs exist. HR records offer acceptance through a separate action that updates the linked requisition. Orientation and probation remain separate forms with pending-workflow notices.
- `docs/testing/hrms-recruitment-audit.md` reports missing report filters and sorting, but current requisition-report source contradicts that finding: its filters and sortable columns are passed through the shared report component. Treat the audit finding as stale for requisitions and verify remaining reports before recommending changes. The audit also reports that no recruitment form uses local or session storage.
- `server/src/modules/hr/recruitment/employment-offer/employmentOffer.routes.js` and `employmentOffer.service.js` define the HR acceptance action. There is no current offer-expiry or candidate-token acceptance flow in the recruitment implementation.
- V2 configuration guides do not prove that a workflow is live. Source confirms requisition and interview handlers and submit integration; this review did not check their live configuration. The orientation and probation guides explicitly identify missing form integration.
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
- **Current task authorization:** The user instructed us to start the first recruitment implementation. The focused requisition port is now prepared in the current feature paths. No Oracle SQL has been executed.
- **G1 / G4 status:** The new nullable columns and one-time Hiring Case ID backfill are required before this backend version can run against the table. The migration is prepared for review only; G1 approval to execute it is still pending, and TEST schema state was not checked. Confirm CI3 compatibility before applying a change to the shared requisition table because the CI3 source is not present in this repository.
- **Next step:** Review the focused requisition diff and migration, then confirm the TEST schema state and CI3 compatibility before scheduling any database application. Do not execute the migration from this workspace.
- **Candidate source:** Review as a minimal field in file 02; no storage choice or field values approved yet.
- **Explicitly excluded on the feature branch:** Nitaqat category values (until supplied by the owner), workflow/approval/email changes, and AI features.
- **Pending gate:** Requisition schema migration and its one-time Hiring Case ID backfill. Do not run either until G1 approval and the actual Oracle TEST schema state are confirmed.
- **Declined for the current scope:** Persistent candidate data in browser storage, shared document storage, and bulk actions.
- **Existing workflows:** Requisition → interview → offer; requisition and interview submit to Workflow Manager V2 when their runtime live switch is enabled (not checked here); HR acceptance updates the requisition. Orientation and probation remain separate, with no form integration established by their V2 guides.
