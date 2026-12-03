# Guide 12 — Build the Interview Assessment workflow in V2

This guide turns the legacy CodeIgniter interview workflow into a Workflow Manager V2 workflow. It follows the **current five-step setup flow** and calls out the old behaviour we should **not** copy.

## 1. The setup flow you will follow

Every page of the flow shows the same trail at the top:

**Register → Map data → Emails → Workflow → Go live**

The current step is highlighted; earlier steps are clickable; later steps unlock in order. Moving between pages carries `?forForm=<formId>`, so the trail always knows which form you are setting up.

Inside the **Workflow** page there is a second row of designer tabs:

`Form` → `Approval` → `Rules` → `Emails` → `Test and publish`

The designer has a left editor and a right rail with **Checks** and a live route preview. **Save draft** runs the checks. **Publish** sits in the page header after Deactivate/Activate — publishing is direct, there is no reviewer/checker step. Published versions never change; use **New version** to edit later.

Interview assessment needs only **two approval levels**, so we stay in **No paths** mode. Paths are for different approval chains chosen by conditions — not needed here.

## 2. What the legacy system actually does

Source: `C:\xampp\htdocs\zpil_codebase`.

| Legacy item | Behaviour | Source |
|---|---|---|
| Submit | `Interview::submitWorkflow()` starts a 2-step workflow, writes header status `Inprocess` | `controllers/Interview.php:121-131,171-172,415-416` |
| Level 1 approver | The **requisition's requester**, looked up from `REQUESTED_BY` on the requisition (`ATTRIBUTE4` / requisition no + position) | `Interview.php:145,177`; `models/Interview_model.php:98-105` |
| Level 2 approver | Hard-coded **AL ESSA, SAAD** / `saad.alessa@zamilplastic.com` | `controllers/INV_Flow.php:123-126` |
| Grade-based 3-step routing | **Dead code** — `last_step = 2` in both branches; `APPROVAL_AUTHORITY` is read but unused | `Interview.php:147-158` |
| Reject | Header status becomes `Rejected`; mail goes to the requester | `INV_Flow.php:447,508` |
| Final approve | Header status becomes `Approved` | `INV_Flow.php:491` |
| Emails | Subject differs by submit / approve / reject; body shows candidate, position, requisition no, interview #, date and type | `Interview.php:232-379`; `INV_Flow.php:174-374` |
| Scores | Fetched but **never emailed** | `Interview.php:133-135`; `INV_Flow.php:55-57` |

**Do not reproduce:** the test-user override (`Interview.php:162-169`, “REMOVE IN PROD”), the orphan workflow row after final approval, the inconsistent status casing (`Inprocess` vs `InProcess`), or re-submission after rejection.

## 3. Step 1 — Register the form

If it is not registered yet: **Workflow Manager V2 → Forms → Register form**.

