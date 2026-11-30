# Guide 12 — Build the Interview Assessment workflow in V2

This guide turns the legacy CodeIgniter interview workflow into a Workflow Manager V2 workflow. It follows the **current V2 UI**, step by step, and calls out where the old system had dead code or hard-coded values that we should **not** copy.

## 1. First, understand our workflow screen

When you open a workflow, the page has:

- **Header:** title, **All workflows**, **Copy to a new workflow**, **Activate/Deactivate**, and **Publish** (after everything is valid).
- **Step tabs in one row:** `Form` → `Approval` → `Rules` → `Emails` → `Test and publish`.
- A **left editor** for the step you selected, and a **right rail** with save/draft actions, **Checks**, and a live route preview.
- **Save draft** runs the checks. **Publish** appears in the header and confirms once more. Publishing pins the version; running requests keep the version they started with.

You only need **two approval levels** for interview assessment, so we stay in **No paths** mode. Paths are for different approval chains based on conditions — not needed here.

## 2. What the legacy system actually does

Source: `C:\xampp\htdocs\zpil_codebase`.

| Legacy item | Behaviour | Source |
|---|---|---|
| Submit | `Interview::submitWorkflow()` starts a 2-step workflow, writes header status `Inprocess` | `controllers/Interview.php:121-131,171-172,415-416` |
| Level 1 approver | The **requisition's requester**, looked up from `REQUESTED_BY` on the requisition (`ATTRIBUTE4` / requisition no + position) | `Interview.php:145,177`; `models/Interview_model.php:98-105` |
| Level 2 approver | Hard-coded **AL ESSA, SAAD** / `saad.alessa@zamilplastic.com` | `controllers/INV_Flow.php:123-126` |
| Grade-based 3-step routing | **Dead code** — `last_step = 2` in both branches; the `APPROVAL_AUTHORITY` grade is read but unused | `Interview.php:147-158` |
| Reject | Header status becomes `Rejected`; mail goes to the requester | `INV_Flow.php:447,508` |
| Final approve | Header status becomes `Approved` | `INV_Flow.php:491` |
| Emails | Subject lines differ by submit / approve / reject; body shows candidate, position, requisition no, interview #, date and type | `Interview.php:232-379`; `INV_Flow.php:174-374` |
| Scores | Fetched but **never emailed** | `Interview.php:133-135`; `INV_Flow.php:55-57` |

**Do not reproduce:** the test-user override (`Interview.php:162-169`, “REMOVE IN PROD”), the orphan workflow row after final approval, the inconsistent status casing (`Inprocess` vs `InProcess`), or re-submission after rejection.

## 3. Before you start

1. The **Interview assessment** form is registered in V2 (Guide 1) and its **data mapping is published** (Guide 2).
2. The mapping should expose the values you want in emails/rules. Useful ones from the legacy form:

   | Legacy field | V2 use |
   |---|---|
   | `CANDIDATE_NAME` | show in task email (`{{field.candidateName}}`) |
   | `POSITION_NAME` | show in task email (`{{field.positionName}}`) |
   | `ATTRIBUTE4` (Requisition No) | show in task email (`{{field.requisitionNo}}`) |
   | `INTERVIEW_DATE`, `INTERVIEW_TYPE` | show in task email |
   | Requester employee number on the interview record | drive level 1 with **Employee from field** |

   If your mapping does **not** carry the requisition requester's employee number, level 1 cannot reproduce the legacy behaviour exactly. Decide up front: add that column in the mapping, or use **Requester** (the interview submitter) / a role instead.

3. Prepare published email templates for **Task assigned**, **Approved**, **Rejected** and **Submitted** (Guide 4). Use the texts in section 6.

## 4. Create the workflow

### 4.1 New workflow
**Workflows → New workflow**
- Name: **Interview assessment approval**
- Code: fills in automatically (e.g. `INTERVIEW_ASSESSMENT_APPROVAL`)
- Choose **Standard** → create.

