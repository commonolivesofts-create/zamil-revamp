# Probation Evaluation — Minimal Workflow Integration Plan

## Primary goal

An HR user can submit a complete Probation Evaluation for its own approval route, see where it is waiting, and review its approval history while the existing evaluation form and score remain unchanged.

## Scope

Implement Probation’s own Workflow Manager V2 submit/resubmit integration, existing-status mapping, and approval history. Preserve the five form types, 20 criteria, current score bands, record access, and edit rules. No new business-table columns or permissions.

Defer structured employment outcomes, multi-checkpoint reviews, goals, signatures, attachments, reminders, dashboard KPIs, AI, and Offer/Orientation handoffs. V2 Go Live remains a separate operational gate until the exact catalog code, published mapping/workflow, approver configuration, criteria, and legacy-engine bypass are confirmed.

## Phase 0 — Documentation discovery

**How this serves the primary goal:** It fixes the integration contract and catches differences between the written proposal and the current module before code is changed.

### Sources and findings

- `docs/improvements/05-probation-evaluation.md`: the proposed P0 combines workflow with new status fields, review/goal child tables, signatures, legal rules, and cross-module handoffs. Those additions are not needed for this goal.
- `docs/workflow-manager-v2/guides/08-FORM-INTEGRATION.md`: V2 form handlers provide `canView(connection, { userId, recordKey })` and `applyStatus(connection, { recordKey, status, actorUserId, cycleNo })`. Runtime methods are `isLive(connection, formCode)`, `timeline(connection, { formCode, recordKey })`, `submit(connection, { formCode, eventCode, recordKey, actorUserId })`, and post-commit `sendQueued(result)`.
- `docs/workflow-manager-v2/guides/14-PROBATION-EVALUATION-WORKFLOW.md`: Probation’s own legacy route is two levels: the preparer/requester’s direct manager, then the configured `XX_PROBATION_WF` sequence/code 2 approver. The guide suggests `PROBATION_EVALUATION`, but says to reuse an existing catalog code. This catalog value was not verified: read-only TEST access timed out on both LOW and HIGH.
- `server/src/modules/hr/recruitment/orientation-training/` and `personnel-requisition/`: established examples for status handlers, runtime-gated submit/resubmit, history, and post-commit email dispatch. Copy the integration contract, not their status/approver rules.
- Current Probation client/service/routes: no submit action or endpoint exists. Saved-record updates enforce complete ratings, Comments, and Suggestion; they do not start approval.
- Current criteria source: `probationEvaluation.repository.js` uses a shared standard PAF criteria fallback when it has no saved set for a form type. `docs/testing/probation-legacy-comparison.md` (2026-11-03) instead says four form types have no criteria and would return 422. HR must confirm criteria are correct for each type before Go Live.
- Employment Offer currently stores its probation clause as text; it does not provide a numeric probation-month value or create a Probation draft. Orientation completion tracking is not implemented. Neither is a safe handoff dependency for this scope.

### Allowed APIs and patterns

- Runtime methods and handler signatures listed above from V2 Guide 8.
- Existing `write('UPDATE')` route helper for authentication, CSRF, permission, and Joi validation.
- Existing Probation `REQUEST_STATUS` values: `DRAFT`, `INPROCESS`, `APPROVED`, `REJECTED`.
- Existing registration extension points in `server/src/routes/registrars/workflow.routes.js` and runtime injection in `server/src/modules/hr/recruitment/recruitment.routes.js`.
- Existing client `createProbationService`, `apiClient`, `RecruitmentShell`, and approval history display pattern from Orientation.

### Anti-patterns and gates

- Do not infer the existing V2 form code or level-two approver from a permission code or a different recruitment form. Do not switch V2 live until catalog and routing are confirmed.
- Do not equate the Acceptable/Not Acceptable score band with approval outcome or employment disposition.
- Do not add a second header status vocabulary or schema columns for this phase.
- Do not route using the evaluated employee’s manager, copy another module’s approver chain, or reproduce the legacy hard-coded fallback.
- G1: no database DDL or writes in this phase. Any structured employment decision storage is a separate G1 request.
- G4: V2 Go Live requires confirmation that the legacy `EPRBF` path is bypassed for the same event. Do not change CI3 or activate V2 in this implementation.

