# UAT script — Personnel Requisition on Workflow Manager V2 (TEST)

**Environment:** Oracle TEST, client built with `VITE_FEATURE_WORKFLOW_MANAGER_V2=true`. Email is redirected to the approved test mailbox.

**People and roles** (see the [guide README](../guides/README.md)):

| Role in UAT | Person (suggested) | V2 permissions |
|---|---|---|
| Administrator (maker) | Workflow administrator | FORMS, MAPPINGS, WORKFLOWS, TEMPLATES, `PUBLICATION:SUBMIT` |
| Reviewer / publisher | A second person | the VIEW actions, `PUBLICATION:APPROVE`, `PUBLICATION:REJECT`, `PUBLICATION:RELEASE`, `PUBLICATION:CLOSE` |
| Requester | 2172 (TEST, EMPLOYEE) | `WORKLIST:VIEW` |
| Approvers | 1653 (TEST MANAGER), 2280 (TEST SUPERVISOR) | `WORKLIST:VIEW`, `MY_DELEGATIONS:*` |
| Operator | Administrator | `MONITOR:VIEW`, `MONITOR:EXPORT`, `RECOVERY:MANAGE`, `FORM_RUNTIME:*` |

**Before you start:**
1. Register the permissions with `rbac-register` (see the guide README) and grant the roles above.
2. **1190 has no application account**, so the legacy fourth level cannot act. UAT uses the three-level route below. Provision 1190's account before production.
3. **1653's email in the employee master is someone else's** (`bilal.tariq@…`). Correct it, or expect his emails to land there (on TEST they go to the test mailbox anyway).

Record each step as **Pass** or **Fail**, with a note or screenshot for every Fail.

## Part A — Configuration (can be done now)

| # | Step | Expected result | Pass / Fail |
|---|---|---|---|
| U-01 | Open *Workflow Manager V2* as the administrator. Open the senior developer's *Workflow Manager* (V1) too. | Both menus exist separately; V1 screens behave as before. | |
| U-02 | *Forms → Register form*: `PERSONNEL_REQUISITION`, Human Resources, events Submit and Resubmit, route `/hr/recruitment/requisition/:requisitionId` ([Guide 1](../guides/01-REGISTER-A-FORM.md)). | Registered once; registering the same code again is refused. | |
| U-03 | *Data mapping* as in [Guide 2](../guides/02-MAP-FORM-DATA.md). Preview a recent record. | The preview shows requester 2172 and supervisor MAHMOOD. Notes appear for text matching and the unenforced key. No privacy or classification fields. | |
| U-04 | With nothing left to do and the draft saved, the person who mapped it selects **Publish mapping**. Then try publishing a draft that still has a problem. | Published directly — no review. The draft with a problem is refused and its problems are listed. | |
| U-05 | *Workflows → New workflow* "HR standard approval", Standard mode ([Guide 3](../guides/03-DESIGN-A-WORKFLOW.md)). Levels: direct supervisor; supervisor's supervisor; 2280 with "skip if same approver"; FYI: requester. Allow Return on level 2. Due 48 h, remind every 24 h, escalate after 72 h to 2280. | Checks show no errors. The hierarchy picture matches. | |
| U-06 | Step 5 → **Who would approve?** for a recent record. | 1653 → 2280 → 2280 *skipped*. Adding a level with 1190 shows "no application account". | |
| U-07 | *Email templates*: create *Task assigned*, *Request approved*, *Request rejected*, *Information requested*, *Reminder* ([Guide 4](../guides/04-EMAILS-AND-APPROVERS.md)). **Send a test to me**. Publish. Choose them in workflow step 4. | The test arrives in the test mailbox marked [TEST], with escaped values. | |
| U-08 | As 1653, *My delegations*: substitute 2502, all forms, for 2 days. Then as 2502, try delegating back to 1653 ([Guide 5](../guides/05-DELEGATIONS.md)). | Saved. The return delegation is refused as a circle. | |
| U-09 | **Simulate** a recent record. | Shows the substitute for 1653, timings, actions and the rendered emails. *Monitoring* shows no new request; nothing is emailed. | |
| U-10 | Fix workflow check errors, simulate it, then publish. Try to edit the published version. | Published. Editing is impossible; *New version from this* creates a draft. | |
| U-11 | Revoke the delegation from U-08 (or keep it to test RUN-05 in U-17). | Revoked, with who and when. | |

