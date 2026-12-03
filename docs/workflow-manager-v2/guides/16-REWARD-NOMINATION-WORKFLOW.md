# Guide 16 — Build the Employee Reward Nomination workflow in V2

This guide follows the same five-step setup as [Interview Assessment](12-INTERVIEW-ASSESSMENT-WORKFLOW.md) and [Orientation Training](13-ORIENTATION-TRAINING-WORKFLOW.md), using the legacy Employee Reward Nomination form (`EMF`, *Employee of the Month* in the UI) as evidence. It configures one two-level sequential approval. It does not claim the revamp form is integrated: the current Reward Nomination module has no V2 approval handler or submit hook, so Go live remains a form-team task.

Personal Status Change is not part of this guide because its legacy controller contains no workflow.

## 1. The setup flow

**Register → Map data → Emails → Workflow → Go live**

The Workflow designer tabs are **Form → Approval → Rules → Emails → Test and publish**. Mapping and workflow can be published independently; neither starts approvals until the form is integrated and Go live is confirmed. Follow Guides [1](01-REGISTER-A-FORM.md), [2](02-MAP-FORM-DATA.md), [4](04-EMAILS-AND-APPROVERS.md), [6](06-SIMULATE-AND-PUBLISH.md), and [8](08-FORM-INTEGRATION.md) for the screen controls referenced below.

The legacy route is always two sequential steps, so use **No paths**. `DEPT_TYPE` (Production / Shared-services) selects the nomination's criteria block and line count; it is **not** an approval route.

## 2. What the legacy system actually does

Source: `C:\xampp\htdocs\zpil_codebase\pmform_codebase`, the legacy project's `README_employee_of_the_month_form.md`, and this repository's `server/src/modules/hr/employee-of-the-month`.

| Legacy item | Behavior | Source |
|---|---|---|
| Save | Creates the nomination header and its rating lines. The revamp API stores `STATUS='DRAFT'` on insert; only drafts and rejected nominations are editable, and an approved nomination can never be returned to draft. | `employeeOfTheMonth.service.js`, `employeeOfTheMonth.repository.js` |
| Submit | Refuses to reinitialize when the status is `APPROVED`, `Approved`, `Accepted`, `Inprocess`, or `INPROCESS`; a rejected nomination may be submitted again. Opens two steps and e-mails the level-1 approver. | `controllers/Emp_mon_flow.php::submit` |
| Level 1 | Direct manager resolved from the saved requester employee number `CREATED_BY_EMP_NUM` (`XX_DIGI_EMP_MASTER.SUPERVISOR_NAME`). | `Emp_mon_flow.php::submit`; `models/Data_model.php::direct_manager_from_emp_id` |
| Level 2 | A fixed senior manager, hard-coded in the controller as `AL ESSA, SAAD` / `saad.alessa@zamilplastic.com`. There is no department-type or lookup rule. | `Emp_mon_flow.php::submit` and `::workflow` |
| Special requester | When the requester's display name is `AlSulaim, Bader`, `last_step` becomes 1 and the nomination goes in one step to the same senior manager. | `Emp_mon_flow.php::submit` |
| Approve | Intermediate approval keeps the request open; final approval writes `APPROVED`. The notification text says `Approved`. | `Emp_mon_flow.php::workflow`; `Emp_mon_model::updateRequestStatus` |
| Reject | Any step writes `REJECTED` and notifies the requester. | Same |
| Submit status | Writes `INPROCESS`, but only after the e-mail has been sent (mail-before-commit). | `Emp_mon_flow.php::submit` |
| Delegation | Looks up the delegate for the current recipient before mailing. V2 should use its own delegation rules instead. | `Emp_mon_flow.php`; shared `Zmailer` |

The old flow sends e-mail before it records the workflow row and embeds public action links in mail. V2 should use authenticated tasks, its own transactional status integration, delegation and RFI handling. Do not copy the fixed employee identity, the name-based exception, or the mail-before-commit ordering.

## 3. Step 1 — Register the form

Open **Workflow Manager V2 → Forms → Register form**. If it is already registered, reuse that entry and its permanent code.

| Field | Suggested value |
|---|---|
| Name | Employee Reward Nomination |
| Code | `EMPLOYEE_REWARD_NOMINATION` (use the existing catalogued code if already registered) |
| Module | Human Resources |
| Business owner | HR |
| Form page | `/hr/talent-management/reward-nomination/:nominationId` |
| Event | Submit; add Resubmit only if the form team wires it |

Done when the form appears in Forms and its setup trail can open Data mapping.

## 4. Step 2 — Map the form data

Open the form → **Data mapping**. Use the live Oracle dictionary and the current revamp record source; never enter SQL in the configurator.

### 4.1 Find the record

