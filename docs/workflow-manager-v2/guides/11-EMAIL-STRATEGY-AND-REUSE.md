# Guide 11 — Email strategy: one template or one per form, and when to reuse a workflow

**Audience:** administrators setting up several forms, especially recruitment forms.
**Related:** [Guide 3](03-DESIGN-A-WORKFLOW.md) (build a workflow + ready email formats), [Guide 4](04-EMAILS-AND-APPROVERS.md) (templates), [Guide 7](07-ONBOARD-ANOTHER-FORM.md) (share a workflow).

## The short answer

- **A template can be shared by several forms.** In V2 you pick a published template per *event* in each workflow's **Emails** step. The same template code can be selected in many workflows.
- **Use shared templates for the common shell** (request, requester, level, action, link). **Use form-specific templates only where the approver needs form-specific detail.**
- **A shared workflow is only safe when the approval chains are genuinely the same.** Different chains need different workflows — use **Copy to a new workflow**.

## 1. How V2 decides if a template fits a workflow

A template has an **event** (Task assigned, Approved, Rejected, Reminder, FYI, …) and a subject/body with placeholders.

**Common placeholders — safe for every form:**
`{{form.name}}`, `{{form.code}}`, `{{request.reference}}`, `{{request.status}}`, `{{request.submittedAt}}`, `{{requester.name}}`, `{{requester.number}}`, `{{level.name}}`, `{{task.assignee}}`, `{{task.dueAt}}`, `{{action.name}}`, `{{action.actor}}`, `{{action.comment}}`, `{{link.task}}`, `{{link.form}}`, `{{lines}}`.

**Field placeholders — tied to your workflow fields:** `{{field.division}}`, `{{field.amount}}`, etc. The workflow must actually have that field, and every form sharing the workflow must map it. The **Checks** report an error when a template uses a field the workflow does not have.

**Rule of thumb:** if a placeholder would be blank or wrong for one of the forms, don't put it in a shared template. Use `{{lines}}` for a form-specific detail block, or make a second template for that form.

**Naming:** name a template after the form it belongs to, e.g. `Personal requisition - task assigned` / `PR_TASK_ASSIGNED`; name genuinely shared templates `Workflow - task assigned (shared)` / `WF_TASK_ASSIGNED`. The prefix (`PR_`, `IV_`, `WF_`) makes ownership obvious. Codes are permanent, so choose the prefix before publishing.

## 2. What the legacy recruitment forms actually did

Read-only analysis of `C:\xampp\htdocs\zpil_codebase` (root + `pmform_codebase`). V2 setup recipes are in [Orientation Training](13-ORIENTATION-TRAINING-WORKFLOW.md) and [Probation Evaluation](14-PROBATION-EVALUATION-WORKFLOW.md). They are configuration proposals; the revamp forms do not currently start these workflows.

| Form | Approval chain | Implemented by |
|---|---|---|
| Personnel Requisition | Direct supervisor → supervisor's supervisor → employee **2280** → employee **1190** (duplicate skipped) | `controllers/REQ_Flow.php`, chain built in `models/Requisition_model.php:797-845` (`XX_REQ_WF_REC`) |
| Interview Assessment | **The requisition's requester** → **TEST, APPROVER (fixed)**; always 2 steps | `controllers/INV_Flow.php:33,123-125`; first approver from `Interview_model.php:98-105` |
| Employment Offer | **No workflow** — save/print only, fixed signature lines; skip workflow setup | `controllers/Emp_offer.php`; `docs/handoffs/FEATURE-EMPLOYMENT-OFFER.md` |
| Orientation / NHT | Form creator's direct manager → configured sequence-2 recipient from `XX_NHT_WF_REC` | `controllers/NHT_Flow.php:33,112`; `Newhiretrain.php:131-394` |
| Probation (PAF) | Requester's/preparer's direct manager → configured sequence-2 recipient from `XX_PROBATION_WF` | `pmform_codebase/controllers/ProbationFlow.php:66,86-88,298,373` |
| Employee Clearance | **9 parallel approvers** notified at once (fan-out, not a chain) | `controllers/EMP_CLSFlow.php:1014`; lookup `XXZP_CLEARANCE_FORM_LOOKUP` |

**What is shared:** the generic engine (`Workflow_model::callXXPHP_WORKFLOW`), Zmailer action links, delegation and RFI rules, and the *shape* of the email shell. **What is not shared:** the chains themselves. The only real hand-off is **Requisition → Interview**, where interview step 1 is the requisition's requester (`Interview.php:145-147,177`). A shared employee number (1190 / SAAD AL ESSA) appears in several forms, but that is a reused identity, not a reusable chain.