## Part B — Live approvals

**Prerequisite:** the HR form team has integrated Personnel Requisition ([Guide 8](../guides/08-FORM-INTEGRATION.md)):
- the handler is registered;
- the submit button calls `isLive`, `submit` and `sendQueued`;
- the form's page shows the timeline.

| # | Step | Expected result | Pass / Fail |
|---|---|---|---|
| U-12 | Form page → **Go live** *before* integration. | Refused: the form is not integrated. | |
| U-13 | After integration: confirm that no other engine (legacy REQF route, V1) handles this form, then **Go live**. | Live. The confirmation is recorded. | |
| U-14 | Check that the legacy route is not used for new submissions. | New submissions appear in V2 *Monitoring*; nothing new appears in the legacy approval log. | |
| U-15 | As 2172, create and submit a requisition. Press submit twice quickly. | One request. The requisition status is *Inprocess*. 1653 gets a *Task assigned* email (in the test mailbox). | |
| U-16 | As 1653, *My approvals* → open → **Approve** with a comment. Then as 2280 → **Approve**. | Level 2 starts for 2280, and level 3 is skipped. Final status is *Approved*. Emails go to the requester and the approvers. History shows every step with names, times and comments. *Open the form* opens the requisition. | |
| U-17 | With 1653 delegating to 2502 (U-08), submit a new requisition. | The task goes to 2502 "for 1653". After 2502 approves, the history shows the substitute acting on 1653's behalf. | |
| U-18 | On a new request, 1653 uses **Forward…** to another person (where allowed). An administrator uses **Reassign** on another request. | The former holder can no longer act. The history shows the transfer and the reason. | |
| U-19 | 1653 uses **Request information…** to ask the requester. Try approving. The requester answers, then tries answering again. 1653 approves. | Approval is blocked while the question is open. Exactly one answer is accepted. Email notices are sent. Then approval works. | |
| U-20 | 2280 rejects with a comment. Requester resubmits (Resubmit). | *Rejected*. The resubmission is cycle 2, and cycle 1's history is unchanged. | |
| U-21 | 2280 uses **Return for correction**. Requester corrects and submits. Requester cancels another request. | The same request continues at 2280 ("round 2"). The cancelled request ends, with the form set accordingly, or a clear message if the form does not support cancelling. | |
| U-22 | Stop the mail server, or point SMTP to a wrong host on TEST, and approve something. Restore it, then *Emails and reminders* → **Retry**. Then **Run reminders and escalations now** with an overdue task. | The approval is saved; the email shows *Failed*, then *Sent* after the retry. One reminder and one escalation; running again sends nothing new. | |
| U-23 | Make `applyStatus` fail on TEST (for example lock the requisition row in another session), then approve. | The approval is refused with a message. Nothing changes, and the problem appears under *Runtime problems*. Mark it **Resolved**. | |
| U-24 | As a user without V2 permissions, open the V2 URLs. As an unrelated user, open a request URL. As the FYI requester and as the person asked, try to approve. | Denied: no menu, 403 or "not found". | |
| U-25 | *Monitoring*: filter overdue, search 2172. **Export CSV**; open it in Excel. | The numbers match the requests. The CSV opens with Arabic names intact and no formulas executed. | |
| U-26 | Repeat U-15 to U-19 on a tablet and a phone, and with the keyboard only. | Usable controls, readable tables (scrolling sideways), clear errors, focus visible. | |
| U-27 | Run the HR module's regular checks for other forms. | Other forms are unaffected. | |

## Sign-off

| | Name | Date | Signature |
|---|---|---|---|
| Business owner (HR Recruitment) | | | |
| Workflow administrator | | | |
| Form development team | | | |
| Application owner (go-live approval) | | | |