- Main object: `XXZP.XX_EMP_RATING_EOM_HEADER` (choose the matching object exposed by the live dictionary).
- Record key: `HEADER_ID`.
- `REQUEST_NO` is the human reference (`PROD-0001` / `SS-0007`, department prefix + zero-padded header id).
- Detail rows: `XXZP.XX_EMP_RATING_EOM_LINES`, linked by `HEADER_ID` = `HEADER_ID`; the line key is `LINE_NUMBER`, which is **0-based** (0–3 Production, 0–5 Shared Services).
- `DEPT_TYPE` distinguishes Production from Shared-services records. Both variants share these tables; register and map each variant independently only if the form team splits them into separate record sources.

### 4.2 Link the requester employee

The requester is the person who created the nomination, not the nominated employee. Legacy resolves level 1 from the saved requester employee number `CREATED_BY_EMP_NUM`, and reads the requester profile through `CREATED_BY`.

| Link name | Linked from | Table | Match | Required |
|---|---|---|---|---|
| Creator employee | Business record | `XX_DIGI_EMP_MASTER` | `CREATED_BY` = `USER_ID` | No |
| Requester employee | Business record | `XX_DIGI_EMP_MASTER` | `CREATED_BY_EMP_NUM` = `EMPLOYEE_NUMBER` | Yes |

Mark the linked employee's `EMPLOYEE_NUMBER` as the **Requester (employee number)** role. Prefer `CREATED_BY_EMP_NUM` for the Requester role when the live mapping exposes it; the creator link is a fallback for records where only `CREATED_BY` is populated. Verify on real records that both identify the same person before publishing the mapping. Do not match employees by display name.

### 4.3 Map repeating rating rows

Add `XXZP.XX_EMP_RATING_EOM_LINES` as repeating rows, linked by header `HEADER_ID` = line `HEADER_ID`, with `LINE_NUMBER` as the row key. Map `RATING` and `REMARK` only if approvers need criterion-level detail; the criterion text itself is not stored and is rendered from the department view, so do not expect a criterion-name column.

### 4.4 Select workflow values

Select the fields from the live mapping cards. The business name becomes the field key used in the designer and `{{field.*}}` placeholders.

| From | Column | Business name / key | Role |
|---|---|---|---|
| Business record | `HEADER_ID` | Nomination ID / `nominationId` | Record reference fallback |
| Business record | `REQUEST_NO` | Request number / `requestNumber` | Record reference |
| Business record | `EMPLOYEE_NUMBER` | Employee number / `employeeNumber` | — |
| Business record | `EMPLOYEE_NAME` | Employee name / `employeeName` | — |
| Business record | `EMPLOYEE_DEPARTMENT` | Employee department / `employeeDepartment` | Department only if verified as V2 organization scope |
| Business record | `EMPLOYEE_POSITION` | Employee position / `employeePosition` | — |
| Business record | `ACTIVITY_DATE` | Effective date / `activityDate` | — |
| Business record | `DEPT_TYPE` | Department type / `departmentType` | — |
| Business record | `OVERALL_RATING` | Overall rating / `overallRating` | — |
| Business record | `REMARK` | Remark / `remark` | — |
| Requester employee | `EMPLOYEE_NUMBER` | Requester employee number / `requesterEmployeeNumber` | **Requester** |
| Requester employee | `FULL_NAME` | Requester employee name / `requesterEmployeeName` | — |
| Line rows | `RATING`, `REMARK` | Criterion rating, evidence | — |

Map only the fields the workflow and e-mails will actually use. The nominated employee and the requester are different roles.

### 4.5 Map statuses and test the mapping

Select header `STATUS`. The current API validates uppercase values and stores them exactly:

| Workflow outcome | Value V2 should store | Label shown by current form | Legacy writes |
|---|---|---|---|
| Draft | `DRAFT` | Draft | Revamp insert writes `DRAFT` |
| In approval | `INPROCESS` | In process | Submit writes `INPROCESS` |
| Approved | `APPROVED` | Approved | Final approval writes `APPROVED` |
| Rejected | `REJECTED` | Rejected | Rejection writes `REJECTED` |

A rejected nomination can be submitted again; approved and in-process nominations cannot. Confirm these values with the form team's V2 `applyStatus` handler: the UI labels are not the stored values. Test a recent record of each `DEPT_TYPE` and verify the key, `REQUEST_NO`, creator/requester identity, nominated employee, line count, and status. Then **Save draft**, clear blocking items, and **Publish mapping**.

## 5. Step 3 — Email setup

**Order matters for field-based templates.** The email checker validates `{{field.*}}` against the workflow's saved **Form** tab. If you create these templates before adding the fields in Step 4, you will get “not a field of the submitted workflow” errors even though those columns are in the data mapping. Skip the Emails trail step for now (or make templates using common values only); first create the workflow and save its Form tab with all the fields listed below. Then return here and create the field-based templates. Do not publish templates while those field checks are unresolved.

