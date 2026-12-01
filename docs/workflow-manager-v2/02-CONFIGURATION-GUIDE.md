# Workflow Manager V2 — Simple Configuration Guide

## Who should use this guide?
Form owners explain the process; technical staff verify the data integration once; workflow configurators design the approval rules; an independent reviewer/publisher checks the configuration. Employees and managers use the action portal after runtime enablement.

## Start with a business questionnaire
| Question | Example answer (illustrative) |
|---|---|
| Which form? | Orientation Training |
| When does approval start? | Submit |
| Which record identifies it? | Verified form record key |
| Where is the data? | Approved header, details and employee lookup |
| What decides the route? | Division |
| Who approves? | Direct manager, then HR |
| Who needs information only? | Training coordinator |
| What actions are allowed? | Approve, reject, RFI, forward according to policy |
| What is the expected response time? | Two business days (example only) |
| What must happen at completion? | Form-owned approved/rejected status and requester email |

## Setup sequence
1. Register the existing form once with verified code, name, owner, route and trigger.
2. Register approved data sources and map the main record, record key, related records, organization, requester, manager, status and form link. Select the data needed for business rules and emails; do not classify fields by privacy level.
3. Preview a sample record; check actual values, relationships and statuses. Stop on missing/ambiguous mapping.
4. Create a workflow draft for that form/event. Select Standard for a simple sequential workflow, Advanced only for branching or parallel approvals.
5. Define routing conditions using business values and choose a clear default/exception route.
6. Add levels in order. Select fixed person, role, manager or approved resolver; add FYI separately. Set ALL/ANY/QUORUM if parallel, actions, comments, RFI recipient rules and SLA as needed.
7. Choose or create email templates, recipients and mapped placeholders. Preview and use controlled test-send if authorized.
8. Simulate all branches and failure cases; correct errors. Submit for independent review, obtain approval and publish.
9. Enable execution only after verified form integration, ownership approval and UAT. Publishing alone does not activate the engine.
10. Monitor real requests and revise by creating new versions, not editing published versions.

## Worked example: Orientation Training
One form with Production and Shared Services routes. Candidate source identities from earlier discussions: NHT_PROD_HEADER, NHT_PROD_LINES, NHT_SS_HEADER, NHT_SS_LINES. Verify actual Oracle object names, join keys and discriminator before implementation; these identities are not a confirmed mapping contract.

| Setting | Path A (example only) | Path B (example only) |
|---|---|---|
| Condition | Division = Production | Division = Shared Services |
| Level 1 | Production manager | Shared Services manager |
| Level 2 | HR reviewer | HR reviewer |
| FYI | Training coordinator | Training coordinator |
| Outcome | Form-owned status update | Form-owned status update |

Do not assume the real hierarchy above. Ask the form owner to confirm it. Use a unique source discriminator plus record key if source keys can overlap. No matching route must produce a clear exception unless an approved default applies.

## Approval types in plain English
Sequential: manager then HR. Parallel ALL: both must approve. ANY: one qualifying approval is enough. QUORUM: a defined number must approve. Conditional: select the path from the form data. Dynamic: find the approver from employee/organization data at the appropriate stage. FYI: information only.

## Example runtime journey
Employee submits → eligible manager sees task → manager asks HR for missing information → approval stays pending, all approvals/rejections blocked for that request → HR replies through answer-only task → same manager resumes → required levels finish → original form updated → requester notified → full history remains.

Forward/reassign transfer the same pending task; delegation is a future-task substitute rule. Return for Correction is not RFI. Rejected resubmission starts a new linked cycle if allowed. FYI never blocks progression.

## Per-form onboarding checklist
- [ ] Form owner confirmed real business process and statuses.
- [ ] Source mapping and record identity verified.
- [ ] Record scope and eligible approvers verified.
- [ ] Routes, decisions, FYI, comments, RFI and parallel rules checked.
- [ ] Templates and recipients previewed.
- [ ] Simulation passed and independent review completed.
- [ ] Runtime ownership and cutover approved; no competing engine.
- [ ] End-to-end UAT and guide verified against live screens.