### 4.2 Step 1 — Form
1. In **Choose a form to start this workflow**, pick **Interview assessment** (or the suggested chip) and **Add**.
2. Set the event to **Submit**; leave scope `*`.
3. Check that **Requester** is linked to the form's requester field.
4. Use **Use another form value** for any extra value the approvers or emails need (candidate, position, requisition no, interview date/type). Each added value is created and linked in one step.

### 4.3 Designer tab — Approval
The step opens in **No paths** mode. Build the chain in the graph:

| Level | Name | Approver | How to set it |
|---|---|---|---|
| 1 | Requisition requester | Employee in a field | **Choose approvers → Employee from field** → select the workflow value holding the requisition requester number. If that value is unavailable, use **Requester** (interview submitter) or a role and record the decision. |
| 2 | HR manager | Named employee | **Add approval level** → **Named employee** → search the HR approver (legacy used employee 1190 / AL ESSA, SAAD). Prefer a **Role** if your directory has an HR manager role — it survives people changes. |

- Drag levels or use ↑/↓ to reorder. Level 1 always acts first.
- Keep **“Skip this level when its approver already approved the previous level”** ticked — this avoids duplicate approvals.
- **Add person to this level** means another approver at the same step; **Add approval level** means the next step.
- Do **not** add paths or conditions. The old grade-based 3-step route never actually ran.

### 4.4 Step 3 — Rules
- Allowed actions: **Approve, Reject, Request information, Forward**. The defaults are fine.
- Comments are required on Reject, Return, Forward and Reassign; RFI always asks a question.
- Add a due time / reminder / escalation only if HR wants SLA tracking. Escalation informs; it never approves.

### 4.5 Step 4 — Emails
Pick **published** templates for each moment:

| Moment | Template name (suggested) | Code | Body to use |
|---|---|---|---|
| Submitted | `Interview assessment - submitted` | `IV_SUBMITTED` | Section 6, first block |
| Task assigned | `Interview assessment - task assigned` | `IV_TASK_ASSIGNED` | Section 6, first block |
| Rejected | `Interview assessment - rejected` | `IV_REJECTED` | Section 6, second block |
| Approved | `Interview assessment - approved` | `IV_APPROVED` | Section 6, third block |

`{{form.name}}`, `{{request.reference}}`, `{{requester.name}}`, `{{action.actor}}`, `{{action.comment}}`, `{{link.task}}`, `{{link.form}}` and `{{history}}` work for every form. `{{field.*}}` values must exist as workflow fields from step 1 — the editor checks this.

### 4.6 Step 5 — Test and publish
1. Save draft and read **Checks**. Fix every error; notes do not block publishing.
2. Use **Who would approve?** with a recent interview record. Confirm:
   - level 1 resolves to the intended requisition requester (or the fallback you chose),
   - level 2 resolves to the HR approver with an active account,
   - nothing is skipped by mistake.
3. Publish from the header. The page returns to the workflows list.
4. On the **form** page, switch the form on (**Go live**) only after its development team has integrated submission with V2.

## 5. Mapping the old behaviour to V2

| Legacy | V2 |
|---|---|
| `XXPHP_WORKFLOW` notification rows | V2 request/task records and the approval history table |
| `LOOKUP_NAME = XX_INV_WF_REC` (unused for routing) | Two explicit levels in No paths mode |
| Requisition's requester at level 1 | **Employee from field** mapped to that employee number |
| Hard-coded SAAD at level 2 | **Named employee** or HR **Role** |
| `STATUS = Inprocess / Approved / Rejected` | Request status maintained by V2; form-specific status update is part of form integration |
| `Passed / Hold / Failed` on the interview evaluation | Keep on the form; not a workflow decision |
| Scores fetched but not emailed | Add mapped score fields to emails only if HR asks for them |

## 6. Email formats (ready to paste)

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

If a `{{field.*}}` value in the first template is missing from your workflow, remove that line or add the value in step 1 — the checks will report it as an error.

## 7. Common mistakes

- Copying the legacy grade-based 3-step route — it was dead code; keep **No paths** with two levels.
- Using the legacy test user as an approver — use a real employee or role.
- Expecting interview scores in the email — they were never sent; add them only deliberately.
- Reusing the requisition workflow — its four-level chain is wrong for interview assessment.
- Publishing before the simulation shows real people at both levels.