Create templates under **Email templates → New template**. Suggested templates and recipients:

| Event | Name | Code | Recipient |
|---|---|---|---|
| Submitted | Reward Nomination — submitted | `RN_SUBMITTED` | Requester |
| Task assigned | Reward Nomination — task assigned | `RN_TASK_ASSIGNED` | Current approvers |
| Rejected | Reward Nomination — rejected | `RN_REJECTED` | Requester |
| Approved | Reward Nomination — approved | `RN_APPROVED` | Requester |

Create, preview and publish each template as described in Guide 4. Insert placeholders from the palette so they match this workflow. Common placeholders include `{{form.name}}`, `{{request.reference}}`, `{{requester.name}}`, `{{task.assignee}}`, `{{level.name}}`, `{{action.actor}}`, `{{action.comment}}`, `{{link.task}}`, `{{link.form}}`, and `{{history}}`.

### Submitted — requester

Subject
```
Submitted: {{form.name}} {{request.reference}}
```

Body
```
Hello {{requester.name}},

Your reward nomination {{request.reference}} was submitted for approval.

Nominated employee: {{field.employeeName}} ({{field.employeeNumber}})
Department: {{field.employeeDepartment}}
Position: {{field.employeePosition}}
Overall rating: {{field.overallRating}}
Effective date: {{field.activityDate}}

View the nomination: {{link.form}}

Approval history
{{history}}
```

### Task assigned — current approvers

Subject
```
Action needed: {{form.name}} {{request.reference}} — {{level.name}}
```

Body
```
Hello {{task.assignee}},

A reward nomination is waiting for your approval.

Requester: {{requester.name}} ({{requester.number}})
Reference: {{request.reference}}
Nominated employee: {{field.employeeName}} ({{field.employeeNumber}})
Department: {{field.employeeDepartment}}
Position: {{field.employeePosition}}
Department type: {{field.departmentType}}
Overall rating: {{field.overallRating}}
Remark: {{field.remark}}
Approval level: {{level.name}}
Due: {{task.dueAt}}

Open the task: {{link.task}}
Open the nomination: {{link.form}}

Approval history
{{history}}
```

### Rejected — requester

Subject
```
Rejected: {{form.name}} {{request.reference}}
```

Body
```
Hello {{requester.name}},

Reward nomination {{request.reference}} was rejected.

Rejected by: {{action.actor}}
Reason: {{action.comment}}

View the nomination: {{link.form}}

Approval history
{{history}}
```

### Approved — requester

Subject
```
Approved: {{form.name}} {{request.reference}}
```

Body
```
Hello {{requester.name}},

Reward nomination {{request.reference}} has been approved.

Approved by: {{action.actor}}
Comment: {{action.comment}}

Nominated employee: {{field.employeeName}} ({{field.employeeNumber}})

View the nomination: {{link.form}}

Approval history
{{history}}
```

Do not add an employee-of-the-month announcement to these templates. The approval workflow ends when the last approver decides.

## 6. Step 4 — Create and publish the workflow

Select **Workflows → New workflow**:

- Name: **Employee Reward Nomination approval**
- Code: accept the generated code
- Type: **Standard**

### Form tab

1. Bind Employee Reward Nomination to **Submit**, scope `*` unless HR has verified an organization scope.
2. Add the mapped fields needed by approvers: `requestNumber`, `employeeName`, `employeeNumber`, `employeeDepartment`, `employeePosition`, `departmentType`, `overallRating`, `remark`, `activityDate`.
3. Confirm the workflow **Requester** is the creator employee mapped from `CREATED_BY_EMP_NUM` (or the verified `CREATED_BY` link).
4. **Save draft now.** The email-template checker needs this saved workflow field contract. If you are using the setup trail, return to **Emails** now, create and publish the templates from Step 3, then return to this workflow's Emails tab.

### Approval tab

Choose **No paths** and add exactly two sequential levels:

| Level | Name | Approver |
|---|---|---|
| 1 | Requester's direct manager | **Supervisor chain**, depth 1, starting from the mapped Requester |
| 2 | Final approver | **Named employee** for the verified current holder of the legacy senior-manager role, or an HR-approved **Role** |

**Whom exactly?** The legacy controller hard-codes `AL ESSA, SAAD` / `saad.alessa@zamilplastic.com` as the final approver. Do not paste that identity from the old code or assume it is still current: ask HR to name the current final approver, confirm the person has an active V2 account, and then select that employee (or a maintained role) on level 2. Use **Check live approver** before saving the draft when you configure a lookup. If the approver is ambiguous, inactive, or absent, stop and have the workflow owner decide; do not guess.