**Emails:** every controller embeds a near-identical HTML email (~80% the same: header, From/To/Sent On, "Requested By", action links, notification history). Only a 4–8 row details block and the subject wording differ:
- Requisition: `JOB_ID`, `JOB_NAME`, `DEPT_NAME`, `REPLACEMENT_FOR` (`REQ_Flow.php:698-722`).
- Interview: `CANDIDATE_NAME`, `POSITION_NAME`, `ATTRIBUTE4` (requisition no.), `INT_NO`, `INTERVIEW_DATE` (`INV_Flow.php:232-270`).
- NHT: `EMPLOYEE_NAME`, `DIVISION`, `ORIENTATION_DURATION_FROM/TO`, `STARTING_DATE` (`NHT_Flow.php:245-269`).
- Probation: `EMP_NAME`, `EMP_NUMBER`, `DEPARTMENT`, `JOB_T`, `TOTAL_RATING` (`ProbationFlow.php:187-223`).
- Clearance: `REFERENCE_NO`, `EMP_NO`, `EMP_NAME`, `DEPARTMENT` (`EMP_CLSFlow.php:278-305`).

Copying the whole HTML shell into each controller produced real defects: a probation email headed "Expense Claim Form" (`ProbationFlow.php:465`), a duplicate interview heading, and interview scores never being emailed even though they are loaded. **Do not reproduce that pattern in V2.**

## 3. Decision table

| Situation | Workflow | Templates |
|---|---|---|
| Same approval chain, same workflow fields (e.g. two requisition-like forms) | **One workflow**, add both forms in the Form step | One shared template per event, using common placeholders |
| Same chain, different fields shown to approvers | **One workflow** with those fields bound for every form | Shared shell template + one form-specific template using `{{field.…}}` / `{{lines}}` |
| Different chain or different number of levels (requisition vs interview vs NHT) | **Separate workflows** — use **Copy to a new workflow** | Share the common templates; give each workflow its own detail template where needed |
| Parallel approvers instead of a chain (clearance) | Separate workflow with one level containing all approvers, mode **Everyone must approve** | Shared shell + clearance-specific detail template |

## 4. Recommended recruitment setup in V2

1. **Personal requisition workflow** — keep the four levels from [Guide 3](03-DESIGN-A-WORKFLOW.md). Use **No paths**.
2. **Interview workflow** — separate workflow (2 levels). Level 1 is the requisition's requester: bind a workflow field to the requisition/requester value from the interview form and use **Employee from field**. Level 2 is the fixed HR approver. Do **not** reuse the requisition workflow: the chain is different.
3. **Orientation / probation** — separate workflows; follow Guides 13 and 14. Verify each live sequence-2 recipient before publishing.
4. **Employment Offer** — skip workflow setup. The legacy form saves and prints the offer and has no approval workflow. Create one only if the business process changes and approval is explicitly required.
5. **Templates** — create one published set for the common events (Task assigned, Approved, Rejected, Reminder, FYI) using only common placeholders; select the same set in each workflow's Emails step. Add a short form-specific template only when approvers need those 4–8 detail fields. Use the formats in Guide 3 as the starting text.

## 5. How to check your choice before publishing

- Open **Emails** in each workflow: confirm every required event has a published template; a template marked *not published yet* sends nothing.
- Run **Checks**: a `{{field.…}}` placeholder the workflow lacks is an error, not a note.
- Use **Test and publish → Who would approve?** with a real record for each form sharing the workflow. Confirm the people and levels are right for *that* form.
- Use **Send a test to me** on each template to check the wording. A shared template must read naturally with every form name — keep it generic (`{{form.name}}`, not "this requisition").
- Requests pin the template version that was published when they started. Publishing a new template version does not rewrite historical notifications.

## 6. Common mistakes

- **One workflow for every recruitment form** — the chains are not the same; checks or simulations will show wrong approvers.
- **One completely generic email** with no detail block — approvers lose the only form context they get.
- **Copying a template for every form** — this is what produced the legacy copy-paste bugs; share the shell instead.
- **Using `{{field.*}}` in a shared template** — fails for a form that does not bind that field.
- **Assuming a shared employee number means a shared workflow** — it does not; 1190 / SAAD AL ESSA appears in several unrelated chains.
