# Workflow Manager V2 — User guide (start here)

V2 lets a trained business administrator give an existing form an approval route without writing SQL or asking a developer. These guides walk through the first form, **Personnel Requisition**, from start to finish, then show how further forms reuse the same work.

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

> **What V2 does today.** Configuration is complete, **submission** works (E1), and approvers decide in **My approvals** (E2) through every level to the final status. Delegations apply to new tasks, and tasks can be forwarded or reassigned (E3). Approvers can ask for information, and FYI items can be marked as read (E4). Workflow emails are sent with every step, with reminders, escalation and a retry page (E5). Returned requests continue after correction, requests can be cancelled, and administrators monitor and export every request (E6). The acceptance kit follows (E7). **Publishing a workflow never changes how a form is approved** — only a form that its team has integrated and an administrator has switched on (*Go live*) runs on V2.

## Before you start (one time, by an application administrator)

1. **Switch the screens on.** In the client environment set `VITE_FEATURE_WORKFLOW_MANAGER_V2=true` and rebuild. Without it the *Workflow Manager V2* menu is hidden.
2. **Register the permissions** (TEST first, then each environment):
   - From `server/`, preview the change: `node --env-file-if-exists=.env ./scripts/rbac-register.js --target=TEST --module=WORKFLOW_MANAGER_V2`.
   - Apply it from an interactive terminal: add `--apply --fingerprint=<fingerprint shown by the preview>`.
3. **Grant roles** in *Security Administration → Roles*. A suggested split (separation of duties):

   | Role (suggested) | Permissions on `WORKFLOW_MANAGER_V2` |
   |---|---|
   | Workflow administrator (maker) | `OVERVIEW:VIEW`, `FORMS:*`, `MAPPINGS:*`, `WORKFLOWS:*`, `TEMPLATES:*`, `PUBLICATION:SUBMIT` |
   | Workflow reviewer (checker) | `OVERVIEW:VIEW`, the `VIEW` actions above, `PUBLICATION:APPROVE`, `PUBLICATION:REJECT` |
   | Workflow publisher | the `VIEW` actions, `PUBLICATION:RELEASE`, `PUBLICATION:CLOSE`, `FORM_RUNTIME:*` |
   | Every employee who approves | `MY_DELEGATIONS:VIEW`, `MY_DELEGATIONS:CREATE`, `MY_DELEGATIONS:REVOKE` |
   | HR / delegation administrators | `DELEGATION_ADMIN:*` |

   V2 also enforces separation itself: nobody can approve a version they created or submitted.

## The first form, end to end: Personnel Requisition

Allow about an hour, plus the reviewer's time. Each step links to the guide with the details.

| Step | Where | What to do | Done when |
|---|---|---|---|
| 1 | Forms → Register form | Code `PERSONNEL_REQUISITION`, module Human Resources, events Submit (+ Resubmit). [Guide 1](01-REGISTER-A-FORM.md) | *Setup progress* shows **Registered**. |
| 2 | Form → Data mapping | Record `XXZPI_PER_REQUISITIONS_ALL`, key `REQUISITION_ID` (confirm it — the table has no enforced key), requester and supervisor links, business fields, status values `Draft / Inprocess / Approved / Rejected`. [Guide 2](02-MAP-FORM-DATA.md) | Preview of a recent record shows the right requester; **Publish mapping** done (no review needed). |
| 3 | Email templates | At least *Task assigned* and *Request approved*; optionally *Rejected*. Preview, *Send a test to me*, publish. [Guide 4](04-EMAILS-AND-APPROVERS.md) | Templates show a published version. |
| 4 | Workflows → New workflow | *Personal requisition approval*, Standard → **No paths**. Add four approval levels in the graph (direct supervisor, supervisor's supervisor, 2280, 1190), then choose actions and emails. [Guide 3](03-DESIGN-A-WORKFLOW.md) | **Checks** show no errors. |
| 5 | Workflow → Test and publish | **Simulate** on two or three recent records, including one from another division. Read the problems. [Guide 6](06-SIMULATE-AND-PUBLISH.md) | Every level resolves to people who can act — or the problems are accepted and owned (see below). |
| 6 | Workflow → Publish | Fix errors, then publish the ready version. | Version 1 **Published**; the form shows **Workflow published**. |
| 7 | (later, E1+) | The HR form team integrates the form; then *Go live* on the form page, confirming that no other engine handles it. | Setup progress shows **Live**. |

### Problems you will meet on TEST, and what they mean

| Shown | Meaning | Who fixes it |
|---|---|---|
| *AL ESSA, SAAD (1190) has no active application account* | The HR manager could not act; requests would stop at the last level. | Security Administration: provision the account — or change the level. |
| *Approver list … "DIRECT MGR" identifies no current employee* | Old lookup lists contain placeholders, not people. | Use *Supervisor chain* instead of that list, or clean the list. |
| *Matched as text* (mapping note) | `REQUESTED_BY` is a number, employee numbers are text; they are compared as text. | Nobody — information only. |
| *Skipped — same approver as the previous level* | 2280 is also the supervisor's supervisor for many requesters; as in the legacy system, he approves once. | Nobody — intended. |

## Who does what, day to day

- **Administrators (makers)** change drafts. Published versions never change; *New version from this* starts the next change.
- **Reviewers** approve or request changes (a comment is required) — they read the **Checks** and run a **Simulation** first.
- **Publishers** publish and retire. Publishing a new version retires the old one; requests already running keep their version.
- **Everyone who approves** keeps *My delegations* up to date before leave.
