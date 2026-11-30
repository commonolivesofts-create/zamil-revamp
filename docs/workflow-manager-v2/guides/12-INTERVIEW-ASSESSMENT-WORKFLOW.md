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

## 4. Step 2 — Map its data

Open the form → **Data mapping**. Map the record that holds interview applications (legacy: `XXZP_INTERVW_ASSESMNT_HEADER_T`).

Values worth exposing to the workflow and emails:

| Legacy field | V2 workflow value | Used for |
|---|---|---|
| `CANDIDATE_NAME` | `candidateName` | task email |
| `POSITION_NAME` | `positionName` | task email |
| `ATTRIBUTE4` (Requisition No) | `requisitionNo` | task email |
| `INTERVIEW_DATE`, `INTERVIEW_TYPE` | `interviewDate`, `interviewType` | task email |
| Requester employee number on the interview record | `requisitionRequester` | level 1 approver |
| `STATUS` and its stored values | status mapping | form integration / Go live |

The key decision: **level 1 should be the requisition's requester, not the person who filled in the interview form.** If your mapping can expose that employee number, use it. If it cannot, decide now to use **Requester** (the interview submitter) or a role instead, and note the deviation. The generic connection also needs a real table as the main object and stored values for the written outcomes — otherwise Go live will be blocked.

When the preview shows the right requester and all checks are clear, select **Publish mapping**. You are taken to **emails** next.

## 5. Step 3 — Email setup

Create and publish templates for these moments (Guide 4). Suggested names and codes:

| Moment | Name | Code | Body |
|---|---|---|---|
| Submitted | Interview assessment - submitted | `IV_SUBMITTED` | Section 9, first block |
| Task assigned | Interview assessment - task assigned | `IV_TASK_ASSIGNED` | Section 9, first block |
| Rejected | Interview assessment - rejected | `IV_REJECTED` | Section 9, second block |
| Approved | Interview assessment - approved | `IV_APPROVED` | Section 9, third block |

Templates are shared; they are not bound to this form. **Common values** (`{{form.name}}`, `{{request.reference}}`, `{{requester.name}}`, `{{action.actor}}`, `{{action.comment}}`, `{{link.task}}`, `{{link.form}}`, `{{history}}`) work for every form. `{{field.*}}` values must exist in the workflow; the palette beside the message lists only this form's mapped columns, so insert those from there.

Emails are optional — you can go straight to the workflow. The step is marked done once a published template exists (or a published workflow proves the checks passed).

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

**Submitted / Task assigned**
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

**Rejected**
```
Hello {{requester.name}},

Your {{form.name}} request {{request.reference}} was rejected.

Rejected by: {{action.actor}}
Reason: {{action.comment}}

View the request: {{link.form}}

Approval history

{{history}}
```

**Approved (final)**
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