- Name: **Interview assessment**
- Code: `INTERVIEW_ASSESSMENT` (or your form's code; it is suggested from the name)
- Module: Human Resources
- Events: **Submit** (add Resubmit only if the form supports it)
- Detail route: the path to an interview record, e.g. `/hr/interviews/:id`

Done when the form appears in the forms list.

## 4. Step 2 — Map its data (worked example)

Open the form → **Data mapping**. Work through the six steps on the left:

**1. Find the record.** Search for and select the interview header table — legacy name `XXZP.XXZP_INTERVW_ASSESMNT_HEADER_T`. Choose `HEADER_ID` as the record key (one interview = one row). If the database does not enforce it as unique, tick the form owner's confirmation.

**2. Linked info (optional, but needed for level 1).** The legacy workflow's first approver is the **requisition's requester**, not the interview submitter. To reproduce it, add a linked chain:

| Link | From | To | Match |
|---|---|---|---|
| Requisition | Business record | `XXZPI_PER_REQUISITIONS_ALL` | `ATTRIBUTE4` = `REQUISITION_NUMBER` |
| Requester employee | Requisition | `XX_DIGI_EMP_MASTER` | `REQUESTED_BY` = `EMPLOYEE_NUMBER` |

Because the second link starts from the first, switch **Mapping mode** to **Advanced** on step 1. Mark the requester link **Required** — if the requisition or requester is missing, the request should stop with a problem rather than route with a gap.

If you cannot expose that employee number, decide now to use **Requester** (the interview submitter) or a role at level 1, and record the deviation.

**3. Repeating rows (optional).** The legacy rating tables (`XXZP_PERSONAL_SPEC_T`, `XXZP_JOB_COMPETENCY_T`, `XXZP_INTERVIEW_EVAL_T`) hold rows per interview. Map them as repeating rows only if you want score details in emails. Scores were **never emailed** in the legacy system — skipping is fine.

**4. Pick the values.** Tick these columns and give them the business names/roles:

| From | Column | Business name | Workflow field key | Role |
|---|---|---|---|---|
| Business record | `CANDIDATE_NAME` | Candidate name | `candidateName` | — |
| Business record | `POSITION_NAME` | Position name | `positionName` | — |
| Business record | `ATTRIBUTE4` | Requisition no | `requisitionNo` | Record reference |
| Business record | `INTERVIEW_DATE` | Interview date | `interviewDate` | — |
| Business record | `INTERVIEW_TYPE` | Interview type | `interviewType` | — |
| Requester employee | `EMPLOYEE_NUMBER` | Requisition requester | `requisitionRequester` | **Requester (employee number)** |
| Requester employee | `DIVISION` | Division | `division` | Division |

The **business name becomes the field key** (`candidateName`, `positionName`, …). Use these exact keys in the workflow's Form tab and in `{{field.*}}` placeholders — `{{field.candidateName}}` is only valid if `candidateName` was added as a workflow value. The template editor now reports *“not a field of this workflow”* while you write it.

The **Requester** role on the employee number is essential: the approver type “Supervisor chain” and “Employee from field” start from it.

**5. Status values.** Pick the interview `STATUS` column and map the stored values: Draft → the form's draft value (legacy `Incomplete`), In approval → `Inprocess`, Approved → `Approved`, Rejected → `Rejected`. Do **not** use the evaluation result `Passed/Hold/Failed` here — that is a separate form field, not a workflow status. The generic connection needs these stored values to write the form's status at Go live.

**6. Test it.** Pick a recent interview. Confirm the preview shows the right candidate, position, requisition number and requisition requester. Nothing is written.

**Save draft**, clear anything listed in **What is left to do** on the right rail, then select **Publish mapping**. You are taken to **emails** next.

## 5. Step 3 — Email setup

**Order matters for field-based templates.** The email checker validates `{{field.*}}` against the workflow's saved **Form** tab. If you create these templates before adding the interview fields in Step 4, you will get “not a field of the submitted workflow” errors even though those columns are in the data mapping. Skip the Emails trail step for now (or make templates using common values only); first create the workflow and save its Form tab with the fields listed below. Then return here and create the field-based templates. Do not publish templates while those field checks are unresolved.

Create and publish templates for these moments (Guide 4). Suggested names and codes:

| Moment | Name | Code | Send to (context recipient) | Format |
|---|---|---|---|---|
| Submitted | Interview assessment - submitted | `IV_SUBMITTED` | **The requester** | Section 9, Submitted |
| Task assigned | Interview assessment - task assigned | `IV_TASK_ASSIGNED` | **Current approvers of the task** | Section 9, Task assigned |
| Rejected | Interview assessment - rejected | `IV_REJECTED` | **The requester** (optionally also *Everyone who already approved*) | Section 9, Rejected |
| Approved | Interview assessment - approved | `IV_APPROVED` | **The requester** (optionally also *Everyone who already approved*) | Section 9, Approved |

**Why Submitted and Task assigned are different.** Submitted is a confirmation to the person who sent the interview ("we received it, now waiting for approval"). Task assigned is an action request to the approver ("you must decide"). They go to different people, so they need different wording — do not use one template for both.

Templates are shared; they are not bound to this form. **Common values** (`{{form.name}}`, `{{request.reference}}`, `{{requester.name}}`, `{{action.actor}}`, `{{action.comment}}`, `{{link.task}}`, `{{link.form}}`, `{{history}}`) work for every form. `{{field.*}}` values must exist in the workflow; the palette beside the message lists only this form's mapped columns, so insert those from there.

Emails are optional — you can go straight to the workflow. The step is marked done once **this form's workflow** uses a template (or a published workflow proves the checks passed). Requisition templates alone do not mark this form's Emails step done.

**Created a template with the wrong name or code?** Template codes are unique and cannot be reused while one exists — creating `IV_SUBMITTED` twice gives *“A template with this code already exists.”* To fix it: open the mistaken template from the list, select **Deactivate**, then **Delete template**. Deleting removes the template and all its versions and frees the code; only **deactivated** templates can be deleted. You can then create the correct template with the intended code. Active templates never show a delete button.

## 6. Step 4 — Create and publish the workflow

**Workflows → New workflow** (you arrive here with the form preselected):
- Name: **Interview assessment approval**
- Code: fills in automatically
- Choose **Standard** → create.

Now work through the designer tabs.

### Form tab
1. Keep **Interview assessment** as the form; event **Submit**, scope `*`.
2. Check **Requester** is linked.
3. Use **Use another form value** for `candidateName`, `positionName`, `requisitionNo`, `interviewDate`, `interviewType` and `requisitionRequester` (if available). Each is created and linked in one step.
4. **Save draft now.** The email-template checker needs this saved workflow field contract. If you are using the setup trail, return to **Emails** now, create and publish the templates from step 3, then return to this workflow's Emails tab.

### Approval tab
The graph opens in **No paths** mode. Build two levels in order:

| Level | Name | Approver |
|---|---|---|
| 1 | Requisition requester | **Employee from field** → the `requisitionRequester` value. Fallback: **Requester** or a role. |
| 2 | HR manager | **Named employee** (legacy used 1190 / AL ESSA, SAAD) — prefer an HR **Role** if one exists, so it survives staff changes. |

- Drag levels or use ↑/↓ to reorder.
- Keep **“Skip this level when its approver already approved the previous level”** ticked.
- **Add person to this level** = another approver at the same step; **Add approval level** = the next step.
- No paths, no conditions — the old grade-based third step never ran.

### Rules tab
Defaults are fine: Approve, Reject, Request information, Forward; comments required on rejections. Add due times/reminders only if HR wants SLA tracking (escalation informs, it never approves).

### Emails tab
Select the published templates from step 3 for each moment. **No email** is allowed — people still see tasks in *My approvals*.

### Test and publish tab
1. **Save draft**, read **Checks**, fix every error (notes do not block).
2. **Who would approve?** with a recent interview record. Confirm level 1 resolves to the intended requisition requester (or your documented fallback), level 2 to the HR approver, and nobody is skipped by mistake.
3. Select **Publish** in the header and confirm.

You return to the form's page with **Go live** as the current trail step.

## 7. Step 5 — Go live

On the form page:
1. Make sure the form is **Active** (inactive forms cannot go live).
2. Confirm it can receive decisions: either its module registered a code handler, **or** its published mapping is a real table with stored status values (the generic connection). The form page shows **Go live** only when one of these is ready; otherwise it says what is missing.
3. Confirm no other engine still handles this form's Submit.
4. Select **Go live** and confirm.

Done when the trail shows **Go live** complete and new submissions follow the published workflow.

## 8. Mapping the old behaviour to V2

| Legacy | V2 |
|---|---|
| `XXPHP_WORKFLOW` notification rows | V2 request/task records and the approval history table |
| `LOOKUP_NAME = XX_INV_WF_REC` (unused for routing) | Two explicit levels in No paths mode |
| Requisition's requester at level 1 | **Employee from field** mapped to that employee number |
| Hard-coded SAAD at level 2 | **Named employee** or HR **Role** |
| `STATUS = Inprocess / Approved / Rejected` | Request status maintained by V2; form-specific status update is part of Go live / integration |
| `Passed / Hold / Failed` on the interview evaluation | Keep on the form; not a workflow decision |
| Scores fetched but not emailed | Add mapped score fields to emails only if HR asks for them |

## 9. Email formats (ready to paste)

**Submitted** — to *The requester*
Form: Interview assessment (`INTERVIEW_ASSESSMENT`)
Subject
```
Submitted: {{form.name}} {{request.reference}}
```
Body
```
Hello {{requester.name}},

Your {{form.name}} request {{request.reference}} was submitted and is now waiting for approval.

Status: {{request.status}}
Candidate: {{field.candidateName}}
Position: {{field.positionName}}

View the request: {{link.form}}

Approval history

{{history}}
```

**Task assigned** — to *Current approvers of the task*
Form: Interview assessment (`INTERVIEW_ASSESSMENT`)
Subject
```
Action needed: {{form.name}} {{request.reference}} — {{level.name}}
```
Body
```
Hello {{task.assignee}},

An interview assessment is waiting for your approval.

Request: {{request.reference}}
Requester: {{requester.name}} ({{requester.number}})
Candidate: {{field.candidateName}}
Position: {{field.positionName}}
Requisition no: {{field.requisitionNo}}
Interview date: {{field.interviewDate}}
Interview type: {{field.interviewType}}
Approval level: {{level.name}}
Due: {{task.dueAt}}

Open the task: {{link.task}}

Approval history

{{history}}
```

**Rejected** — to *The requester*
Form: Interview assessment (`INTERVIEW_ASSESSMENT`)
Subject
```
Rejected: {{form.name}} {{request.reference}}
```
Body
```
Hello {{requester.name}},

Your {{form.name}} request {{request.reference}} was rejected.

Rejected by: {{action.actor}}
Reason: {{action.comment}}

View the request: {{link.form}}

Approval history

{{history}}
```

**Approved (final)** — to *The requester*
Form: Interview assessment (`INTERVIEW_ASSESSMENT`)
Subject
```
Approved: {{form.name}} {{request.reference}}
```
Body
```
Hello {{requester.name}},

Your {{form.name}} request {{request.reference}} has been approved.

Approved by: {{action.actor}}
Comment: {{action.comment}}

View the request: {{link.form}}

Approval history

{{history}}
```

If a `{{field.*}}` value is missing from your workflow, remove that line or add the value on the Form tab — the checks report it as an error.

## 10. Common mistakes

- Copying the legacy grade-based 3-step route — it was dead code; keep **No paths** with two levels.
- Using the legacy test user as an approver — use a real employee or role.
- Expecting interview scores in the email — they were never sent; add them only deliberately.
- Reusing the requisition workflow — its four-level chain is wrong for interview assessment.
- Publishing before the simulation shows real people at both levels.
- Expecting Go live to appear while the mapping's main object is a view or status values are missing.
