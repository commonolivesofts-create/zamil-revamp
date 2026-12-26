# Workflow Manager V2 — User guide (start here)

V2 lets a trained business administrator give an existing form an approval route without writing SQL or asking a developer. These guides walk through the first form, **Personnel Requisition**, from start to finish, then show how further forms reuse the same work.

**Legacy workflow scope:** Employment Offer, Personal Status Change, Project Charter, Salary Certificate, Business Visa Letter, Tourist Visa Letter, and Warning Letter have no legacy approval workflow and are intentionally skipped. Business Visa Request has a legacy four-step approval flow; use Guide 21, and keep Go live off until the form is integrated. Orientation Training, Probation Evaluation, Performance Appraisal, Employee Reward Nomination, Transfer Request, Share an Idea, and Employee Clearance also have legacy approval flows; confirm each guide's integration and routing requirements before Go live. Sick Leave remains in the legacy CI3 workflow; the Revamp form and its V2 setup guide were removed, and this change does not alter CI3.

**Reports checked:** Employee Report (`Contractor::employee_report`, including the EBS version) and Survey Report (`Survey::survey_report` / `Survey::report`) are read/reporting views. Neither has an approval route or workflow-engine submission, so no V2 workflow guide applies.

| # | Guide | You will |
|---|---|---|
| 1 | [Register a form](01-REGISTER-A-FORM.md) | Tell V2 the form exists. |
| 2 | [Map a form's data](02-MAP-FORM-DATA.md) | Connect V2 to the form's Oracle record (read-only). |
| 3 | [Design a workflow](03-DESIGN-A-WORKFLOW.md) | Build the approval route, approve levels, **paths** and ready-to-use **email formats**; then share it between forms. |
| 4 | [Emails and approvers](04-EMAILS-AND-APPROVERS.md) | Check who approves, and write the email templates. |
| 5 | [Delegations](05-DELEGATIONS.md) | Name a substitute while someone is away. |
| 6 | [Simulate and publish](06-SIMULATE-AND-PUBLISH.md) | See exactly what a request would do, then publish. |
| 7 | [Onboard another form](07-ONBOARD-ANOTHER-FORM.md) | Reuse a workflow for the next form, using the [form setup sheet](FORM-SETUP-SHEET.md). |
| 8 | [Integrate a form](08-FORM-INTEGRATION.md) | *(form development teams)* Connect the form's submit button and status to V2. |
| 9 | [Approve requests](09-APPROVE-REQUESTS.md) | *(approvers and requesters)* Use *My approvals* to decide and follow requests. |
| 10 | [Monitoring, emails, reminders and problems](10-EMAILS-REMINDERS-AND-PROBLEMS.md) | *(administrators)* Watch every request, export, retry emails, run or schedule reminders, close runtime problems. |
| 11 | [Email strategy and reuse](11-EMAIL-STRATEGY-AND-REUSE.md) | Decide when one template serves all forms, when a form needs its own, and when a workflow can really be shared — with findings from the legacy recruitment forms. |
| 12 | [Interview Assessment workflow](12-INTERVIEW-ASSESSMENT-WORKFLOW.md) | Reproduce the legacy two-level interview approval in V2 — click-by-click, field mapping and ready email formats. |
| 13 | [Orientation Training workflow](13-ORIENTATION-TRAINING-WORKFLOW.md) | Configure the two-step legacy New Hire Training approval, with its unresolved second approver lookup called out. |
| 14 | [Probation Evaluation workflow](14-PROBATION-EVALUATION-WORKFLOW.md) | Configure the two-step probation approval and keep the evaluation score separate from approval status. |
| 15 | [Performance Appraisal workflow](15-PERFORMANCE-APPRAISAL-WORKFLOW.md) | Configure the legacy three-step annual appraisal route and verify the saved per-record recipient identities. |
| 16 | [Employee Reward Nomination workflow](16-REWARD-NOMINATION-WORKFLOW.md) | Configure the manager and final approver route; verify the legacy hard-coded final approver before publishing. |
| 17 | [Transfer Request workflow](17-TRANSFER-REQUEST-WORKFLOW.md) | Configure the destination-department route and replace the legacy hard-coded department heads with HR-confirmed approvers. |
| 19 | [Share an Idea workflow](19-SHARE-AN-IDEA-WORKFLOW.md) | Configure the employee → manager → manager's manager chain and verify the legacy final approver. |
| 20 | [Employee Clearance workflow](20-EMPLOYEE-CLEARANCE-WORKFLOW.md) | Configure the parallel section sign-offs and final HR approver, and accept that V2 waits for every sign-off. |
| 21 | [Business Visa Request workflow](21-BUSINESS-VISA-REQUEST-WORKFLOW.md) | Configure the legacy four-step requester-manager, DGM, GM, and HR route; verify the hard-coded approvers and complete form integration before Go live. |
| 22 | [Training Request mapping and workflow](22-TRAINING-REQUEST-WORKFLOW.md) | Map the Training Hub request and reproduce its trainee’s direct manager → Training Hub HR Lead route, with waitlist and cutover checks. |
| 23 | [Expense Claim mapping and workflow](23-EXPENSE-CLAIM-WORKFLOW.md) | Expense Hub claims: line managers → Finance Manager → Accountant (audit), set up by a script. |
| 24 | [Material Disposal Form workflow](24-MATERIAL-DISPOSAL-WORKFLOW.md) | Reproduce the CI3 MDF route (direct manager → QHSE except sell/dispose → DGM → senior accountant → finance manager → general manager); TEST set-up, not live. |
| 25 | [Material Recycle (Re-grind) Form workflow](25-MATERIAL-RECYCLE-WORKFLOW.md) | CI3 recycle (sof) path on the shared MDF tables: all six levels, QHSE always included; TEST set-up, not live (RBAC resource pending). |
| 26 | [Overtime Requisition Slip workflow](26-OVERTIME-REQUISITION-WORKFLOW.md) | CI3 OTR route: department approver (else direct manager) → manager's manager → HR and Administration manager; TEST set-up, not live (RBAC resource pending). |
| 27 | [Quality & Technical workflows](27-QUALITY-TECHNICAL-WORKFLOWS.md) | Configure the Tool Trial, Trial and Validation routes, with the consumption check and the old approver lists. |

> **What V2 does today.** Configuration is complete, **submission** works (E1), and approvers decide in **My approvals** (E2) through every level to the final status. Delegations apply to new tasks, and tasks can be forwarded or reassigned (E3). Approvers can ask for information, and FYI items can be marked as read (E4). Workflow emails are sent with every step, with reminders, escalation and a retry page (E5). Returned requests continue after correction, requests can be cancelled, and administrators monitor and export every request (E6). The acceptance kit follows (E7). **Publishing a workflow never changes how a form is approved** — only a form that its team has integrated and an administrator has switched on (*Go live*) runs on V2.

## Before you start (one time, by an application administrator)

1. **Switch the screens on.** In the client environment set `VITE_FEATURE_WORKFLOW_MANAGER_V2=true` and rebuild. Without it the *Workflow Manager V2* menu is hidden.
2. **Register the permissions** (TEST first, then each environment):
   - From `server/`, preview the change: `node --env-file-if-exists=.env ./scripts/rbac-register.js --target=TEST --module=WORKFLOW_MANAGER_V2`.
   - Apply it from an interactive terminal: add `--apply --fingerprint=<fingerprint shown by the preview>`.
3. **Grant roles** in *Security Administration → Roles*. A suggested split:

   | Role (suggested) | Permissions on `WORKFLOW_MANAGER_V2` |
   |---|---|
   | Workflow administrator | `OVERVIEW:VIEW`, `FORMS:*`, `MAPPINGS:*`, `WORKFLOWS:*`, `TEMPLATES:*`, `FORM_RUNTIME:*`, `DELEGATION_ADMIN:*` |
   | Every employee who approves | `MY_DELEGATIONS:VIEW`, `MY_DELEGATIONS:CREATE`, `MY_DELEGATIONS:REVOKE` |
   | HR / delegation administrators | `DELEGATION_ADMIN:*` |

   Publishing is direct (no reviewer/checker step): whoever may update a template or workflow also publishes it. Published versions never change; use **New version** to edit.

## The first form, end to end: Personnel Requisition

The setup trail shows five steps and follows you across the flow, carrying `?forForm=<formId>` so context is never lost.

| Step | Where | What to do | Done when |
|---|---|---|---|
| 1 | Forms → Register form | Code `PERSONNEL_REQUISITION`, module Human Resources, events Submit (+ Resubmit). [Guide 1](01-REGISTER-A-FORM.md) | The form is registered. |
| 2 | Form → Data mapping | Record `XXZPI_PER_REQUISITIONS_ALL`, key `REQUISITION_ID` (confirm it — the table has no enforced key), requester and supervisor links, business fields, status values `Draft / Inprocess / Approved / Rejected`. [Guide 2](02-MAP-FORM-DATA.md) | **Publish mapping**. |
| 3 | Emails → Email templates | At least *Task assigned* and *Request approved*; optionally *Rejected*. Preview, *Send a test to me*, publish. [Guide 4](04-EMAILS-AND-APPROVERS.md) | Templates show a published version (optional — you can skip). |
| 4 | Workflows → New workflow | *Personal requisition approval*, **No paths**. Add four levels in the graph (direct supervisor, supervisor's supervisor, 2280, 1190), choose actions and emails, **simulate** real records, then **Publish** from the header. [Guide 3](03-DESIGN-A-WORKFLOW.md), [Guide 6](06-SIMULATE-AND-PUBLISH.md) | Version 1 **Published**; the form shows **Workflow published**. |
| 5 | Form → Go live | Confirm the form is connected (code handler or valid generic connection) and no other engine handles it, then switch it on. | Trail shows **Go live** done; new submissions use V2. |

### Problems you will meet on TEST, and what they mean

| Shown | Meaning | Who fixes it |
|---|---|---|
| *TEST, APPROVER (1190) has no active application account* | The HR manager could not act; requests would stop at the last level. | Security Administration: provision the account — or change the level. |
| *Approver list … "DIRECT MGR" identifies no current employee* | Old lookup lists contain placeholders, not people. | Use *Supervisor chain* instead of that list, or clean the list. |
| *Matched as text* (mapping note) | `REQUESTED_BY` is a number, employee numbers are text; they are compared as text. | Nobody — information only. |
| *Skipped — same approver as the previous level* | 2280 is also the supervisor's supervisor for many requesters; as in the legacy system, he approves once. | Nobody — intended. |

## Who does what, day to day

- **Administrators** change drafts and publish directly. Published versions never change; *New version from this* starts the next change.
- Before publishing, read the **Checks**, run a **Simulation**, and confirm every level resolves to a real person.
- Publishing a new version retires the old one; requests already running keep their version.
- **Everyone who approves** keeps *My delegations* up to date before leave.