## Phase 1 — Backend V2 integration

**How this serves the primary goal:** It lets an eligible, complete evaluation enter the correct approval route and makes V2 outcomes visible through the existing status field.

- Add a Probation form handler with record-level `canView` access consistent with current Probation ownership, HR, department, and VIEW rules; add approval-participant access under the same VIEW permission.
- Map V2 outcomes to existing Probation statuses, keeping Returned and Cancelled records editable without adding new header statuses.
- Inject the existing runtime into the Probation service and register the handler through the established recruitment/workflow registrars.
- Add `POST /api/v1/hr/probation-evaluations/:headerId/submit`: allow the creator/preparer or HR, require a saved eligible status, validate all saved ratings/comments/suggestion, start `SUBMIT`, resume a Returned cycle, or start `RESUBMIT` after V2 rejection. Send queued mail after transaction commit.
- Add approval cycle data to record details. Keep normal save/update rules intact.

**Documentation references:** V2 Guide 8 §§1–3; Probation Guide 14 §§2–4; `orientationTraining.workflow.js`, `orientationTraining.service.js`, `requisition.workflow.js`, and `requisition.service.js`.

**Verification:** focused service/API checks for Draft submit, V2 rejection resubmit, Returned cycle resume, status mapping, unauthorized submit, non-live workflow, and approval-participant VIEW access.

**Anti-pattern guards:** no DDL, no guessed table/column, no new permission, no legacy fallback, no score-based routing, no V2 activation.

## Phase 2 — Probation user interface and API contract

**How this serves the primary goal:** It gives the requester one clear submit action and a read-only view of approval progress without expanding the evaluation form.

- Add a Submit for Approval / Resubmit for Approval action to the existing Probation toolbar for saved eligible records, with validation and duplicate-submit protection.
- Add a compact approval cycle/history section to the existing record detail/report view, reusing the current V2 display pattern.
- Extend the Probation response reader, OpenAPI operation/schema, and API route manifest for the submit and approval details.

**Documentation references:** V2 Guide 8 §3; Orientation `OrientationPage.jsx`, `OrientationReportPage.jsx`, and `createOrientationService`; current Probation `ProbationPage.jsx` and `ProbationReportPage.jsx`.

**Verification:** client validation/service checks and review of disabled, loading, success, error, Returned, Rejected, and in-approval states.

**Anti-pattern guards:** no new wizard step, dashboard, general redesign, extra status vocabulary, or frontend-only authorization.

## Phase 3 — Verification and handoff

**How this serves the primary goal:** It proves the integration is documented, protected, and safe to configure without claiming a workflow is live before TEST acceptance.

- Update the Probation proposal, V2 guide, comparison/handoff notes to reflect current implementation, the criteria fallback discrepancy, and the unverified catalog/approver state.
- Run focused server/client tests, changed-file lint/format checks, OpenAPI parsing, and `git diff --check`; do not write to Oracle.
- Record that V2 Go Live still requires catalog/mapping/workflow and approver verification, HR criteria confirmation, and G4 single-engine approval.

**Documentation references:** `docs/FEATURE-DELIVERY-WORKFLOW.md` §§3, 8–11; `docs/server/API-AND-DATABASE-CHANGE-WORKFLOW.md` §§A1–A2 and B4–B6.

**Verification:** test results and final file/diff review are recorded accurately; no claim of end-to-end TEST acceptance or Go Live unless it was performed and approved.

**Anti-pattern guards:** no push, no Go Live, no DDL, and no invented confirmation of Oracle or CI3 behavior.

## Implementation status — 2026-12-08

- Implemented the module-specific V2 handler, status mapping, requester/HR submit guard, saved-form
  completeness check, submit/resubmit endpoint, approval-cycle response, UI action, and history view.
- Updated OpenAPI, the existing API route manifest, the Probation proposal, the historical
  comparison note, the feature handoff, and Guide 14.
- No DDL or Oracle writes were made, and V2 was not activated. Focused tests, lint, build, and
  browser verification were not run.
- Go Live is still blocked pending TEST access, exact catalog/mapping/approver verification, HR
  confirmation of the criteria fallback, and owner approval of the legacy `EPRBF` bypass.