Keep **“Skip this level when its approver already approved the previous level”** enabled if available. When the requester's manager is the final approver, legacy gives that person both steps; V2 should show one approval, not two identical tasks. Add approvers with **Add person to this level** only when they must approve together; use **Add approval level** for the second sequential step.

**The legacy special requester.** A requester whose display name is `AlSulaim, Bader` gets a one-step route to the same senior manager. This is a name-based exception, not a general rule. Do not recreate it by name. Have HR confirm the person's current employee number and the intended behavior, then represent it with a stable rule — a separate one-level workflow for that form/event, or a path conditioned on the requester employee number — never on a display name.

If the level-2 identity or the special route is unconfirmed, keep the workflow in draft. Do not publish a rule that can leave a nomination without an approver.

### Rules tab

- Allow **Approve**, **Reject**, **Request information**, **Forward**, and **Reassign** as permitted by the form owner and V2 policy.
- Require a comment on Reject. Require question and answer text for Request information.
- Do not route on `DEPT_TYPE`, `OVERALL_RATING`, or the nominated employee's department. They are form content, not approval authority.
- Add deadlines/reminders only when HR supplies an SLA; escalation does not approve the request.

### Emails tab

Select the published `RN_SUBMITTED`, `RN_TASK_ASSIGNED`, `RN_REJECTED`, and `RN_APPROVED` templates for their matching events. A missing email does not stop portal tasks, but the right rail warns about missing Task assigned and Information requested templates.

### Test and publish

1. Save draft and resolve all blocking **Checks**.
2. Use **Who would approve?** with real Production and Shared-services records. Confirm the requester is the creator, level 1 is that requester's direct manager, and level 2 is the HR-confirmed final approver.
3. Simulate the standard two-level route, a rejection at each level, and the final approved outcome.
4. Simulate a missing-manager record; it must stop with a visible problem unless HR has approved a configured fallback.
5. Test the special requester route only after HR confirms the person's identity and intended approver.
6. Confirm the status stays `INPROCESS` after level 1 and becomes `APPROVED` (or `REJECTED`) only at the terminal decision.
7. Publish the workflow version. Publishing alone does not start live approvals.

## 7. Step 5 — Go live (blocked pending form integration)

The current Reward Nomination module has no V2 `formHandlerRegistry` registration or `workflowRuntime.submit` call. A developer must implement the submit integration — and either its own handler or the generic connection with a writable status column — as described in [Guide 8](08-FORM-INTEGRATION.md), preserving the module's edit rules (`DRAFT` / `REJECTED` only) and record access. Only then can an administrator:

1. Confirm the form is active and its mapping and workflow are published.
2. Confirm legacy EMF approval is bypassed for this form/event when V2 is live; one form/event must have one active engine.
3. Select **Go live** and confirm.
4. Submit a test nomination in each department variant and verify the request, status, first task, terminal outcome, history, and email outbox.

Until that code change is deployed, do not claim the workflow is live or expect the current form's Submit button to start V2.

## 8. Legacy-to-V2 mapping

| Legacy | V2 |
|---|---|
| `XXPHP_WORKFLOW` rows with `MSG_TYPE=EMF`, `USER_KEY=HEADER_ID` | V2 request, stages, tasks and immutable action history |
| `CREATED_BY_EMP_NUM` → `direct_manager_from_emp_id` | Mapped Requester employee number → Supervisor chain, depth 1 |
| Hard-coded `AL ESSA, SAAD` final approver | Verified named employee or HR-maintained role at level 2 |
| Name-based `AlSulaim, Bader` single-step exception | Requester-employee-number path or separate workflow, only after HR confirms |
| `DEPT_TYPE` Production / Shared-services | Form variant and criteria count; never an approval path |
| `STATUS` (`DRAFT`, `INPROCESS`, `APPROVED`, `REJECTED`) | Form handler maps V2 `IN_PROCESS`, `APPROVED`, `REJECTED` outcomes to verified stored values |
| `REQUEST_NO` (`PROD-0001` / `SS-0007`) | Record reference |
| Public mail action links and mail-before-commit | Authenticated tasks and transactional status writes |
| Delegation applied by the old mailer | V2 delegation, forwarding and reassignment |

## 9. Common mistakes

- Treating `DEPT_TYPE` as an approval route. It only selects the nomination's criteria and line count.
- Using the nominated employee as the requester. Legacy routes from the creator's employee number.
- Pasting the legacy final-approver name, e-mail, or hard-coded employee identity instead of verifying the current holder.
- Recreating the `AlSulaim, Bader` name exception by display name.
- Publishing with an unresolved or inactive level-2 approver.
- Using labels (`In process`, `Approved`) as stored values; the API expects `INPROCESS`, `APPROVED`, `REJECTED`.
- Turning on Go live before the module's status handler and submit integration exist.
- Running legacy EMF and V2 for the same Submit event.
